-- Production cutover correction for the previously Staging-bound enqueue function.
-- Does not enable scheduling, install pg_net, or create a Vault secret.
begin;

create or replace function public.aluna_enqueue_retention_worker()
returns bigint language plpgsql security definer set search_path = '' as $$
declare secret text; endpoint text; request_id bigint;
begin
  if not exists(select 1 from public.aluna_retention_scheduler_control where singleton and enabled) then
    return null;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets
    where name='aluna_retention_cron_secret' limit 1;
  if secret is null or length(secret)<32 then raise exception 'Retention scheduler secret is not configured'; end if;
  select decrypted_secret into endpoint from vault.decrypted_secrets
    where name='aluna_retention_worker_url' limit 1;
  if endpoint is distinct from 'https://zujkasvuxrleisbsnrxv.supabase.co/functions/v1/aluna-retention-worker' then
    raise exception 'Retention scheduler endpoint is not configured for this Production project';
  end if;
  select net.http_post(
    url:=endpoint,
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

comment on table public.aluna_retention_scheduler_control is
  'PR54 scheduler control. Disabled on installation; Production activation requires a separate reviewed operator procedure.';

commit;
