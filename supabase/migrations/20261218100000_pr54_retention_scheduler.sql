-- PR54 retention scheduler infrastructure. pg_cron and pg_net must be
-- separately approved/installed before activation. This migration neither
-- installs extensions nor schedules/enables a worker.
begin;

create table public.aluna_retention_scheduler_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  run_lease uuid,
  lease_until timestamptz,
  updated_at timestamptz not null default now(),
  constraint aluna_retention_scheduler_lease_pair check ((run_lease is null)=(lease_until is null))
);
insert into public.aluna_retention_scheduler_control(singleton,enabled) values(true,false);
alter table public.aluna_retention_scheduler_control enable row level security;
revoke all on public.aluna_retention_scheduler_control from public,anon,authenticated,service_role;

create table public.aluna_retention_scheduler_requests (
  request_id bigint primary key,
  enqueued_at timestamptz not null default now(),
  response_at timestamptz,
  http_status integer,
  error_category text check (error_category in ('worker_http_error','worker_transport_error'))
);
alter table public.aluna_retention_scheduler_requests enable row level security;
revoke all on public.aluna_retention_scheduler_requests from public,anon,authenticated,service_role;

create function public.aluna_try_start_retention_run(p_lease uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare c public.aluna_retention_scheduler_control%rowtype;
begin
  if p_lease is null then raise exception 'Lease required' using errcode='22023'; end if;
  select * into c from public.aluna_retention_scheduler_control where singleton for update;
  if not found or not c.enabled or (c.run_lease is not null and c.lease_until>now()) then return false; end if;
  update public.aluna_retention_scheduler_control set run_lease=p_lease,
    lease_until=now()+interval '20 minutes',updated_at=now() where singleton;
  return true;
end
$$;
revoke all on function public.aluna_try_start_retention_run(uuid) from public,anon,authenticated;
grant execute on function public.aluna_try_start_retention_run(uuid) to service_role;

create function public.aluna_finish_retention_run(p_lease uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.aluna_retention_scheduler_control set run_lease=null,lease_until=null,updated_at=now()
    where singleton and run_lease=p_lease;
  return found;
end
$$;
revoke all on function public.aluna_finish_retention_run(uuid) from public,anon,authenticated;
grant execute on function public.aluna_finish_retention_run(uuid) to service_role;

-- Called only by the separately installed pg_cron job. The secret exists only
-- in Vault and the Edge Function environment; no Vercel credential is stored.
create function public.aluna_enqueue_retention_worker()
returns bigint language plpgsql security definer set search_path = '' as $$
declare secret text; request_id bigint;
begin
  if not exists(select 1 from public.aluna_retention_scheduler_control where singleton and enabled) then
    return null;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets
    where name='aluna_retention_cron_secret' limit 1;
  if secret is null or length(secret)<32 then raise exception 'Retention scheduler secret is not configured'; end if;
  select net.http_post(
    url:='https://djqeobultuhpknunqgyc.supabase.co/functions/v1/aluna-retention-worker',
    headers:=jsonb_build_object('Authorization','Bearer '||secret,'Content-Type','application/json'),
    body:='{"mode":"execute"}'::jsonb,timeout_milliseconds:=120000
  ) into request_id;
  if request_id is not null then
    insert into public.aluna_retention_scheduler_requests(request_id) values(request_id);
  end if;
  return request_id;
end
$$;
revoke all on function public.aluna_enqueue_retention_worker() from public,anon,authenticated,service_role;
grant execute on function public.aluna_enqueue_retention_worker() to postgres;

create function public.aluna_reconcile_retention_worker()
returns integer language plpgsql security definer set search_path = '' as $$
declare reconciled integer;
begin
  update public.aluna_retention_scheduler_requests q set response_at=now(),
    http_status=r.status_code,
    error_category=case when r.error_msg is not null then 'worker_transport_error'
      when r.status_code between 200 and 299 then null else 'worker_http_error' end
  from net._http_response r
  where q.request_id=r.id and q.response_at is null;
  get diagnostics reconciled=row_count;
  delete from public.aluna_retention_scheduler_requests where enqueued_at<now()-interval '30 days';
  return reconciled;
end
$$;
revoke all on function public.aluna_reconcile_retention_worker() from public,anon,authenticated,service_role;
grant execute on function public.aluna_reconcile_retention_worker() to postgres;

comment on table public.aluna_retention_scheduler_control is
  'PR54 Staging scheduler control. Disabled on installation; operator must separately install/activate one isolated 15-minute job.';
comment on function public.aluna_enqueue_retention_worker() is
  'Queues one authenticated worker request and stores its request ID. pg_net is asynchronous; Storage deletion verification and queue finalization occur synchronously within the Edge Function.';
comment on table public.aluna_retention_scheduler_requests is
  'Private pg_net response reconciliation ledger. Stores only request ID, enqueue/response timestamps, HTTP status and generic error category.';

commit;
