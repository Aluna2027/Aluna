begin;

-- Forward-only correction: lock the referenced case before inserting a hold.
-- This prevents an orphaned hold when a direct delete wins a concurrent race.
create or replace function public.aluna_manage_retention_hold(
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
    -- Serialize with direct deletion and account-deletion scrubbing of this
    -- exact case. A concurrent delete must finish before the hold can exist.
    if p_policy='B14' then
      perform 1 from public.aluna_privacy_requests where id=p_record for update;
    else
      perform 1 from public.aluna_community_reports where id=p_record for update;
    end if;
    if not found then raise exception 'Record unavailable or already scrubbed' using errcode='P0002'; end if;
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

commit;
