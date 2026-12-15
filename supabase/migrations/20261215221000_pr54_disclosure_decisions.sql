begin;

-- Minimal decision metadata in the existing Privacy Dashboard. The disclosed
-- personal data remains in its source tables or the existing response body;
-- this table is not a second personal-data store or an export-file store.
create table public.aluna_privacy_disclosure_decisions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.aluna_privacy_requests(id) on delete cascade,
  administrator_id uuid references auth.users(id) on delete set null,
  data_scope text not null check(length(btrim(data_scope)) between 10 and 1000),
  redaction_decision text not null check(length(btrim(redaction_decision)) between 10 and 1000),
  legal_basis_assessment text not null check(length(btrim(legal_basis_assessment)) between 10 and 1000),
  outcome text not null check(outcome in ('reviewed','offered','withheld')),
  delivery_channel text not null check(delivery_channel in ('none','private_message','verified_status','one_time_export')),
  response_id uuid references public.aluna_privacy_responses(id) on delete set null,
  recorded_at timestamptz not null default now(),
  -- The referenced response may later be lawfully deleted; preserve only the
  -- minimal decision record without blocking account closure.
  check (response_id is null or delivery_channel='private_message'),
  check ((outcome='offered' and delivery_channel<>'none') or
         (outcome in ('reviewed','withheld') and delivery_channel='none'))
);
create index aluna_privacy_disclosure_request_time on public.aluna_privacy_disclosure_decisions(request_id,recorded_at desc,id);
alter table public.aluna_privacy_disclosure_decisions enable row level security;
revoke all on public.aluna_privacy_disclosure_decisions from public,anon,authenticated;
grant select on public.aluna_privacy_disclosure_decisions to service_role;

create function public.aluna_record_privacy_disclosure(
  p_request uuid,p_admin uuid,p_scope text,p_redaction text,p_basis text,
  p_outcome text,p_channel text,p_response uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_request public.aluna_privacy_requests%rowtype; v_id uuid;
begin
  if p_admin is null or not exists (
    select 1 from public.aluna_super_admins a join auth.users u on u.id=a.profile_id
    where a.profile_id=p_admin and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
  ) then raise exception 'Authorized Super Admin required' using errcode='42501'; end if;
  select * into v_request from public.aluna_privacy_requests where id=p_request for update;
  if not found or v_request.request_type not in ('access','portability')
    or v_request.verification_status not in ('authenticated','email_verified','manual_verified') then
    raise exception 'Verified access or portability request required' using errcode='42501'; end if;
  if length(btrim(coalesce(p_scope,''))) not between 10 and 1000
    or length(btrim(coalesce(p_redaction,''))) not between 10 and 1000
    or length(btrim(coalesce(p_basis,''))) not between 10 and 1000
    or p_outcome not in ('reviewed','offered','withheld')
    or p_channel not in ('none','private_message','verified_status','one_time_export')
    or (p_outcome='offered' and p_channel='none')
    or (p_outcome in ('reviewed','withheld') and p_channel<>'none') then
    raise exception 'Incomplete disclosure decision' using errcode='22023'; end if;
  if p_channel='private_message' then
    if p_response is null or not exists(select 1 from public.aluna_privacy_responses
      where id=p_response and request_id=p_request and delivery_status='delivered') then
      raise exception 'Delivered response for this request required' using errcode='42501'; end if;
  elsif p_response is not null then
    raise exception 'Response link only for private delivery' using errcode='22023';
  end if;
  if p_channel='verified_status' and (v_request.user_id is not null
    or v_request.verification_status<>'manual_verified' or v_request.public_response='') then
    raise exception 'Verified status delivery unavailable' using errcode='42501'; end if;
  if p_channel='one_time_export' and v_request.download_consumed_at is null then
    raise exception 'Completed download required' using errcode='42501'; end if;
  insert into public.aluna_privacy_disclosure_decisions(request_id,administrator_id,data_scope,
    redaction_decision,legal_basis_assessment,outcome,delivery_channel,response_id)
    values(p_request,p_admin,btrim(p_scope),btrim(p_redaction),btrim(p_basis),p_outcome,p_channel,p_response)
    returning id into v_id;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'status_changed','Disclosure scope and redaction decision recorded');
  return v_id;
end $$;
revoke all on function public.aluna_record_privacy_disclosure(uuid,uuid,text,text,text,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.aluna_record_privacy_disclosure(uuid,uuid,text,text,text,text,text,uuid)
  to service_role;

-- Decision notes are deliberately minimal, but an account closure still
-- removes them unless their specific case has an active lawful hold.
create function public.aluna_scrub_privacy_disclosures_on_account_close()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.aluna_privacy_disclosure_decisions d using public.aluna_privacy_requests r
      where d.request_id=r.id and (r.user_id=old.id or
        (old.email is not null and lower(r.requester_email)=lower(old.email)))
        and not exists(select 1 from public.aluna_retention_holds h
          where h.source_table='aluna_privacy_requests' and h.record_id=r.id and h.released_at is null);
  end if;
  return new;
end $$;
revoke all on function public.aluna_scrub_privacy_disclosures_on_account_close() from public,anon,authenticated;
create trigger aa_aluna_scrub_privacy_disclosures before update of deleted_at on auth.users
  for each row execute function public.aluna_scrub_privacy_disclosures_on_account_close();

create function public.aluna_scrub_released_disclosure_decisions()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.released_at is null and new.released_at is not null
    and new.scrub_deferred and new.policy_code='B14' then
    delete from public.aluna_privacy_disclosure_decisions where request_id=new.record_id;
  end if;
  return new;
end $$;
revoke all on function public.aluna_scrub_released_disclosure_decisions() from public,anon,authenticated;
create trigger aluna_scrub_released_disclosure_decisions after update of released_at on public.aluna_retention_holds
  for each row execute function public.aluna_scrub_released_disclosure_decisions();

commit;
