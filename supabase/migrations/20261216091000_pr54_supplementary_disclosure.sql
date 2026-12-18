begin;

alter table public.aluna_privacy_responses
  drop constraint aluna_privacy_responses_kind_check,
  add constraint aluna_privacy_responses_kind_check check (kind in ('response','extension','supplement'));
alter table public.aluna_privacy_requests
  add column supplementary_response_id uuid references public.aluna_privacy_responses(id) on delete set null;

alter table public.aluna_privacy_disclosure_decisions
  drop constraint aluna_privacy_disclosure_decisions_delivery_channel_check,
  add constraint aluna_privacy_disclosure_decisions_delivery_channel_check check (
    delivery_channel in ('none','private_message','verified_status','one_time_export','supplementary_download')),
  drop constraint aluna_privacy_disclosure_decisions_check,
  add constraint aluna_privacy_disclosure_response_channel
    check (response_id is null or delivery_channel in ('private_message','supplementary_download')),
  add column decision_kind text not null default 'disclosure' check (
    decision_kind in ('disclosure','article12_refusal','article12_fee','article15_copy_fee')),
  add column fee_cents integer check (
    (decision_kind in ('article12_fee','article15_copy_fee') and fee_cents is not null and fee_cents > 0) or
    (decision_kind in ('disclosure','article12_refusal') and fee_cents is null));

-- Reuse the request's one-time grant and the official response history. The
-- reviewed file is rendered from its one response body, with no Storage copy.
create function public.aluna_offer_supplementary_disclosure(
  p_request uuid,p_admin uuid,p_hash text,p_body text,p_scope text,p_redaction text,p_basis text,
  p_existing_response uuid default null
) returns text language plpgsql security definer set search_path = '' as $$
declare v_request public.aluna_privacy_requests%rowtype; v_response uuid;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  select * into v_request from public.aluna_privacy_requests where id=p_request for update;
  if not found or v_request.user_id is not null or v_request.verification_status<>'manual_verified'
    or v_request.request_type not in ('access','portability') or v_request.requester_email=''
    or v_request.status='denied' then
    raise exception 'Individually verified external requester required' using errcode='42501';
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
    or length(btrim(coalesce(p_scope,''))) not between 10 and 1000
    or length(btrim(coalesce(p_redaction,''))) not between 10 and 1000
    or length(btrim(coalesce(p_basis,''))) not between 10 and 1000 then
    raise exception 'Incomplete secure disclosure decision' using errcode='22023';
  end if;
  if p_existing_response is not null then
    select id into v_response from public.aluna_privacy_responses
    where id=p_existing_response and id=v_request.supplementary_response_id
      and request_id=p_request and kind='supplement';
    if not found then raise exception 'Supplement unavailable' using errcode='42501'; end if;
  else
    if length(btrim(coalesce(p_body,''))) not between 1 and 8000 then
      raise exception 'A reviewed response is required' using errcode='22023';
    end if;
    if v_request.request_type='portability'
      and jsonb_typeof(p_body::jsonb) not in ('object','array') then
      raise exception 'Portability supplement must be JSON' using errcode='22023';
    end if;
    insert into public.aluna_privacy_responses(request_id,administrator_id,body,kind)
      values(p_request,p_admin,btrim(p_body),'supplement') returning id into v_response;
  end if;
  update public.aluna_privacy_requests set supplementary_response_id=v_response,
    download_token_hash=p_hash,download_expires_at=now()+interval '15 minutes',download_consumed_at=null
    where id=p_request;
  insert into public.aluna_privacy_disclosure_decisions(request_id,administrator_id,data_scope,
    redaction_decision,legal_basis_assessment,outcome,delivery_channel,response_id)
    values(p_request,p_admin,btrim(p_scope),btrim(p_redaction),btrim(p_basis),'offered','supplementary_download',v_response);
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'export_issued','Reviewed supplementary download authorized for 15 minutes');
  return v_request.requester_email;
end $$;

create function public.aluna_revoke_supplementary_disclosure(
  p_request uuid,p_admin uuid,p_expected_hash text default null
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  update public.aluna_privacy_requests set download_token_hash=null,download_expires_at=null
    where id=p_request and supplementary_response_id is not null
      and download_token_hash is not null and download_consumed_at is null
      and (p_expected_hash is null or download_token_hash=p_expected_hash);
  if not found then return false; end if;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'status_changed','Supplementary download authorization revoked');
  return true;
end $$;

create function public.aluna_consume_supplementary_disclosure(p_request uuid,p_hash text)
returns table (body text,request_type text) language plpgsql security definer set search_path = '' as $$
declare v_response uuid; v_kind text; v_body text;
begin
  update public.aluna_privacy_requests r set download_consumed_at=now(),download_token_hash=null
    where r.id=p_request and r.download_token_hash=p_hash and r.download_consumed_at is null
      and r.download_expires_at>now() and r.supplementary_response_id is not null
      and r.user_id is null and r.verification_status='manual_verified' and r.requester_email<>''
      and r.request_type in ('access','portability') and r.status<>'denied'
    returning r.supplementary_response_id,r.request_type into v_response,v_kind;
  if not found then return; end if;
  select s.body into v_body from public.aluna_privacy_responses s
    where s.id=v_response and s.request_id=p_request and s.kind='supplement';
  if not found then return; end if;
  update public.aluna_privacy_responses set delivered_at=now(),delivery_status='delivered' where id=v_response;
  insert into public.aluna_privacy_request_events(request_id,event_type,summary)
    values(p_request,'export_downloaded','Reviewed supplement released to a verified status session');
  return query select v_body,v_kind;
end $$;

create function public.aluna_revoke_supplement_on_identity_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.supplementary_response_id is not null and (
    new.supplementary_response_id is null or new.user_id is distinct from old.user_id
    or new.requester_email is distinct from old.requester_email
    or new.verification_status is distinct from old.verification_status
    or new.request_type is distinct from old.request_type or new.status='denied'
  ) then
    new.supplementary_response_id := null;
    new.download_token_hash := null;
    new.download_expires_at := null;
  end if;
  return new;
end $$;
create trigger aluna_revoke_supplement_on_identity_change before update on public.aluna_privacy_requests
  for each row execute function public.aluna_revoke_supplement_on_identity_change();

create function public.aluna_record_privacy_exception(
  p_request uuid,p_admin uuid,p_kind text,p_scope text,p_basis text,p_cost integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_type text; v_id uuid;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  select request_type into v_type from public.aluna_privacy_requests where id=p_request for update;
  if not found or p_kind is null or p_kind not in ('article12_refusal','article12_fee','article15_copy_fee')
    or (p_kind='article15_copy_fee' and v_type<>'access')
    or (p_kind='article12_refusal' and p_cost is not null)
    or (p_kind<>'article12_refusal' and coalesce(p_cost,0)<=0)
    or length(btrim(coalesce(p_scope,''))) not between 10 and 1000
    or length(btrim(coalesce(p_basis,''))) not between 20 and 1000 then
    raise exception 'Individual legal decision and support required' using errcode='22023';
  end if;
  insert into public.aluna_privacy_disclosure_decisions(request_id,administrator_id,data_scope,
    redaction_decision,legal_basis_assessment,outcome,delivery_channel,decision_kind,fee_cents)
    values(p_request,p_admin,btrim(p_scope),'See the individual assessment and official response.',
      btrim(p_basis),case when p_kind='article12_refusal' then 'withheld' else 'reviewed' end,
      'none',p_kind,p_cost)
    returning id into v_id;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'status_changed','Individual privacy exception decision recorded');
  return v_id;
end $$;

revoke all on function public.aluna_offer_supplementary_disclosure(uuid,uuid,text,text,text,text,text,uuid),
  public.aluna_revoke_supplementary_disclosure(uuid,uuid,text),
  public.aluna_consume_supplementary_disclosure(uuid,text),
  public.aluna_revoke_supplement_on_identity_change(),
  public.aluna_record_privacy_exception(uuid,uuid,text,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.aluna_offer_supplementary_disclosure(uuid,uuid,text,text,text,text,text,uuid),
  public.aluna_revoke_supplementary_disclosure(uuid,uuid,text),
  public.aluna_consume_supplementary_disclosure(uuid,text),
  public.aluna_record_privacy_exception(uuid,uuid,text,text,text,integer) to service_role;

commit;
