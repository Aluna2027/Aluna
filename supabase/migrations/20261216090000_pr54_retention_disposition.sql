begin;

create function public.aluna_super_admin_active(p_admin uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.aluna_super_admins a join auth.users u on u.id=a.profile_id
    where a.profile_id=p_admin and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
  )
$$;
revoke all on function public.aluna_super_admin_active(uuid) from public, anon, authenticated;

create index aluna_privacy_verification_expiry
  on public.aluna_privacy_verification_tokens (expires_at, token_hash);
create index aluna_privacy_download_expiry
  on public.aluna_privacy_requests (download_expires_at, id) where download_token_hash is not null;

-- The view exposes operational references and dates, never email, paths or token digests.
create view public.aluna_retention_review as
  select * from public.aluna_retention_case_review
  union all
  select 'B03','auth.users',u.id,u.created_at,u.created_at + interval '30 days',null,null,
    case when u.created_at is null then 'unresolved_classification'
         when u.created_at + interval '30 days' <= now() then 'individual_review'
         else 'within_period' end,
    case when u.created_at is null then 'classify'
         when u.created_at + interval '30 days' <= now() then 'review_disposition'
         else 'none' end
  from auth.users u where u.confirmed_at is null and u.deleted_at is null
  union all
  select 'B04','aluna_account_deletion_media',m.account_id,min(m.created_at),null,null,null,
    'individual_review','finish_media_cleanup'
  from public.aluna_account_deletion_media m group by m.account_id
  union all
  select 'B22','aluna_privacy_verification_tokens',t.request_id,null,min(t.expires_at),null,null,
    'eligible_for_deletion','clear_credentials'
  from public.aluna_privacy_verification_tokens t
  where t.expires_at <= now() and t.created_at <= now() - interval '1 hour'
  group by t.request_id
  union all
  select 'B22','aluna_privacy_requests',r.id,null,r.download_expires_at,null,null,
    case when r.download_expires_at is null then 'unresolved_classification'
         when r.download_expires_at <= now() then 'eligible_for_deletion'
         else 'within_period' end,
    case when r.download_expires_at is null then 'classify'
         when r.download_expires_at <= now() then 'clear_credentials'
         else 'none' end
  from public.aluna_privacy_requests r where r.download_token_hash is not null
  union all
  select 'B19','aluna_privacy_requests',r.id,r.completed_at,null,h.id,h.next_review_at,
    case when h.id is not null then 'active_hold' else 'individual_review' end,
    case when h.id is not null and h.next_review_at<=now() then 'reassess_hold'
         when h.id is not null then 'hold_active' else 'review_identity_evidence' end
  from public.aluna_privacy_requests r
  left join public.aluna_retention_holds h on h.source_table='aluna_privacy_requests'
    and h.record_id=r.id and h.released_at is null
  where r.status in ('completed','denied') and exists (
    select 1 from public.aluna_privacy_request_events e where e.request_id=r.id
      and e.event_type in ('manual_verified','verification_rejected') and e.summary<>''
  );
revoke all on public.aluna_retention_review from public, anon, authenticated;
grant select on public.aluna_retention_review to service_role;

-- Preview and execution use the same bounds. The one-hour token issuance
-- window stays intact for the existing email throttle. Held dossiers retain
-- their evidence and consumption timestamps, without retaining obsolete secrets.
create function public.aluna_dispose_expired_privacy_credentials(
  p_admin uuid, p_limit integer default 100, p_preview boolean default true
) returns table (verification_tokens bigint, download_digests bigint)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 or p_preview is null then
    raise exception 'Invalid disposition bounds' using errcode = '22023';
  end if;
  if p_preview then
    return query select
      (select count(*) from (select 1 from public.aluna_privacy_verification_tokens
        where expires_at <= now() and created_at <= now() - interval '1 hour'
        order by expires_at, token_hash limit p_limit) v),
      (select count(*) from (select 1 from public.aluna_privacy_requests
        where download_token_hash is not null and download_expires_at <= now()
        order by download_expires_at,id limit p_limit) d);
    return;
  end if;
  return query
    with verification as (
      select token_hash from public.aluna_privacy_verification_tokens
      where expires_at <= now() and created_at <= now() - interval '1 hour'
      order by expires_at,token_hash limit p_limit for update skip locked
    ), removed as (
      delete from public.aluna_privacy_verification_tokens t using verification v
      where t.token_hash = v.token_hash returning 1
    ), downloads as (
      select id from public.aluna_privacy_requests
      where download_token_hash is not null and download_expires_at <= now()
      order by download_expires_at,id limit p_limit for update skip locked
    ), cleared as (
      update public.aluna_privacy_requests r set download_token_hash=null
      from downloads d where r.id=d.id returning 1
    )
    select (select count(*) from removed),(select count(*) from cleared);
end $$;
revoke all on function public.aluna_dispose_expired_privacy_credentials(uuid,integer,boolean)
  from public, anon, authenticated;
grant execute on function public.aluna_dispose_expired_privacy_credentials(uuid,integer,boolean) to service_role;

-- Dossiers require an individual decision. A completed date alone does not
-- authorize destruction. Lock the dossier first, as the hold workflow does.
alter table public.aluna_retention_audit drop constraint aluna_retention_audit_action_check,
  add constraint aluna_retention_audit_action_check
    check (action in ('hold_created','hold_reviewed','hold_released','dossier_deleted'));

create function public.aluna_dispose_retention_dossier(
  p_admin uuid, p_policy text, p_record uuid, p_reason text, p_preview boolean default true
) returns text language plpgsql security definer set search_path = '' as $$
declare v_source text;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode = '42501';
  end if;
  if p_policy is null or p_policy not in ('B14','B15') or p_record is null or p_preview is null
    or length(btrim(coalesce(p_reason,''))) not between 20 and 1000 then
    raise exception 'Individual disposition rationale required' using errcode = '22023';
  end if;
  if p_policy='B14' then
    v_source := 'aluna_privacy_requests';
    if not p_preview then
      perform 1 from public.aluna_privacy_requests where id=p_record for update;
    end if;
  else
    v_source := 'aluna_community_reports';
    if not p_preview then
      perform 1 from public.aluna_community_reports where id=p_record for update;
    end if;
  end if;
  if not exists (
    select 1 from public.aluna_retention_case_review
    where policy_code=p_policy and record_id=p_record and retention_status='expired_review'
  ) then return 'ineligible'; end if;
  -- Delivered copies and long-term deletion evidence require separate classification.
  if p_policy='B14' and (
    exists (select 1 from public.aluna_privacy_requests where id=p_record and request_type='deletion')
    or exists (select 1 from public.aluna_privacy_requests where parent_request_id=p_record
      and status not in ('completed','denied'))
    or exists (select 1 from public.aluna_privacy_responses where request_id=p_record
      and (message_id is not null or notification_id is not null))
  ) or p_policy='B15' and (
    exists (select 1 from public.aluna_moderation_responses where report_id=p_record
      and (message_id is not null or notification_id is not null))
    or exists (select 1 from public.aluna_community_reports r
      join public.aluna_hidden_content h using(target_kind,target_id) where r.id=p_record)
  ) then return 'linked_evidence_review'; end if;
  if p_preview then return 'eligible_after_individual_review'; end if;
  if p_policy='B14' then
    delete from public.aluna_privacy_requests where id=p_record;
  else
    delete from public.aluna_moderation_extensions where report_id=p_record;
    delete from public.aluna_moderation_responses where report_id=p_record;
    delete from public.aluna_moderation_dossier_events where report_id=p_record;
    delete from public.aluna_community_moderation_events where report_id=p_record;
    delete from public.aluna_community_reports where id=p_record;
  end if;
  insert into public.aluna_retention_audit(policy_code,source_table,record_id,administrator_id,
    action,justification,result)
  values(p_policy,v_source,p_record,p_admin,'dossier_deleted',btrim(p_reason),'deleted');
  return 'deleted';
end $$;
revoke all on function public.aluna_dispose_retention_dossier(uuid,text,uuid,text,boolean)
  from public, anon, authenticated;
grant execute on function public.aluna_dispose_retention_dossier(uuid,text,uuid,text,boolean) to service_role;

update public.aluna_retention_policies set enforcement = case code
  when 'B03' then '30-day candidate review; Auth-aware disposition pending'
  when 'B04' then 'Deletion RPC, Storage queue and pending account review'
  when 'B14' then 'Timed case review, holds and individually approved disposition'
  when 'B15' then 'Timed case review, holds and individually approved disposition'
  when 'B19' then 'Completed privacy cases with manual verification evidence flagged for review'
  when 'B22' then 'Expiry checks and bounded preview / manual credential disposition'
end, implementation_status='partial'
where code in ('B03','B04','B14','B15','B19','B22');

commit;
