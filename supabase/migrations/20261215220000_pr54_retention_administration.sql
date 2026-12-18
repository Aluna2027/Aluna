begin;

-- Approved B01–B24 metadata only. The authoritative personal records stay in
-- their existing tables. Changes to this versioned catalogue need a new
-- reviewed migration; no administrator can silently edit the policy.
create table public.aluna_retention_policies (
  code text primary key check (code ~ '^B(0[1-9]|1[0-9]|2[0-4])$'),
  category text not null,
  retention_rule text not null,
  start_event text not null,
  exception_rule text not null,
  enforcement text not null,
  implementation_status text not null,
  policy_version text not null default '2026-12-15-owner-1'
);
insert into public.aluna_retention_policies(code,category,retention_rule,start_event,exception_rule,enforcement,implementation_status) values
('B01','Personal profile','Active account; delete on closure','Registration','Specific lawful exception','Account deletion RPC','partial'),
('B02','Authentication and sessions','Revoke or delete on closure','Session creation','Necessary security evidence','Auth deletion and revocation','partial'),
('B03','Unconfirmed registrations','Maximum 30 days','Signup','None without justified basis','Expiry control required','gap'),
('B04','Posts, comments and media','Delete or lawfully anonymize on closure','Content creation','Shared or proof evidence only when justified','Deletion RPC and Storage queue','partial'),
('B05','Private messages','Only while needed by participants or other lawful purpose','Message send','Specific participant or claim need','Deletion RPC; criteria required','gap'),
('B06','Wi-Fi Mesh history','Indefinite only if genuinely anonymous or non-personal','Project creation','Necessary personal project evidence','Stewardship protection; review required','partial'),
('B07','SDG Mission history','Indefinite only if genuinely anonymous or non-personal','Mission creation','Necessary personal project evidence','Creator protection; review required','partial'),
('B08','Fundraising history','Indefinite only if genuinely anonymous or non-personal','Project creation','Statutory financial or claim evidence','Campaign protection; review required','partial'),
('B09','Historical SDG impact','Indefinite only when genuinely anonymous','Impact event','Necessary identifiable evidence','Anonymity assessment required','gap'),
('B10','Contributions and Proofs','Personal data only while necessary; anonymous outcome may persist','Contribution or proof event','Specific legal or fraud evidence','Review required','gap'),
('B11','Financial administration','Seven years; ten where required','Applicable financial start event','Specific longer statutory or claim period','Accountant classification required','gap'),
('B12','Donations, payments and refunds','Seven years when part of financial administration','Transaction','Applicable longer statutory period','Accountant classification required','gap'),
('B13','Contractual and legal evidence','While relevant; up to five further years if justified','Relationship or event','Specific claim where necessary','Case review required','policy'),
('B14','Privacy Requests','Maximum twelve months after completion','Completion','Documented lawful exception or hold','Case review; expiry control required','gap'),
('B15','Community Moderation','Maximum twenty-four months after completion','Completion','Documented lawful exception or hold','Case review; expiry control required','gap'),
('B16','Legal acceptance evidence','Relationship plus up to five years if necessary','Acceptance','Specific evidence need','Case review required','gap'),
('B17','Security and access logs','Maximum six months','Log event','Specific incident investigation','Provider verification required','policy'),
('B18','Fraud prevention','Maximum twenty-four months, reassessed','Risk decision','Demonstrable risk','Periodic reassessment required','gap'),
('B19','Verification and identity','Only while necessary','Verification','Specific legal obligation','Manual review required','partial'),
('B20','Technical backups','Target maximum ninety days','Backup creation','Provider capability and contract','Provider verification required','policy'),
('B21','Anonymized deletion audit','Indefinite only when not reasonably reidentifiable','Account deletion','None if still personal','Correlation assessment required','partial'),
('B22','Temporary verification and download tokens','Invalidate on use or expiry; remove obsolete rows','Token issue','None','Expiry checks; row cleanup required','partial'),
('B23','Generated exports','On demand; no permanent export file','Export request','None','Secure response without file storage','partial'),
('B24','Legal disputes','Until final resolution then only while needed','Case opening','Case-specific justified hold','Hold review required','gap');

create table public.aluna_retention_holds (
  id uuid primary key default gen_random_uuid(),
  policy_code text not null references public.aluna_retention_policies(code),
  source_table text not null check(source_table in ('aluna_privacy_requests','aluna_community_reports')),
  record_id uuid not null,
  justification text not null check(length(btrim(justification)) between 20 and 1000),
  release_condition text not null check(length(btrim(release_condition)) between 10 and 500),
  responsible_admin uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  next_review_at timestamptz not null,
  reviewed_at timestamptz,
  scrub_deferred boolean not null default false,
  released_at timestamptz,
  released_by uuid references auth.users(id),
  release_reason text,
  check ((released_at is null and released_by is null and release_reason is null) or
         (released_at is not null and released_by is not null and release_reason is not null)),
  check ((policy_code='B14' and source_table='aluna_privacy_requests') or
         (policy_code='B15' and source_table='aluna_community_reports'))
);
create unique index aluna_one_active_retention_hold on public.aluna_retention_holds(source_table,record_id)
  where released_at is null;
create index aluna_retention_holds_review on public.aluna_retention_holds(next_review_at)
  where released_at is null;

create table public.aluna_retention_audit (
  id bigint generated always as identity primary key,
  hold_id uuid references public.aluna_retention_holds(id),
  policy_code text not null references public.aluna_retention_policies(code),
  source_table text not null,
  record_id uuid not null,
  administrator_id uuid not null references auth.users(id),
  action text not null check(action in ('hold_created','hold_reviewed','hold_released')),
  justification text not null check(length(btrim(justification)) between 10 and 1000),
  result text not null,
  occurred_at timestamptz not null default now()
);
create index aluna_retention_audit_recent on public.aluna_retention_audit(occurred_at desc,id desc);

alter table public.aluna_retention_policies enable row level security;
alter table public.aluna_retention_holds enable row level security;
alter table public.aluna_retention_audit enable row level security;
revoke all on public.aluna_retention_policies, public.aluna_retention_holds,
  public.aluna_retention_audit from public, anon, authenticated;
grant select on public.aluna_retention_policies, public.aluna_retention_holds,
  public.aluna_retention_audit to service_role;
grant usage,select on sequence public.aluna_retention_audit_id_seq to service_role;

-- The server first authenticates the Super Admin. The function independently
-- checks the administrator, record existence and review interval. Client roles
-- have no direct table or function access.
create function public.aluna_manage_retention_hold(
  p_action text, p_admin uuid, p_policy text, p_record uuid,
  p_justification text, p_release_condition text, p_next_review_at timestamptz,
  p_hold uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_hold public.aluna_retention_holds%rowtype; v_source text; v_result uuid;
begin
  if p_admin is null or not exists (
    select 1 from public.aluna_super_admins a join auth.users u on u.id=a.profile_id
    where a.profile_id=p_admin and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
  ) then raise exception 'Authorized Super Admin required' using errcode='42501'; end if;
  if p_policy not in ('B14','B15') or p_record is null then
    raise exception 'Unsupported record' using errcode='22023'; end if;
  v_source:=case p_policy when 'B14' then 'aluna_privacy_requests' else 'aluna_community_reports' end;
  if p_action='create' then
    if p_hold is not null or length(btrim(coalesce(p_justification,''))) not between 20 and 1000
      or length(btrim(coalesce(p_release_condition,''))) not between 10 and 500
      or p_next_review_at is null or p_next_review_at<=now()
      or p_next_review_at>now()+interval '1 year' then
      raise exception 'Invalid hold details' using errcode='22023'; end if;
    if (p_policy='B14' and not exists(select 1 from public.aluna_privacy_requests where id=p_record))
      or (p_policy='B15' and not exists(select 1 from public.aluna_community_reports where id=p_record)) then
      raise exception 'Record unavailable' using errcode='P0002'; end if;
    insert into public.aluna_retention_holds(policy_code,source_table,record_id,justification,
      release_condition,responsible_admin,next_review_at)
      values(p_policy,v_source,p_record,btrim(p_justification),btrim(p_release_condition),p_admin,p_next_review_at)
      returning id into v_result;
    insert into public.aluna_retention_audit(hold_id,policy_code,source_table,record_id,
      administrator_id,action,justification,result)
      values(v_result,p_policy,v_source,p_record,p_admin,'hold_created',btrim(p_justification),'active');
    return v_result;
  end if;
  select * into v_hold from public.aluna_retention_holds where id=p_hold for update;
  if not found or v_hold.released_at is not null or v_hold.policy_code<>p_policy
    or v_hold.record_id<>p_record then raise exception 'Active hold unavailable' using errcode='P0002'; end if;
  if p_action='review' then
    if length(btrim(coalesce(p_justification,''))) not between 20 and 1000
      or p_next_review_at is null or p_next_review_at<=now()
      or p_next_review_at>now()+interval '1 year' then
      raise exception 'Invalid review details' using errcode='22023'; end if;
    update public.aluna_retention_holds set justification=btrim(p_justification),
      next_review_at=p_next_review_at,reviewed_at=now(),responsible_admin=p_admin where id=p_hold;
    insert into public.aluna_retention_audit(hold_id,policy_code,source_table,record_id,
      administrator_id,action,justification,result)
      values(p_hold,p_policy,v_source,p_record,p_admin,'hold_reviewed',btrim(p_justification),'active');
    return p_hold;
  elsif p_action='release' then
    if length(btrim(coalesce(p_justification,''))) not between 20 and 1000 then
      raise exception 'Release reason required' using errcode='22023'; end if;
    update public.aluna_retention_holds set released_at=now(),released_by=p_admin,
      release_reason=btrim(p_justification) where id=p_hold;
    -- If account closure deferred the ordinary dossier scrub, release it now
    -- in the same transaction. The hold never prolongs data after its basis
    -- ends. The case shell and minimal audit remain for retention review.
    if v_hold.scrub_deferred and p_policy='B14' then
      delete from public.aluna_privacy_responses where request_id=p_record;
      delete from public.aluna_privacy_verification_tokens where request_id=p_record;
      update public.aluna_privacy_requests set user_id=null,requester_email='',
        requester_name=null,details='',internal_notes='',public_response='',
        download_token_hash=null,download_expires_at=null
        where id=p_record;
    elsif v_hold.scrub_deferred and p_policy='B15' then
      delete from public.aluna_moderation_extensions where report_id=p_record;
      delete from public.aluna_moderation_responses where report_id=p_record;
      update public.aluna_community_reports set reporter_id=null,explanation=null,
        internal_notes='',latest_response='',extension_reason=null,extension_notified_at=null
        where id=p_record;
    end if;
    insert into public.aluna_retention_audit(hold_id,policy_code,source_table,record_id,
      administrator_id,action,justification,result)
      values(p_hold,p_policy,v_source,p_record,p_admin,'hold_released',btrim(p_justification),'released');
    return p_hold;
  end if;
  raise exception 'Invalid action' using errcode='22023';
end $$;
revoke all on function public.aluna_manage_retention_hold(text,uuid,text,uuid,text,text,timestamptz,uuid)
  from public,anon,authenticated;
grant execute on function public.aluna_manage_retention_hold(text,uuid,text,uuid,text,text,timestamptz,uuid)
  to service_role;

-- Prevent case-record deletion while a case-specific hold is active. Account
-- closure remains available; this guard does not freeze unrelated user data.
create function public.aluna_guard_held_case_delete()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.aluna_retention_holds h
    where h.source_table=tg_table_name and h.record_id=old.id and h.released_at is null) then
    raise exception 'Case has an active legal hold' using errcode='42501';
  end if;
  return old;
end $$;
revoke all on function public.aluna_guard_held_case_delete() from public,anon,authenticated;
create trigger aluna_guard_held_privacy_case before delete on public.aluna_privacy_requests
  for each row execute function public.aluna_guard_held_case_delete();
create trigger aluna_guard_held_moderation_case before delete on public.aluna_community_reports
  for each row execute function public.aluna_guard_held_case_delete();

-- Account closure must continue, but a specific held privacy dossier remains
-- restricted evidence. Verification secrets and account sessions are removed
-- regardless of a hold. Unheld dossiers keep the existing scrub behavior.
create or replace function public.aluna_scrub_deleted_privacy_responses()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_recipient uuid; v_sender uuid;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    perform 1 from public.aluna_retention_holds h
      join public.aluna_privacy_requests r on r.id=h.record_id
      where h.source_table='aluna_privacy_requests' and h.released_at is null
        and (r.user_id=old.id or (old.email is not null and lower(r.requester_email)=lower(old.email)))
      for update of h;
    select id into v_recipient from public.actors where profile_id=old.id;
    select a.id into v_sender from public.aluna_privacy_sender s
      join public.actors a on a.organization_id=s.organization_id where s.singleton;
    if v_recipient is not null and v_sender is not null then
      delete from public.notifications where recipient_actor_id=v_recipient and sender_actor_id=v_sender;
      delete from public.direct_messages m using public.conversations c
        where m.conversation_id=c.id and m.sender_actor_id=v_sender
          and c.actor_a=least(v_sender,v_recipient) and c.actor_b=greatest(v_sender,v_recipient);
    end if;
    delete from public.aluna_privacy_responses x using public.aluna_privacy_requests r
      where x.request_id=r.id and (r.user_id=old.id or lower(r.requester_email)=lower(old.email))
        and not exists(select 1 from public.aluna_retention_holds h
          where h.source_table='aluna_privacy_requests' and h.record_id=r.id and h.released_at is null);
  end if;
  return new;
end $$;

create or replace function public.aluna_scrub_deleted_privacy_requests()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.aluna_retention_holds h set scrub_deferred=true
      from public.aluna_privacy_requests r
      where h.source_table='aluna_privacy_requests' and h.record_id=r.id and h.released_at is null
        and (r.user_id=new.id or (old.email is not null and lower(r.requester_email)=lower(old.email)));
    delete from public.aluna_privacy_verification_tokens t using public.aluna_privacy_requests r
      where t.request_id=r.id and (r.user_id=new.id or
        (old.email is not null and lower(r.requester_email)=lower(old.email)));
    update public.aluna_privacy_requests r set user_id=null,requester_email='',
      requester_name=null,details='',internal_notes='',public_response='',
      download_token_hash=null,download_expires_at=null,
      last_actor_id=case when r.last_actor_id=new.id then null else r.last_actor_id end,
      assigned_admin=case when r.assigned_admin=new.id then null else r.assigned_admin end
    where (r.user_id=new.id or
      (old.email is not null and lower(r.requester_email)=lower(old.email)))
      and not exists(select 1 from public.aluna_retention_holds h
        where h.source_table='aluna_privacy_requests' and h.record_id=r.id and h.released_at is null);
    -- Even a held case must not keep a reusable download capability.
    update public.aluna_privacy_requests r set download_token_hash=null,download_expires_at=null
      where (r.user_id=new.id or
        (old.email is not null and lower(r.requester_email)=lower(old.email)))
        and r.download_token_hash is not null;
    delete from public.aluna_legal_acknowledgements where user_id=new.id;
    update public.aluna_privacy_request_events set actor_id=null where actor_id=new.id;
  end if;
  return new;
end $$;

create or replace function public.aluna_scrub_deleted_moderation_dossier()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_recipient uuid; v_sender uuid; v_held boolean;
begin
  if old.reporter_id is not null and new.reporter_id is null then
    update public.aluna_retention_holds set scrub_deferred=true
      where source_table='aluna_community_reports' and record_id=old.id and released_at is null;
    select exists(select 1 from public.aluna_retention_holds h
      where h.source_table='aluna_community_reports' and h.record_id=old.id
        and h.released_at is null) into v_held;
    select id into v_recipient from public.actors where profile_id=old.reporter_id;
    select a.id into v_sender from public.aluna_moderation_sender s
      join public.actors a on a.organization_id=s.organization_id where s.singleton;
    if v_recipient is not null and v_sender is not null then
      delete from public.notifications where recipient_actor_id=v_recipient and sender_actor_id=v_sender;
      delete from public.direct_messages m using public.conversations c
        where m.conversation_id=c.id and m.sender_actor_id=v_sender
          and c.actor_a=least(v_sender,v_recipient) and c.actor_b=greatest(v_sender,v_recipient);
    end if;
    if v_held then
      new.explanation:=old.explanation;
      new.internal_notes:=old.internal_notes;
      new.latest_response:=old.latest_response;
      new.extension_reason:=old.extension_reason;
      new.extension_notified_at:=old.extension_notified_at;
    else
      delete from public.aluna_moderation_extensions where report_id=old.id;
      delete from public.aluna_moderation_responses where report_id=old.id;
      new.internal_notes:='';
      new.latest_response:='';
      new.extension_reason:=null;
      new.extension_notified_at:=null;
    end if;
  end if;
  return new;
end $$;

-- Direct, paginable review over authoritative case tables. This view stores
-- no copy of a dossier. The moderation completion event is read through the
-- existing report/event index; missing events remain unclassified, not expired.
create view public.aluna_retention_case_review with (security_invoker=true) as
  select 'B14'::text as policy_code,'aluna_privacy_requests'::text as source_table,
    r.id as record_id,r.completed_at as completion_at,
    r.completed_at+interval '12 months' as expires_at,
    h.id as hold_id,h.next_review_at,
    case when h.id is not null then 'active_hold'
         when r.completed_at is null then 'unresolved_classification'
         when r.completed_at+interval '12 months'<=now() then 'expired_review'
         else 'within_period' end as retention_status,
    case when h.id is not null and h.next_review_at<=now() then 'reassess_hold'
         when h.id is not null then 'hold_active'
         when r.completed_at is null then 'classify'
         when r.completed_at+interval '12 months'<=now() then 'review_disposition'
         else 'none' end as required_action
  from public.aluna_privacy_requests r
  left join public.aluna_retention_holds h on h.source_table='aluna_privacy_requests'
    and h.record_id=r.id and h.released_at is null
  where r.status in ('completed','denied')
  union all
  select 'B15'::text,'aluna_community_reports'::text,r.id,
    e.occurred_at,e.occurred_at+interval '24 months',h.id,h.next_review_at,
    case when h.id is not null then 'active_hold'
         when e.occurred_at is null then 'unresolved_classification'
         when e.occurred_at+interval '24 months'<=now() then 'expired_review'
         else 'within_period' end,
    case when h.id is not null and h.next_review_at<=now() then 'reassess_hold'
         when h.id is not null then 'hold_active'
         when e.occurred_at is null then 'classify'
         when e.occurred_at+interval '24 months'<=now() then 'review_disposition'
         else 'none' end
  from public.aluna_community_reports r
  left join lateral (
    select occurred_at from public.aluna_community_moderation_events e
    where e.report_id=r.id and e.action in ('resolved','dismissed')
    order by e.id desc limit 1
  ) e on true
  left join public.aluna_retention_holds h on h.source_table='aluna_community_reports'
    and h.record_id=r.id and h.released_at is null
  where r.status in ('resolved','dismissed');
grant select on public.aluna_community_moderation_events to service_role;
revoke all on public.aluna_retention_case_review from public,anon,authenticated;
grant select on public.aluna_retention_case_review to service_role;

commit;
