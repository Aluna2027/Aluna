begin;

-- Keep impact and verification summaries queryable while enforcing the
-- evidence boundary in SQL, including when a member calls the Data API.
revoke select on public.proofs, public.proof_verification_events from public, anon, authenticated;
grant select (id,actor_id,mission_id,city_id,contribution_id,post_id,evidence_type,
  occurred_on,verification_level,created_at) on public.proofs to authenticated;
grant select (id,proof_id,previous_level,new_level,method,evidence_origin,recorded_at)
  on public.proof_verification_events to authenticated;
grant select on public.proofs, public.proof_verification_events to service_role;

create function public.aluna_private_proof_evidence(p_proof uuid)
returns table (result_text text,evidence_description text,evidence_url text,latitude numeric,longitude numeric,
  post_snapshot text,review_details jsonb)
language sql stable security definer set search_path = '' as $$
  select p.result_text,p.evidence_description,p.evidence_url,p.latitude,p.longitude,p.post_snapshot,
    coalesce((select jsonb_object_agg(e.id,
      jsonb_build_object('reason',e.reason,'verifier_actor_id',e.verifier_actor_id))
      from public.proof_verification_events e where e.proof_id=p.id),'{}'::jsonb)
  from public.proofs p where p.id=p_proof and public.aluna_is_active_account() and (
    public.can_act_as(p.actor_id) or public.is_aluna_super_admin()
    or (public.my_proof_verifier_level() >= 3 and not exists (
      select 1 from public.pr43_contribution_results r where r.proof_id=p.id
    ))
    or exists (
      select 1 from public.pr43_contribution_results r
      where r.proof_id=p.id and (public.is_aluna_admin() or exists (
        select 1 from public.pr43_l3_assignments a where a.result_id=r.id
          and a.reviewer_profile_id=auth.uid() and a.revoked_at is null
      ))
    )
  )
$$;
revoke all on function public.aluna_private_proof_evidence(uuid) from public,anon,authenticated;
grant execute on function public.aluna_private_proof_evidence(uuid) to authenticated;

create or replace function public.impact_graph_edges_for(p_actor uuid default null,p_mission uuid default null,p_community uuid default null,p_city uuid default null)
returns table(source_type text,source_id uuid,relation text,target_type text,target_id uuid,metadata jsonb,occurred_at timestamptz)
language sql stable security invoker set search_path='' as $$
 with relevant_missions as (
  select distinct m.* from public.missions m left join public.mission_participations mp on mp.mission_id=m.id
  where (p_mission is null or m.id=p_mission) and (p_community is null or m.community_id=p_community) and (p_city is null or m.city_id=p_city)
    and (p_actor is null or m.created_by_actor_id=p_actor or mp.actor_id=p_actor)
 ), relevant_contributions as (
  select c.* from public.contributions c where (p_actor is null or c.actor_id=p_actor)
   and (p_mission is null or c.mission_id=p_mission) and (p_community is null or c.community_id=p_community) and (p_city is null or c.city_id=p_city)
 ), relevant_proofs as (
  select p.id,p.contribution_id,p.evidence_type,p.verification_level,p.created_at from public.proofs p left join relevant_contributions c on c.id=p.contribution_id
  where (p_actor is null or p.actor_id=p_actor) and (p_mission is null or p.mission_id=p_mission)
   and (p_city is null or p.city_id=p_city) and (p_community is null or c.community_id=p_community)
 )
 select case when a.profile_id is not null then 'user' else 'organization' end,coalesce(a.profile_id,a.organization_id),'represented_by','actor',a.id,
   jsonb_build_object('profile_id',a.profile_id,'organization_id',a.organization_id),a.created_at
 from public.actors a where p_actor is null or a.id=p_actor
 union all select 'actor',m.created_by_actor_id,'created','mission',m.id,'{}'::jsonb,m.created_at from relevant_missions m
 union all select 'actor',mp.actor_id,'participated','mission',mp.mission_id,jsonb_build_object('kind',mp.participation_kind),mp.joined_at from public.mission_participations mp join relevant_missions m on m.id=mp.mission_id
 union all select 'mission',m.id,'located_in','community',m.community_id,'{}'::jsonb,m.created_at from relevant_missions m where m.community_id is not null
 union all select 'mission',m.id,'located_in','city',m.city_id,'{}'::jsonb,m.created_at from relevant_missions m
 union all select 'actor',c.actor_id,'contributed_to','contribution',c.id,jsonb_build_object('type',c.contribution_type,'quantity',c.quantity,'unit',c.quantity_unit),c.created_at from relevant_contributions c
 union all select 'contribution',c.id,'contributed_to','mission',c.mission_id,'{}'::jsonb,c.created_at from relevant_contributions c where c.mission_id is not null
 union all select 'contribution',c.id,'located_in','community',c.community_id,'{}'::jsonb,c.created_at from relevant_contributions c where c.community_id is not null
 union all select 'contribution',c.id,'located_in','city',c.city_id,'{}'::jsonb,c.created_at from relevant_contributions c where c.city_id is not null
 union all select 'contribution',p.contribution_id,'supported_by','proof',p.id,jsonb_build_object('evidence_type',p.evidence_type),p.created_at from relevant_proofs p where p.contribution_id is not null
 union all select 'proof',p.id,'verified_by','verification',e.id,jsonb_build_object('level',e.new_level,'method',e.method,'origin',e.evidence_origin),e.recorded_at from relevant_proofs p join public.proof_verification_events e on e.proof_id=p.id
 union all select 'proof',p.id,'measured_by','impact_metric',null,jsonb_build_object('verification_level',p.verification_level),p.created_at from relevant_proofs p
 order by 7 desc
$$;

revoke execute on function public.impact_graph_edges_for(uuid,uuid,uuid,uuid) from public,anon;

commit;
