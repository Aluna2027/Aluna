-- Run only against the verified disposable local Supabase project.
\set ON_ERROR_STOP on
begin;

insert into auth.users(id, email, raw_user_meta_data)
values
  ('54000000-0000-4000-8000-000000000001', 'pr54-a@example.invalid', '{}'),
  ('54000000-0000-4000-8000-000000000002', 'pr54-b@example.invalid', '{}'),
  ('54000000-0000-4000-8000-000000000003', 'pr54-admin@example.invalid', '{}'),
  ('54000000-0000-4000-8000-000000000004', 'pr54-sole-admin@example.invalid', '{}'),
  ('54000000-0000-4000-8000-000000000005', 'pr54-unencumbered@example.invalid', '{}');
insert into auth.sessions(id,user_id,created_at)
values
  ('54000000-0000-4000-8000-000000000011','54000000-0000-4000-8000-000000000001',now()),
  ('54000000-0000-4000-8000-000000000022','54000000-0000-4000-8000-000000000002',now()),
  ('54000000-0000-4000-8000-000000000033','54000000-0000-4000-8000-000000000003',now()),
  ('54000000-0000-4000-8000-000000000044','54000000-0000-4000-8000-000000000004',now()),
  ('54000000-0000-4000-8000-000000000055','54000000-0000-4000-8000-000000000005',now());

insert into public.aluna_super_admins(profile_id) values ('54000000-0000-4000-8000-000000000003');
insert into public.organizations(id,name,organization_type) values ('54000000-0000-4000-8000-000000000040','PR54 retained organization','company');
insert into public.organization_members(organization_id,profile_id,member_role) values
  ('54000000-0000-4000-8000-000000000040','54000000-0000-4000-8000-000000000004','admin'),
  ('54000000-0000-4000-8000-000000000040','54000000-0000-4000-8000-000000000002','member');
insert into public.posts (id, actor_id, body, visibility)
select '54000000-0000-4000-8000-000000000100', id, 'reportable post text', 'public'
from public.actors where profile_id='54000000-0000-4000-8000-000000000002';
insert into public.comments (id,post_id,actor_id,body)
select '54000000-0000-4000-8000-000000000101', '54000000-0000-4000-8000-000000000100', id, 'reportable reply'
from public.actors where profile_id='54000000-0000-4000-8000-000000000002';
insert into public.aluna_legal_documents(slug,version,body,is_current)
values ('terms-of-service','test-1','Local test terms fixture',true),
       ('community-guidelines','test-1','Local test guidelines fixture',true),
       ('privacy-policy','test-1','Local test privacy fixture',true);

set local role anon;
do $$
begin
  if (select count(*) from public.aluna_legal_documents where version='test-1') <> 3 then
    raise exception 'Anonymous document access failed';
  end if;
  if has_function_privilege('anon','public.aluna_submit_community_report(text,uuid,text,text)','execute')
    or has_function_privilege('authenticated','public.aluna_delete_account(uuid,uuid)','execute')
    or has_table_privilege('authenticated','public.aluna_community_moderation_events','update') then
    raise exception 'Unexpected execution or audit mutation privileges';
  end if;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"54000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"54000000-0000-4000-8000-000000000011"}', true);
set local role authenticated;
select public.aluna_require_active_data_api_session();
select public.aluna_accept_legal_documents('{"terms-of-service":"test-1","community-guidelines":"test-1"}');
select public.aluna_accept_legal_documents('{"terms-of-service":"test-1"}');
do $$
begin
  if (select count(*) from public.aluna_legal_acceptances) <> 2 then raise exception 'Acceptance is not idempotent'; end if;
  begin
    perform public.aluna_accept_legal_documents('{"privacy-policy":"test-1"}');
    raise exception 'Privacy Policy recorded as consent';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.aluna_accept_legal_documents('{"terms-of-service":"stale"}');
    raise exception 'Stale legal version accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.aluna_review_community_report('54000000-0000-4000-8000-000000000100','hide','ordinary user attempted review');
    raise exception 'Ordinary member can moderate reports';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select public.aluna_submit_community_report('user','54000000-0000-4000-8000-000000000002','harassment',null);
select public.aluna_submit_community_report('post','54000000-0000-4000-8000-000000000100','harassment','confidential');
select public.aluna_submit_community_report('post','54000000-0000-4000-8000-000000000100','harassment','duplicate');
select public.aluna_submit_community_report('comment','54000000-0000-4000-8000-000000000101','harassment',null);
select public.aluna_set_user_block('54000000-0000-4000-8000-000000000002',true);
select public.aluna_set_user_block('54000000-0000-4000-8000-000000000002',true);
do $$
begin
  if (select count(*) from public.aluna_list_blocked_users()) <> 1
    or exists (select 1 from public.public_profiles where id='54000000-0000-4000-8000-000000000002')
    or public.can_view_post('54000000-0000-4000-8000-000000000100')
    or exists (select 1 from public.posts where id='54000000-0000-4000-8000-000000000100')
    or exists (select 1 from public.feed_page() where id='54000000-0000-4000-8000-000000000100')
    or exists (select 1 from public.comments where id='54000000-0000-4000-8000-000000000101') then
    raise exception 'Block did not cover projections, direct content or feeds';
  end if;
  begin
    perform public.pr47_vote_comment('54000000-0000-4000-8000-000000000101',1::smallint);
    raise exception 'Blocked source allowed voting on comment';
  exception when raise_exception then
    if sqlerrm <> 'Vote not authorized' then raise; end if;
  end;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"54000000-0000-4000-8000-000000000002","role":"authenticated","session_id":"54000000-0000-4000-8000-000000000022"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.aluna_community_reports)
    or exists (select 1 from public.aluna_list_blocked_users())
    or exists (select 1 from public.aluna_legal_acceptances)
    or exists (select 1 from public.public_profiles where id='54000000-0000-4000-8000-000000000001') then
    raise exception 'Reporter, block direction or acceptance leaked';
  end if;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"54000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"54000000-0000-4000-8000-000000000011"}', true);
set local role authenticated;
select public.aluna_set_user_block('54000000-0000-4000-8000-000000000002',false);
do $$
begin
  if not public.can_view_post('54000000-0000-4000-8000-000000000100') then raise exception 'Unblock did not restore post access'; end if;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"54000000-0000-4000-8000-000000000004","role":"authenticated","session_id":"54000000-0000-4000-8000-000000000044"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.aluna_community_reports) then
    raise exception 'An organization administrator can see centralized reports';
  end if;
  begin
    perform public.aluna_review_community_report('54000000-0000-4000-8000-000000000100','hide','organization administrator attempted review');
    raise exception 'Organization administrator can moderate reports';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

select set_config('request.jwt.claims', '{"sub":"54000000-0000-4000-8000-000000000003","role":"authenticated","session_id":"54000000-0000-4000-8000-000000000033"}', true);
set local role authenticated;
do $$
declare test_report_id uuid;
begin
  if (select count(*) from public.aluna_community_reports where reporter_id='54000000-0000-4000-8000-000000000001') <> 3 then raise exception 'Duplicate report was stored'; end if;
  select id into test_report_id from public.aluna_community_reports where target_kind='post' and target_id='54000000-0000-4000-8000-000000000100';
  perform public.aluna_review_community_report(test_report_id,'under_review','review started');
  perform public.aluna_review_community_report(test_report_id,'hide','confirmed violation');
  perform public.aluna_review_community_report(test_report_id,'hide','idempotent repeat');
  perform public.aluna_review_community_report(test_report_id,'resolved','decision complete');
  if (select count(*) from public.aluna_community_moderation_events e where e.report_id = test_report_id) <> 3 then raise exception 'Moderation audit sequence is incorrect'; end if;
  if public.can_view_post('54000000-0000-4000-8000-000000000100') then raise exception 'Hidden post remains visible'; end if;
end;
$$;
reset role;

update auth.users set banned_until=now()+interval '1 hour' where id='54000000-0000-4000-8000-000000000001';
update auth.users set banned_until=null where id='54000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims', '{"sub":"54000000-0000-4000-8000-000000000001","role":"authenticated","session_id":"54000000-0000-4000-8000-000000000011"}', true);
set local role authenticated;
do $$
begin
  if public.aluna_is_active_account() then raise exception 'Pre-suspension token revived after reactivation'; end if;
end;
$$;
reset role;

insert into public.places(id,name,country_code)
values ('54000000-0000-4000-8000-000000000200','PR54 Test City','NL');
insert into public.mesh_communities(id,city_id,name,location_text)
values ('54000000-0000-4000-8000-000000000201','54000000-0000-4000-8000-000000000200','PR54 Mesh','PR54 Test City');
insert into public.mesh_community_members(community_id,actor_id,member_role)
select '54000000-0000-4000-8000-000000000201',id,'steward' from public.actors
where profile_id='54000000-0000-4000-8000-000000000002';

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
do $$
begin
  if public.aluna_delete_account('54000000-0000-4000-8000-000000000002','54000000-0000-4000-8000-000000000022') <> 'protected' then
    raise exception 'Deletion did not protect a sole Mesh steward';
  end if;
end;
$$;
reset role;

insert into public.mesh_community_members(community_id,actor_id,member_role)
select '54000000-0000-4000-8000-000000000201',id,'steward' from public.actors
where profile_id='54000000-0000-4000-8000-000000000003';
insert into public.missions(id,city_id,community_id,created_by_actor_id,title,overview,location_text,goal)
select '54000000-0000-4000-8000-000000000202','54000000-0000-4000-8000-000000000200',
  '54000000-0000-4000-8000-000000000201',id,'PR54 Mission','Synthetic mission overview','PR54 Test City','Preserve project history'
from public.actors where profile_id='54000000-0000-4000-8000-000000000002';
insert into public.fundraising_campaigns(id,mission_id,actor_id,title,story,goal_amount,currency_code)
select '54000000-0000-4000-8000-000000000203','54000000-0000-4000-8000-000000000202',
  id,'PR54 Campaign','Synthetic campaign story',100,'EUR'
from public.actors where profile_id='54000000-0000-4000-8000-000000000002';

-- Synthetic financial records only. No Stripe event, checkout, or network call.
insert into public.donation_checkouts (id,request_key,campaign_id,donor_user_id,amount_minor,
  currency_code,frequency,donation_kind,donor_kind,status,donor_email)
values ('54000000-0000-4000-8000-000000000206','54000000-0000-4000-8000-000000000207',
  '54000000-0000-4000-8000-000000000203','54000000-0000-4000-8000-000000000005',
  1250,'EUR','once','standard','individual','partially_refunded','pr54-unencumbered@example.invalid');
insert into public.fundraiser_donations (id,campaign_id,checkout_id,donor_reference,amount,currency_code,
  provider_reference,confirmed_at,refunded_amount)
values ('54000000-0000-4000-8000-000000000208','54000000-0000-4000-8000-000000000203',
  '54000000-0000-4000-8000-000000000206','pr54-synthetic-donor',12.50,'EUR','pr54-synthetic-payment',now(),2.50);
insert into public.donation_refunds (provider_refund_id,donation_id,amount,status)
values ('pr54-synthetic-refund','54000000-0000-4000-8000-000000000208',2.50,'succeeded');


set local role service_role;
do $$
begin
  if public.aluna_delete_account('54000000-0000-4000-8000-000000000002','54000000-0000-4000-8000-000000000022') <> 'protected' then
    raise exception 'Deletion did not protect the active mission owner';
  end if;
end;
$$;
reset role;

update public.missions set removed_at=now() where id='54000000-0000-4000-8000-000000000202';
set local role service_role;
do $$
begin
  if public.aluna_delete_account('54000000-0000-4000-8000-000000000002','54000000-0000-4000-8000-000000000022') <> 'protected' then
    raise exception 'Deletion did not protect the active campaign owner';
  end if;
end;
$$;
reset role;
update public.fundraising_campaigns set archived_at=now() where id='54000000-0000-4000-8000-000000000203';

insert into public.posts (id, actor_id, body, visibility)
select '54000000-0000-4000-8000-000000000204', id, 'Social copy of evidence', 'public'
from public.actors where profile_id='54000000-0000-4000-8000-000000000002';
insert into public.proofs (id, actor_id, mission_id, post_id, post_snapshot, evidence_type,
  evidence_description, result_text, occurred_on, verification_level)
select '54000000-0000-4000-8000-000000000205', id, '54000000-0000-4000-8000-000000000202',
  '54000000-0000-4000-8000-000000000204', 'Synthetic evidence snapshot', 'partner_confirmation',
  'Synthetic evidence description', 'Synthetic verified result', current_date, 2
from public.actors where profile_id='54000000-0000-4000-8000-000000000002';
insert into public.proof_verification_events (proof_id, previous_level, new_level, verifier_actor_id,
  verifier_profile_id, method, reason)
select '54000000-0000-4000-8000-000000000205', 1, 2, id, profile_id, 'peer_attestation',
  'Synthetic verification record'
from public.actors where profile_id='54000000-0000-4000-8000-000000000003';


set local role service_role;
do $$
begin
  if public.aluna_delete_account('54000000-0000-4000-8000-000000000004','54000000-0000-4000-8000-000000000044') <> 'protected'
    or public.aluna_delete_account('54000000-0000-4000-8000-000000000002','54000000-0000-4000-8000-000000000033') <> 'reauthentication'
    or public.aluna_delete_account('54000000-0000-4000-8000-000000000002','54000000-0000-4000-8000-000000000022') <> 'deleted'
    or public.aluna_delete_account('54000000-0000-4000-8000-000000000002','54000000-0000-4000-8000-000000000022') <> 'deleted' then
    raise exception 'Account deletion did not protect roles, require fresh reauthentication or support retries';
  end if;
  if public.aluna_delete_account('54000000-0000-4000-8000-000000000005','54000000-0000-4000-8000-000000000055') <> 'deleted' then
    raise exception 'An unencumbered account was not scrubbed';
  end if;
end;
$$;
reset role;

insert into public.aluna_account_deletion_media (account_id, bucket, object_path)
values ('54000000-0000-4000-8000-000000000005', 'avatars', 'pr54/simulated-pending-cleanup.png');
set local role service_role;
do $$
begin
  if public.aluna_finalize_account_deletion('54000000-0000-4000-8000-000000000005') <> 'media_pending' then
    raise exception 'Finalization proceeded before pending media cleanup';
  end if;
  delete from public.aluna_account_deletion_media where account_id='54000000-0000-4000-8000-000000000005';
  if public.aluna_finalize_account_deletion('54000000-0000-4000-8000-000000000005') <> 'removed' then
    raise exception 'Retry after media cleanup did not hard-delete the account';
  end if;
end;
$$;
reset role;
do $$
begin
  if exists (select 1 from auth.sessions where user_id='54000000-0000-4000-8000-000000000002')
    or not exists (select 1 from auth.users where id='54000000-0000-4000-8000-000000000002' and deleted_at is not null and email is null)
    or exists (select 1 from public.posts where id='54000000-0000-4000-8000-000000000100')
    or not exists (select 1 from public.organizations where id='54000000-0000-4000-8000-000000000040')
    or not exists (
      select 1 from public.mesh_community_members membership
      join public.actors actor on actor.id=membership.actor_id
      where membership.community_id='54000000-0000-4000-8000-000000000201'
        and actor.profile_id='54000000-0000-4000-8000-000000000003' and membership.member_role='steward'
    )
    or not exists (
      select 1 from public.missions mission join public.fundraising_campaigns campaign on campaign.mission_id=mission.id
      where mission.id='54000000-0000-4000-8000-000000000202' and campaign.id='54000000-0000-4000-8000-000000000203'
        and mission.removed_at is not null and campaign.archived_at is not null
    )
    or exists (select 1 from auth.users where id='54000000-0000-4000-8000-000000000005')
    or not exists (
      select 1 from public.donation_checkouts checkout
      join public.fundraiser_donations donation on donation.checkout_id=checkout.id
      join public.donation_refunds refund on refund.donation_id=donation.id
      where checkout.id='54000000-0000-4000-8000-000000000206' and checkout.donor_user_id is null
        and checkout.amount_minor=1250 and checkout.status='partially_refunded'
        and donation.amount=12.50 and donation.refunded_amount=2.50 and donation.currency_code='EUR'
        and donation.provider_reference='pr54-synthetic-payment' and refund.provider_refund_id='pr54-synthetic-refund'
        and refund.amount=2.50 and refund.status='succeeded'
    )
    or not exists (
      select 1 from public.proofs proof
      join public.posts post on post.id=proof.post_id
      join public.proof_verification_events event on event.proof_id=proof.id
      where proof.id='54000000-0000-4000-8000-000000000205' and proof.verification_level=2
        and proof.post_snapshot='Synthetic evidence snapshot' and post.body='[Deleted post]'
        and event.verifier_profile_id='54000000-0000-4000-8000-000000000003'
        and event.previous_level=1 and event.new_level=2 and event.method='peer_attestation'
    )
    or (select count(*) from public.aluna_community_moderation_events e join public.aluna_community_reports r on r.id=e.report_id
      where r.target_id='54000000-0000-4000-8000-000000000100') <> 3 then
    raise exception 'Deletion retained a session or content, or removed a protected record';
  end if;
end;
$$;
rollback;
\echo 'PASS: Phase 3 legal versions, RLS, reports, blocking, moderation, revocation and deletion'
