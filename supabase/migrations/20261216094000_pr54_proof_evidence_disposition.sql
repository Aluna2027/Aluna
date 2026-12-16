begin;

-- Keep the fact and level of verification. Allow an exact, reviewed legacy
-- proof to lose coordinates and other evidence without altering impact totals.
alter table public.proofs add column evidence_redacted_at timestamptz;
alter table public.proofs drop constraint geolocation_has_coordinates,
  add constraint geolocation_has_coordinates
    check (evidence_type<>'geolocation' or latitude is not null or evidence_redacted_at is not null);

alter table public.aluna_retention_audit drop constraint aluna_retention_audit_action_check,
  add constraint aluna_retention_audit_action_check check (
    action in ('hold_created','hold_reviewed','hold_released','dossier_deleted','stewardship_transferred','proof_evidence_removed'));

create function public.aluna_dispose_closed_account_proof(
  p_admin uuid,p_proof uuid,p_reason text,p_preview boolean default true
) returns text language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_proof is null or p_preview is null or length(btrim(coalesce(p_reason,''))) not between 20 and 1000 then
    raise exception 'Individual disposition rationale required' using errcode='22023';
  end if;
  if not p_preview then
    perform 1 from public.proofs where id=p_proof for update;
  end if;
  select a.profile_id into v_owner from public.proofs p
    join public.actors a on a.id=p.actor_id join auth.users u on u.id=a.profile_id
    where p.id=p_proof and p.evidence_redacted_at is null and u.deleted_at is not null
      and p.verification_level<3;
  if not found or exists (select 1 from public.pr43_contribution_results where proof_id=p_proof)
    or exists (
      select 1 from public.proof_verification_events
      where proof_id=p_proof and (new_level>=3 or evidence_origin<>'manual')
    ) then return 'ineligible'; end if;
  if exists (
    select 1 from public.aluna_retention_holds h
    join public.aluna_privacy_requests r on h.record_id=r.id
    where h.source_table='aluna_privacy_requests' and h.released_at is null and r.user_id=v_owner
  ) or exists (
    select 1 from public.aluna_retention_holds h
    join public.aluna_community_reports r on h.record_id=r.id
    where h.source_table='aluna_community_reports' and h.released_at is null
      and (r.reporter_id=v_owner or r.target_profile_id=v_owner or (r.target_kind='user' and r.target_id=v_owner))
  ) then return 'linked_evidence_review'; end if;
  if p_preview then return 'eligible_after_individual_review'; end if;
  update public.proofs set latitude=null,longitude=null,post_snapshot=null,evidence_url=null,
    evidence_description='Supporting evidence removed after retention review.',
    result_text='Detailed results removed after retention review.',evidence_redacted_at=now()
    where id=p_proof;
  update public.proof_verification_events set reason='Detailed reasons removed after retention review.',
    source_reference=null,source_sha256=null where proof_id=p_proof;
  insert into public.aluna_retention_audit(policy_code,source_table,record_id,administrator_id,
    action,justification,result)
    values('B10','proofs',p_proof,p_admin,'proof_evidence_removed',btrim(p_reason),'evidence_removed');
  return 'evidence_removed';
end $$;

revoke all on function public.aluna_dispose_closed_account_proof(uuid,uuid,text,boolean)
  from public,anon,authenticated;
grant execute on function public.aluna_dispose_closed_account_proof(uuid,uuid,text,boolean) to service_role;
update public.aluna_retention_policies set enforcement='Private proof detail and exact reviewed legacy evidence disposition',
  implementation_status='partial' where code='B10';

commit;
