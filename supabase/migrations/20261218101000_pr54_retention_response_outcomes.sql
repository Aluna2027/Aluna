-- Forward-only correction: a transport-level 200 is not proof of processing.
begin;

alter table public.aluna_retention_scheduler_requests
  add column outcome text not null default 'pending'
    check (outcome in ('pending','completed','completed_empty','skipped','partial_failure',
      'execution_failure','transport_failure','invalid_response'));

create function public.aluna_retention_response_outcome(p_status integer,p_error text,p_content text)
returns text language plpgsql stable set search_path = '' as $$
declare payload jsonb; total bigint;
begin
  if p_error is not null then return 'transport_failure'; end if;
  if p_status is null then return 'invalid_response'; end if;
  if p_status<>200 and p_status<>500 then return 'execution_failure'; end if;
  if p_content is null or length(p_content)>8192 then
    return case when p_status=200 then 'invalid_response' else 'execution_failure' end;
  end if;
  begin payload:=p_content::jsonb;
  exception when invalid_text_representation then
    return case when p_status=200 then 'invalid_response' else 'execution_failure' end;
  end;
  if jsonb_typeof(payload)<>'object' then
    return case when p_status=200 then 'invalid_response' else 'execution_failure' end;
  end if;
  if p_status=200 and payload->>'mode'='skipped' then
    if payload->>'reason'='disabled_or_already_running'
      and (select count(*) from jsonb_object_keys(payload))=2 then return 'skipped'; end if;
    return case when p_status=200 then 'invalid_response' else 'execution_failure' end;
  end if;
  if payload->>'mode' is distinct from 'execute'
    or payload->>'limit' is distinct from '25'
    or jsonb_typeof(payload->'partialFailure') is distinct from 'boolean'
    or jsonb_typeof(payload->'credentials') is distinct from 'object'
    or jsonb_typeof(payload->'mediaRemoved') is distinct from 'number'
    or jsonb_typeof(payload->'mediaFailures') is distinct from 'number'
    or jsonb_typeof(payload->'notices') is distinct from 'number'
    or jsonb_typeof(payload->'originalGrants') is distinct from 'number'
    or jsonb_typeof(payload->'reviewedRecordGrants') is distinct from 'number'
    or jsonb_typeof(payload->'b03AdvisoryCandidates') is distinct from 'number'
    or jsonb_typeof(payload#>'{credentials,verification_tokens}') is distinct from 'number'
    or jsonb_typeof(payload#>'{credentials,download_digests}') is distinct from 'number'
  then return case when p_status=200 then 'invalid_response' else 'execution_failure' end; end if;
  begin
    total := (payload->>'mediaRemoved')::bigint + (payload->>'mediaFailures')::bigint
      + (payload->>'notices')::bigint + (payload->>'originalGrants')::bigint
      + (payload->>'reviewedRecordGrants')::bigint
      + (payload#>>'{credentials,verification_tokens}')::bigint
      + (payload#>>'{credentials,download_digests}')::bigint;
    if total<0 or (payload->>'mediaRemoved')::bigint>25
      or (payload->>'mediaFailures')::bigint>25 then return 'invalid_response'; end if;
  exception when invalid_text_representation or numeric_value_out_of_range then return 'invalid_response'; end;
  if payload->>'partialFailure'='true' then return 'partial_failure'; end if;
  if p_status<>200 then return 'execution_failure'; end if;
  if (payload->>'mediaFailures')::bigint>0 then return 'invalid_response'; end if;
  if total=0 then return 'completed_empty'; end if;
  return 'completed';
end
$$;
revoke all on function public.aluna_retention_response_outcome(integer,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.aluna_retention_response_outcome(integer,text,text) to postgres;

create or replace function public.aluna_reconcile_retention_worker()
returns integer language plpgsql security definer set search_path = '' as $$
declare reconciled integer;
begin
  update public.aluna_retention_scheduler_requests q set response_at=now(),
    http_status=r.status_code,
    outcome=public.aluna_retention_response_outcome(r.status_code,r.error_msg,r.content),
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
comment on column public.aluna_retention_scheduler_requests.outcome is
  'Validated summary only; no HTTP body, token, credentials or personal data are stored.';

commit;
