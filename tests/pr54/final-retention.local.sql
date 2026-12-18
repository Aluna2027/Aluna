-- Run only against an isolated, migrated PostgreSQL fixture database.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check_result(p_ok boolean,p_message text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception '%',p_message; end if;
end $$;

do $$
declare
  admin uuid := '61000000-0000-4000-8000-000000000001';
  departing uuid := '61000000-0000-4000-8000-000000000002';
  incoming uuid := '61000000-0000-4000-8000-000000000003';
  shared uuid := '61000000-0000-4000-8000-000000000004';
  old_signup uuid := gen_random_uuid();
  new_signup uuid := gen_random_uuid();
  departure_actor uuid;
  incoming_actor uuid;
  shared_actor uuid;
  request_a uuid := gen_random_uuid();
  request_b uuid := gen_random_uuid();
  case_held uuid := gen_random_uuid();
  case_expired uuid := gen_random_uuid();
  case_recent uuid := gen_random_uuid();
  report_expired uuid := gen_random_uuid();
  hold uuid;
  place uuid := gen_random_uuid();
  mesh uuid := gen_random_uuid();
  shared_mesh uuid := gen_random_uuid();
  mission uuid := gen_random_uuid();
  empty_campaign uuid := gen_random_uuid();
  paid_campaign uuid := gen_random_uuid();
  checkout uuid := gen_random_uuid();
  donation uuid := gen_random_uuid();
  deletion uuid := gen_random_uuid();
  consent uuid;
  session_id uuid := gen_random_uuid();
  shared_session uuid := gen_random_uuid();
  post uuid := gen_random_uuid();
  proof uuid := gen_random_uuid();
  verified_proof uuid := gen_random_uuid();
  before_count bigint;
  before_verified bigint;
  before_rollup jsonb;
  phrase text;
  result text;
  request_count bigint;
  digest_count bigint;
  recipient text;
  attachment text;
  supplement uuid;
begin
  perform pg_temp.check_result(not has_function_privilege('authenticated',
    'public.aluna_consume_supplementary_disclosure(uuid,text)','execute'),
    'Ordinary member can call the consume RPC');
  perform pg_temp.check_result(not has_table_privilege('anon','public.aluna_retention_review','select'),
    'Anonymous review access');
  perform pg_temp.check_result(not has_column_privilege('authenticated','public.proofs','latitude','select')
    and not has_column_privilege('authenticated','public.proofs','evidence_url','select')
    and not has_column_privilege('authenticated','public.proof_verification_events','reason','select'),
    'Private proof detail is selectable');
  perform pg_temp.check_result(has_column_privilege('authenticated','public.proofs','verification_level','select'),
    'Shared verification summary unavailable');

  insert into auth.users(id,email,created_at,email_confirmed_at) values
    (admin,'retention-admin@example.test',now(),now()),(departing,'departing@example.test',now(),now()),
    (incoming,'incoming@example.test',now(),now()),(shared,'shared@example.test',now(),now()),
    (old_signup,'old-signup@example.test',now()-interval '31 days',null),
    (new_signup,'new-signup@example.test',now()-interval '29 days',null);
  insert into public.aluna_super_admins(profile_id) values(admin);
  select id into strict departure_actor from public.actors where profile_id=departing;
  select id into strict incoming_actor from public.actors where profile_id=incoming;
  select id into strict shared_actor from public.actors where profile_id=shared;

  perform pg_temp.check_result((select retention_status='individual_review' from public.aluna_retention_review
    where policy_code='B03' and record_id=old_signup),'Overdue signup missing');
  perform pg_temp.check_result((select retention_status='within_period' from public.aluna_retention_review
    where policy_code='B03' and record_id=new_signup),'Current signup classified as overdue');

  insert into public.aluna_privacy_requests(id,requester_email,request_type,verification_status,
    status,completed_at,download_token_hash,download_expires_at,download_consumed_at) values
    (request_a,'external-one@example.test','access','manual_verified','under_review',null,null,null,null),
    (request_b,'external-two@example.test','portability','manual_verified','under_review',null,null,null,null),
    (case_held,'held@example.test','access','manual_verified','completed',now()-interval '13 months',
      repeat('a',64),now()-interval '2 hours',now()-interval '3 hours'),
    (case_expired,'expired@example.test','access','manual_verified','completed',now()-interval '13 months',null,null,null),
    (case_recent,'recent@example.test','access','manual_verified','completed',now()-interval '11 months',null,null,null);
  insert into public.aluna_privacy_verification_tokens(token_hash,request_id,created_at,expires_at) values
    (repeat('b',64),request_a,now()-interval '2 hours',now()-interval '90 minutes'),
    (repeat('c',64),request_a,now()-interval '40 minutes',now()-interval '10 minutes'),
    (repeat('d',64),request_b,now(),now()+interval '30 minutes');
  hold := public.aluna_manage_retention_hold('create',admin,'B14',case_held,'Specific synthetic dispute evidence',
    'Release after legal review',now()+interval '1 month');
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(case_held,admin,'manual_verified','Synthetic identity rationale');
  perform pg_temp.check_result(exists(select from public.aluna_retention_review where policy_code='B19'
    and record_id=case_held and retention_status='active_hold'),'Identity evidence hold lost in review');

  select verification_tokens,download_digests into request_count,digest_count
    from public.aluna_dispose_expired_privacy_credentials(admin,1,true);
  perform pg_temp.check_result(request_count=1 and digest_count=1,'Credential preview mismatch');
  perform pg_temp.check_result(exists(select 1 from public.aluna_privacy_verification_tokens
    where token_hash=repeat('b',64)),'Preview changed data');
  select verification_tokens,download_digests into request_count,digest_count
    from public.aluna_dispose_expired_privacy_credentials(admin,1,false);
  perform pg_temp.check_result(request_count=1 and digest_count=1
    and exists(select from public.aluna_privacy_verification_tokens where token_hash=repeat('c',64))
    and exists(select from public.aluna_privacy_verification_tokens where token_hash=repeat('d',64))
    and exists(select from public.aluna_privacy_requests where id=case_held
      and download_token_hash is null and download_consumed_at is not null),'Credential disposition mismatch');
  perform pg_temp.check_result(public.aluna_dispose_retention_dossier(admin,'B14',case_held,
    'Synthetic individual classification supports deletion',false)='ineligible','Held dossier deleted');
  perform pg_temp.check_result(public.aluna_dispose_retention_dossier(admin,'B14',case_recent,
    'Synthetic individual classification supports deletion',false)='ineligible','Early dossier deletion');
  perform pg_temp.check_result(public.aluna_dispose_retention_dossier(admin,'B14',case_expired,
    'Synthetic individual classification supports deletion')='eligible_after_individual_review','Case preview mismatch');
  perform pg_temp.check_result(public.aluna_dispose_retention_dossier(admin,'B14',case_expired,
    'Synthetic individual classification supports deletion',false)='deleted','Expired dossier not disposed');
  perform pg_temp.check_result(exists(select from public.aluna_retention_holds where id=hold and released_at is null),
    'Active hold disappeared');
  insert into public.aluna_community_reports(id,reporter_id,target_kind,target_id,category,status)
    values(report_expired,departing,'user',incoming,'other','resolved');
  insert into public.aluna_community_moderation_events(report_id,reviewer_id,action,reason,occurred_at)
    values(report_expired,admin,'resolved','Synthetic case resolution',now()-interval '25 months');
  insert into public.aluna_moderation_responses(report_id,administrator_id,body) values
    (report_expired,admin,'Synthetic private decision');
  perform pg_temp.check_result(public.aluna_dispose_retention_dossier(admin,'B15',report_expired,
    'Synthetic individual classification supports deletion',false)='deleted','Expired moderation dossier not disposed');
  perform pg_temp.check_result(not exists(select from public.aluna_moderation_responses where report_id=report_expired),
    'Moderation response survived disposition');

  recipient := public.aluna_offer_supplementary_disclosure(request_a,admin,repeat('e',64),
    'Reviewed synthetic access response','Synthetic personal fields','Other persons were removed','Article 15 individual access assessment');
  perform pg_temp.check_result(recipient='external-one@example.test','Wrong requester selected');
  select supplementary_response_id into strict supplement from public.aluna_privacy_requests where id=request_a;
  perform pg_temp.check_result(exists(select from public.aluna_privacy_disclosure_decisions
    where request_id=request_a and response_id=supplement and outcome='offered'),'Missing response-bound decision');
  perform pg_temp.check_result(not exists(select from public.aluna_consume_supplementary_disclosure(request_b,repeat('e',64))),
    'Cross-request token accepted');
  perform pg_temp.check_result(not exists(select from public.aluna_consume_supplementary_disclosure(request_a,repeat('1',64))),
    'Wrong code accepted');
  perform pg_temp.check_result(public.aluna_revoke_supplementary_disclosure(request_a,admin),
    'Revocation failed');
  perform pg_temp.check_result(not exists(select from public.aluna_consume_supplementary_disclosure(request_a,repeat('e',64))),
    'Revoked code accepted');
  perform public.aluna_offer_supplementary_disclosure(request_a,admin,repeat('f',64),null,
    'Synthetic personal fields','Other persons were removed','Article 15 individual access assessment',supplement);
  perform pg_temp.check_result(not public.aluna_revoke_supplementary_disclosure(request_a,admin,repeat('e',64)),
    'Previous failed email can revoke a newer authorization');
  update public.aluna_privacy_requests set download_expires_at=now()-interval '1 second' where id=request_a;
  perform pg_temp.check_result(not exists(select from public.aluna_consume_supplementary_disclosure(request_a,repeat('f',64))),
    'Expired code accepted');
  perform public.aluna_offer_supplementary_disclosure(request_a,admin,repeat('2',64),null,
    'Synthetic personal fields','Other persons were removed','Article 15 individual access assessment',supplement);
  select body into attachment from public.aluna_consume_supplementary_disclosure(request_a,repeat('2',64));
  perform pg_temp.check_result(attachment='Reviewed synthetic access response','Valid release returned wrong file');
  perform pg_temp.check_result(not exists(select from public.aluna_consume_supplementary_disclosure(request_a,repeat('2',64))),
    'Supplement replay accepted');
  perform pg_temp.check_result(exists(select from public.aluna_privacy_responses
    where id=supplement and delivered_at is not null),'Release evidence missing');
  perform public.aluna_offer_supplementary_disclosure(request_b,admin,repeat('3',64),'{"data":["synthetic"]}',
    'Synthetic portable fields','Other persons were removed','Article 20 this information was supplied by requester');
  select supplementary_response_id into strict supplement from public.aluna_privacy_requests where id=request_b;
  update public.aluna_privacy_requests set requester_email='new-address@example.test' where id=request_b;
  perform pg_temp.check_result(not exists(select from public.aluna_consume_supplementary_disclosure(request_b,repeat('3',64))),
    'Identity change did not revoke the offer');
  begin
    perform public.aluna_offer_supplementary_disclosure(request_b,admin,repeat('3',64),null,
      'Synthetic portable fields','Other persons were removed','Article 20 this information was supplied by requester',supplement);
    raise exception 'Previous identity attachment reissued';
  exception when insufficient_privilege then null;
  end;
  perform public.aluna_record_privacy_exception(request_a,admin,'article15_copy_fee',
    'A second requested copy','Documented administrative cost calculation for a second copy',250);
  begin
    perform public.aluna_record_privacy_exception(request_b,admin,'article15_copy_fee',
      'A second requested copy','Documented administrative cost calculation for a second copy',250);
    raise exception 'Article 15 copy fee accepted for portability';
  exception when invalid_parameter_value then null;
  end;

  insert into public.places(id,name,country_code,source_key) values(place,'Synthetic City','NL','nl-synthetic-pr54');
  insert into public.mesh_communities(id,city_id,name,location_text) values
    (mesh,place,'Sole Steward Mesh','Synthetic City'),(shared_mesh,place,'Shared Steward Mesh','Synthetic City');
  insert into public.mesh_community_members(community_id,actor_id,member_role) values
    (mesh,departure_actor,'steward'),(mesh,incoming_actor,'member'),
    (shared_mesh,shared_actor,'steward'),(shared_mesh,incoming_actor,'steward');
  insert into public.missions(id,city_id,created_by_actor_id,title,overview,location_text,goal)
    values(mission,place,departure_actor,'Synthetic Mission','Synthetic Mission description','Synthetic City','Synthetic goal');
  insert into public.mission_participations(mission_id,actor_id,participation_kind) values(mission,incoming_actor,'join_team');
  insert into public.fundraising_campaigns(id,mission_id,actor_id,title,story,goal_amount,currency_code)
    values(empty_campaign,mission,departure_actor,'Unfunded Campaign','Synthetic campaign story',100,'EUR'),
          (paid_campaign,mission,departure_actor,'Funded Campaign','Synthetic campaign story',100,'EUR');
  insert into public.donation_checkouts(id,request_key,campaign_id,donor_user_id,amount_minor,currency_code,frequency,donation_kind,donor_kind,status)
    values(checkout,gen_random_uuid(),paid_campaign,departing,5000,'EUR','once','standard','individual','paid');
  insert into public.fundraiser_donations(id,campaign_id,donor_reference,amount,currency_code,provider_reference,confirmed_at,checkout_id,refunded_amount)
    values(donation,paid_campaign,'synthetic-reference',50,'EUR','synthetic-provider-reference',now(),checkout,10);
  insert into public.donation_refunds(provider_refund_id,donation_id,amount,status)
    values('synthetic-refund',donation,10,'succeeded');
  insert into auth.sessions(id,user_id,created_at,updated_at) values
    (session_id,departing,now(),now()),(shared_session,shared,now(),now());
  perform pg_temp.check_result(public.aluna_delete_account(departing,session_id)='protected','Sole steward closure bypassed');
  perform pg_temp.check_result(public.aluna_delete_account(shared,shared_session)='deleted','Shared steward closure failed');
  perform pg_temp.check_result(exists(select from public.mesh_community_members where community_id=shared_mesh
    and actor_id=incoming_actor and member_role='steward'),'Shared community lost active steward');

  insert into public.aluna_privacy_requests(id,user_id,requester_email,request_type,verification_status)
    values(deletion,departing,'departing@example.test','deletion','authenticated');
  foreach result in array array['mesh','mission','campaign','funded'] loop
    declare
      project_id uuid := case result when 'mesh' then mesh when 'mission' then mission
        when 'campaign' then empty_campaign else paid_campaign end;
      project_kind text := case when result='funded' then 'campaign' else result end;
    begin
      phrase := format('Stewardship authorization v1: %s %s %s',project_kind,project_id,incoming_actor);
      update public.aluna_privacy_requests set details=phrase where id=deletion;
      perform pg_temp.check_result(public.aluna_transfer_deletion_stewardship(admin,deletion,deletion,
        project_kind,project_id,incoming_actor)='unverified','Unconsented transfer accepted');
      insert into public.aluna_privacy_requests(user_id,requester_email,request_type,verification_status,details)
        values(incoming,'incoming@example.test','support','authenticated',phrase) returning id into consent;
      perform pg_temp.check_result(public.aluna_transfer_deletion_stewardship(admin,deletion,consent,
        project_kind,project_id,incoming_actor)=case when result='funded' then 'financial_review' else 'transferred' end,
        'Unexpected transfer result for '||result);
      if result<>'funded' then
        perform pg_temp.check_result(public.aluna_transfer_deletion_stewardship(admin,deletion,consent,
          project_kind,project_id,incoming_actor)='unverified','Stewardship consent reused');
      end if;
    end;
  end loop;
  perform pg_temp.check_result(exists(select from public.fundraiser_donations
    where id=donation and amount=50 and refunded_amount=10)
    and exists(select from public.donation_refunds where donation_id=donation and amount=10)
    and exists(select from public.fundraising_campaigns where id=paid_campaign and actor_id=departure_actor),
    'Financial records or funded campaign stewardship changed');

  insert into public.posts(id,actor_id,body) values(post,departure_actor,'Synthetic source content');
  insert into public.proofs(id,actor_id,mission_id,post_id,post_snapshot,evidence_type,evidence_url,evidence_description,
    latitude,longitude,result_text,occurred_on,verification_level)
  values(proof,departure_actor,mission,post,'Sensitive synthetic snapshot','geolocation','https://example.test/fixture',
    'Synthetic precise evidence',52.123456,4.123456,'Synthetic result narrative',current_date,2),
    (verified_proof,departure_actor,mission,post,null,'photo',null,'Synthetic verified evidence',
    null,null,'Synthetic verified result',current_date,3);
  insert into public.proof_verification_events(proof_id,new_level,verifier_actor_id,verifier_profile_id,method,reason)
    values(proof,2,incoming_actor,incoming,'peer_attestation','Synthetic reviewer rationale');
  perform set_config('request.jwt.claim.sub',incoming::text,true);
  perform pg_temp.check_result(not exists(select from public.aluna_private_proof_evidence(proof)),
    'Unrelated member retrieved private evidence');
  execute 'set local role authenticated';
  perform pg_temp.check_result(exists(select verification_level from public.proofs where id=proof),
    'Member cannot read verification summary');
  perform pg_temp.check_result(exists(select from public.impact_graph_edges_for(null,mission,null,null)
    where source_id=proof and relation='measured_by' and not (metadata ? 'result')),
    'Shared graph lost proof metadata or exposed the raw result');
  begin
    perform latitude from public.proofs where id=proof;
    raise exception 'Authenticated direct coordinate query succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform reason from public.proof_verification_events where proof_id=proof;
    raise exception 'Authenticated direct reviewer narrative query succeeded';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
  insert into public.proof_verifier_grants(profile_id,max_level,rationale)
    values(incoming,3,'Synthetic reviewer grant');
  perform pg_temp.check_result(exists(select from public.aluna_private_proof_evidence(proof) where latitude=52.123456),
    'Authorized legacy verifier cannot review evidence');
  perform set_config('request.jwt.claim.sub',departing::text,true);
  perform pg_temp.check_result(exists(select from public.aluna_private_proof_evidence(proof) where latitude=52.123456),
    'Owner cannot retrieve their evidence');
  select count(*),count(*) filter(where verification_level>=3) into before_count,before_verified
    from public.proofs where mission_id=mission;
  select public.pr43_impact_rollup(null,mission,null,null) into before_rollup;
  update public.fundraising_campaigns set archived_at=now() where id=paid_campaign;
  perform pg_temp.check_result(public.aluna_delete_account(departing,session_id)='deleted',
    'Creator deletion failed after approved handover and synthetic funded-campaign archive');
  perform pg_temp.check_result(public.aluna_dispose_closed_account_proof(admin,verified_proof,
    'Synthetic case assessment found evidence no longer needed',false)='ineligible','Verified proof evidence disposed');
  perform pg_temp.check_result(public.aluna_dispose_closed_account_proof(admin,proof,
    'Synthetic case assessment found evidence no longer needed')='eligible_after_individual_review','Proof preview failed');
  perform pg_temp.check_result(public.aluna_dispose_closed_account_proof(admin,proof,
    'Synthetic case assessment found evidence no longer needed',false)='evidence_removed','Proof disposition failed');
  perform pg_temp.check_result(exists(select from public.proofs where id=proof and latitude is null
    and longitude is null and evidence_url is null and post_snapshot is null and evidence_redacted_at is not null),
    'Precise identifiers remain after disposition');
  perform pg_temp.check_result((select count(*)=before_count and count(*) filter(where verification_level>=3)=before_verified
    from public.proofs where mission_id=mission),'Proof impact count changed');
  perform pg_temp.check_result(public.pr43_impact_rollup(null,mission,null,null)=before_rollup,'Mission impact rollup changed');
  perform pg_temp.check_result(exists(select from public.missions where id=mission and created_by_actor_id=incoming_actor)
    and exists(select from public.mesh_community_members where community_id=mesh and actor_id=incoming_actor and member_role='steward')
    and exists(select from public.donation_refunds where donation_id=donation and amount=10),
    'Project data or financial evidence lost after closure');
end $$;

rollback;
