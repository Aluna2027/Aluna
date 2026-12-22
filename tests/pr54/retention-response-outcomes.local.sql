\set ON_ERROR_STOP on
-- All bodies below are synthetic and are discarded after classification.
create temporary table expected_outcomes(id bigint primary key,outcome text);
insert into public.aluna_retention_scheduler_requests(request_id)
  select id from generate_series(5001,5009) id;

insert into net._http_response(id,status_code,error_msg,content) values
 (5001,200,null,'{"mode":"execute","limit":25,"partialFailure":false,"credentials":{"verification_tokens":0,"download_digests":0},"mediaRemoved":1,"mediaFailures":0,"notices":0,"originalGrants":0,"reviewedRecordGrants":0,"b03AdvisoryCandidates":0}'),
 (5002,200,null,'{"mode":"execute","limit":25,"partialFailure":false,"credentials":{"verification_tokens":0,"download_digests":0},"mediaRemoved":0,"mediaFailures":0,"notices":0,"originalGrants":0,"reviewedRecordGrants":0,"b03AdvisoryCandidates":1}'),
 (5003,200,null,'{"mode":"skipped","reason":"disabled_or_already_running"}'),
 (5004,500,null,'{"mode":"execute","partialFailure":true}'),
 (5005,500,null,'{"mode":"execute","limit":25,"partialFailure":true,"credentials":{"verification_tokens":0,"download_digests":0},"mediaRemoved":0,"mediaFailures":1,"notices":0,"originalGrants":0,"reviewedRecordGrants":0,"b03AdvisoryCandidates":0}'),
 (5006,null,'connection failed',null),
 (5008,200,null,'not-json'),
 (5009,200,null,null);

insert into expected_outcomes values
 (5001,'completed'),(5002,'completed_empty'),(5003,'skipped'),
 (5004,'execution_failure'),(5005,'partial_failure'),(5006,'transport_failure'),
 (5007,'pending'),(5008,'invalid_response'),(5009,'invalid_response');

do $$ begin
  if public.aluna_reconcile_retention_worker()<>8 then raise exception 'Wrong reconciliation count'; end if;
  if exists(select 1 from expected_outcomes e join public.aluna_retention_scheduler_requests q
    on q.request_id=e.id where q.outcome<>e.outcome or
    (e.outcome='pending' and q.response_at is not null) or
    (e.outcome<>'pending' and q.response_at is null)) then raise exception 'Incorrect response outcome'; end if;
  if public.aluna_reconcile_retention_worker()<>0 then raise exception 'Repeated reconciliation changed rows'; end if;
  if (select count(*) from public.aluna_retention_scheduler_requests q
    join expected_outcomes e on q.request_id=e.id where q.outcome=e.outcome)<>9 then
    raise exception 'Repeated reconciliation changed outcomes'; end if;
  if public.aluna_retention_response_outcome(200,null,'{"mode":"dry-run"}')<>'invalid_response'
    or public.aluna_retention_response_outcome(200,null,'{"mode":"skipped","reason":"other"}')<>'invalid_response'
    or public.aluna_retention_response_outcome(200,null,'{}')<>'invalid_response' then
    raise exception 'Malformed success response accepted'; end if;
  if has_function_privilege('authenticated','public.aluna_retention_response_outcome(integer,text,text)','execute')
    or has_table_privilege('authenticated','public.aluna_retention_scheduler_requests','select') then
    raise exception 'Response details exposed to app role'; end if;
end $$;

select 'PASS completed, empty, skipped, partial, execution failure, transport failure, pending, malformed, repeat and privilege checks' result;
