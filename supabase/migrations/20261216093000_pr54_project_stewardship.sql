begin;

-- Ownership is the existing operational role on each project. Written
-- acknowledgements are tracked using existing privacy support dossiers.
create function public.aluna_transfer_deletion_stewardship(
  p_admin uuid,p_deletion uuid,p_consent uuid,p_kind text,p_project uuid,p_successor uuid
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_departing uuid;
  v_accepting uuid;
  v_current_actor uuid;
  v_incoming_org uuid;
  v_source text;
  v_policy text;
  v_expected text;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_kind is null or p_kind not in ('mesh','mission','campaign') or p_project is null or p_successor is null then
    raise exception 'Invalid stewardship request' using errcode='22023';
  end if;

  select user_id into v_departing from public.aluna_privacy_requests where id=p_deletion;
  select user_id into v_accepting from public.aluna_privacy_requests where id=p_consent;
  if v_departing is null or v_accepting is null or v_departing=v_accepting then return 'unverified'; end if;
  perform 1 from auth.users where id in (v_departing,v_accepting) order by id for update;
  if exists (select 1 from auth.users where id in (v_departing,v_accepting)
      and (deleted_at is not null or banned_until>now())) then return 'unverified'; end if;
  lock table public.organization_members, public.mesh_community_members in share row exclusive mode;
  perform 1 from public.aluna_privacy_requests where id in (p_deletion,p_consent) order by id for update;
  v_expected := format('Stewardship authorization v1: %s %s %s',p_kind,p_project,p_successor);
  if not exists (
    select 1 from public.aluna_privacy_requests
    where id=p_deletion and user_id=v_departing and request_type='deletion'
      and verification_status in ('authenticated','email_verified','manual_verified')
      and status not in ('completed','denied') and v_expected=any(string_to_array(details,E'\n'))
  ) or not exists (
    select 1 from public.aluna_privacy_requests
    where id=p_consent and user_id=v_accepting and request_type='support'
      and verification_status='authenticated' and status='new'
      and deadline_at>now() and details=v_expected
  ) then return 'unverified'; end if;

  select id into v_current_actor from public.actors where profile_id=v_departing;
  select organization_id into v_incoming_org from public.actors
    where id=p_successor and (profile_id=v_accepting or organization_id is not null);
  if not found or p_successor=v_current_actor then return 'ineligible'; end if;
  if v_incoming_org is not null and not exists (
    select 1 from public.organization_members m join public.organizations o on o.id=m.organization_id
    where m.profile_id=v_accepting and m.organization_id=v_incoming_org and m.member_role='admin'
      and o.removed_at is null
  ) then return 'ineligible'; end if;

  if p_kind='mesh' then
    perform 1 from public.mesh_communities where id=p_project and removed_at is null for update;
    if not found or not exists (
      select 1 from public.mesh_community_members
      where community_id=p_project and actor_id=v_current_actor and member_role='steward'
    ) then return 'ineligible'; end if;
    update public.mesh_community_members set member_role='steward'
      where community_id=p_project and actor_id=p_successor;
    if not found then return 'ineligible'; end if;
    v_source := 'mesh_communities'; v_policy := 'B06';
  elsif p_kind='mission' then
    perform 1 from public.missions where id=p_project and created_by_actor_id=v_current_actor
      and removed_at is null for update;
    if not found then return 'ineligible'; end if;
    perform 1 from public.mission_participations where mission_id=p_project
      and actor_id=p_successor and participation_kind='join_team' for update;
    if not found then return 'ineligible'; end if;
    update public.missions set created_by_actor_id=p_successor,updated_at=now() where id=p_project;
    v_source := 'missions'; v_policy := 'B07';
  else
    perform 1 from public.fundraising_campaigns where id=p_project and actor_id=v_current_actor
      and removed_at is null and archived_at is null for update;
    if not found then return 'ineligible'; end if;
    if exists (select 1 from public.donation_checkouts where campaign_id=p_project)
      or exists (select 1 from public.fundraiser_donations where campaign_id=p_project) then
      return 'financial_review';
    end if;
    perform 1 from public.mission_participations mp
      join public.fundraising_campaigns fc on fc.mission_id=mp.mission_id
      where fc.id=p_project and mp.actor_id=p_successor and mp.participation_kind='join_team'
      for update of mp;
    if not found then return 'ineligible'; end if;
    update public.fundraising_campaigns set actor_id=p_successor,updated_at=now() where id=p_project;
    v_source := 'fundraising_campaigns'; v_policy := 'B08';
  end if;

  update public.aluna_privacy_requests set status='completed',completed_at=now(),last_actor_id=p_admin
    where id=p_consent;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_deletion,p_admin,'status_changed','An authorized project steward accepted operational responsibility');
  insert into public.aluna_retention_audit(policy_code,source_table,record_id,administrator_id,
    action,justification,result)
    values(v_policy,v_source,p_project,p_admin,'stewardship_transferred',
      'Both parties authorized the existing operational role for this project.','transferred');
  return 'transferred';
end $$;

alter table public.aluna_retention_audit drop constraint aluna_retention_audit_action_check,
  add constraint aluna_retention_audit_action_check check (
    action in ('hold_created','hold_reviewed','hold_released','dossier_deleted','stewardship_transferred'));

revoke all on function public.aluna_transfer_deletion_stewardship(uuid,uuid,uuid,text,uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.aluna_transfer_deletion_stewardship(uuid,uuid,uuid,text,uuid,uuid) to service_role;

commit;
