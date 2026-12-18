\set ON_ERROR_STOP on
do $$ begin
  if has_function_privilege('anon','public.aluna_try_start_retention_run(uuid)','execute')
     or has_function_privilege('authenticated','public.aluna_try_start_retention_run(uuid)','execute')
     or has_function_privilege('anon','public.aluna_finish_retention_run(uuid)','execute')
     or has_function_privilege('authenticated','public.aluna_finish_retention_run(uuid)','execute')
     or has_table_privilege('service_role','public.aluna_retention_scheduler_control','select') then
    raise exception 'Scheduler state is exposed outside its RPC boundary';
  end if;
  if (select enabled from public.aluna_retention_scheduler_control where singleton) then
    raise exception 'Scheduler was not installed disabled';
  end if;
  if public.aluna_enqueue_retention_worker() is not null then
    raise exception 'Disabled scheduler enqueued a worker';
  end if;
end $$;

update public.aluna_retention_scheduler_control set enabled=true where singleton;
do $$ declare first_lease uuid:='11111111-1111-4111-8111-111111111111'; begin
  if not public.aluna_try_start_retention_run(first_lease) then raise exception 'First worker lease not acquired'; end if;
  if public.aluna_try_start_retention_run('22222222-2222-4222-8222-222222222222') then raise exception 'Concurrent worker acquired overlapping lease'; end if;
  if public.aluna_finish_retention_run('22222222-2222-4222-8222-222222222222') then raise exception 'Wrong lease released active worker'; end if;
  if not public.aluna_finish_retention_run(first_lease) then raise exception 'Owner lease could not finish'; end if;
end $$;

-- Expired leases recover after a worker crash; disabled control prevents reacquisition.
update public.aluna_retention_scheduler_control set run_lease='33333333-3333-4333-8333-333333333333',lease_until=now()-interval '1 second';
do $$ begin
  if not public.aluna_try_start_retention_run('44444444-4444-4444-8444-444444444444') then raise exception 'Expired lease did not recover'; end if;
end $$;
update public.aluna_retention_scheduler_control set enabled=false where singleton;
do $$ begin
  if public.aluna_try_start_retention_run('55555555-5555-4555-8555-555555555555') then raise exception 'Disabled scheduler accepted work'; end if;
end $$;

-- No real HTTP request is made. The local net.http_post stub records enqueue args.
insert into vault.decrypted_secrets(name,decrypted_secret) values('aluna_retention_cron_secret',repeat('s',48));
update public.aluna_retention_scheduler_control set enabled=true,run_lease=null,lease_until=null where singleton;
do $$ declare request_id bigint; begin
  request_id:=public.aluna_enqueue_retention_worker();
  if request_id<>4242 then raise exception 'Worker request was not queued through the expected HTTP stub'; end if;
  if not exists(select 1 from net.retention_test_requests r where r.request_id=4242
      and r.url='https://djqeobultuhpknunqgyc.supabase.co/functions/v1/aluna-retention-worker'
      and r.headers->>'Authorization'='Bearer '||repeat('s',48)
      and r.body->>'mode'='execute'
      and r.timeout_milliseconds=120000) then
    raise exception 'Queue request was not Staging-bound and authenticated';
  end if;
  if public.aluna_reconcile_retention_worker()<>1 then raise exception 'Queued HTTP response was not reconciled'; end if;
  if not exists(select 1 from public.aluna_retention_scheduler_requests q where q.request_id=4242
      and q.response_at is not null and q.http_status=200 and q.error_category is null) then
    raise exception 'Successful HTTP response was not recorded';
  end if;
end $$;

select 'PASS inactive-by-default, locked worker lease, crash recovery, disable gate, Staging-only authenticated enqueue and async response reconciliation' as result;
