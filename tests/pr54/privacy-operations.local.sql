-- Synthetic fixtures. Use an isolated local database with the three candidate migrations.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check_result(p_ok boolean,p_message text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception '%',p_message; end if;
end $$;

do $$
declare
  admin uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  other_member uuid := gen_random_uuid();
  closed_account uuid := gen_random_uuid();
  owner_actor uuid;
  other_actor uuid;
  hold_admin_actor uuid;
  access_case uuid := gen_random_uuid();
  portable_case uuid := gen_random_uuid();
  external_case uuid := gen_random_uuid();
  wrong_case uuid := gen_random_uuid();
  email_only_case uuid := gen_random_uuid();
  upload_post uuid := gen_random_uuid();
  protected_post uuid := gen_random_uuid();
  hold_id uuid;
  upload_path text;
  protected_path text;
  absent_path text;
  failed_path text;
  review jsonb;
  preview record;
  claim record;
  released record;
  code text := repeat('a',64);
begin
  perform pg_temp.check_result(not has_function_privilege('authenticated',
    'public.aluna_read_personal_data_review(uuid,uuid,integer,integer)','execute'),'Member review RPC grant');
  perform pg_temp.check_result(not has_function_privilege('anon',
    'public.aluna_authorize_original_download(uuid,text,uuid,text,boolean)','execute'),'Anonymous original RPC grant');
  perform pg_temp.check_result(not has_function_privilege('authenticated',
    'public.aluna_claim_account_media_cleanup(uuid,integer,boolean)','execute'),'Member media claim grant');
  perform pg_temp.check_result(not has_table_privilege('authenticated',
    'public.aluna_media_cleanup_queue','select'),'Member queue access');
  perform pg_temp.check_result(not has_column_privilege('authenticated','public.proofs','result_text','select'),
    'Private proof detail grant changed');

  insert into auth.users(id,email,created_at,email_confirmed_at,deleted_at) values
    (admin,'ops-admin@example.test',now(),now(),null),
    (owner,'ops-owner@example.test',now(),now(),null),
    (other_member,'ops-other@example.test',now(),now(),null),
    (closed_account,'ops-closed@example.test',now(),now(),now());
  insert into public.aluna_super_admins(profile_id) values(admin);
  select id into strict owner_actor from public.actors where profile_id=owner;
  select id into strict other_actor from public.actors where profile_id=other_member;
  select id into strict hold_admin_actor from public.actors where profile_id=admin;
  insert into public.aluna_privacy_requests(id,user_id,requester_email,request_type,verification_status) values
    (access_case,owner,'ops-owner@example.test','access','authenticated'),
    (portable_case,owner,'ops-owner@example.test','portability','authenticated'),
    (external_case,null,'ops-external@example.test','access','manual_verified'),
    (wrong_case,other_member,'ops-other@example.test','access','authenticated'),
    (email_only_case,owner,'ops-owner@example.test','access','email_verified');
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(external_case,admin,'manual_verified','Synthetic signed identity evidence was verified.');
  insert into public.aluna_privacy_request_events(request_id,event_type) values(email_only_case,'email_verified');

  insert into public.posts(actor_id,body) select owner_actor,'Owned synthetic post ' || g from generate_series(1,1051) g;
  insert into public.posts(actor_id,body) values(other_actor,'Unrelated synthetic post');
  upload_path := owner::text||'/'||upload_post::text||'/fixture.pdf';
  insert into public.posts(id,actor_id,body,media_path,media_type) values(upload_post,owner_actor,'Synthetic original',upload_path,'document');
  insert into storage.objects(bucket_id,name,owner_id,version,metadata)
    values('post-media',upload_path,owner::text,gen_random_uuid()::text,
      jsonb_build_object('eTag','"'||repeat('9',32)||'"','size',42));

  review := public.aluna_read_personal_data_review(admin,access_case);
  perform pg_temp.check_result(review->>'identity'='account','Authentic requester association missing');
  perform pg_temp.check_result((select count(distinct value->>'category')=11 from jsonb_array_elements(review->'sources')),
    'Missing category');
  perform pg_temp.check_result((select (value->>'count')::int=1052 and value->'records'='null'
    from jsonb_array_elements(review->'sources') where value->>'id'='3'),'Wrong exact count or eager row retrieval');
  perform pg_temp.check_result((select (value->>'count')::int=0 from jsonb_array_elements(review->'sources') where value->>'id'='4'),
    'Successful empty source was not zero');
  review := public.aluna_read_personal_data_review(admin,access_case,3,43);
  perform pg_temp.check_result(jsonb_array_length(review#>'{sources,0,records}')=2,'Pagination beyond 1,000 incomplete');
  perform pg_temp.check_result(not review::text like '%Unrelated synthetic post%','Cross-user data appeared');
  review := public.aluna_read_personal_data_review(admin,portable_case);
  perform pg_temp.check_result(review->>'kind'='portability','Wrong disclosure right');
  review := public.aluna_read_personal_data_review(admin,email_only_case);
  perform pg_temp.check_result(review->>'identity'='association_required','Mailbox-only association accepted');
  update public.aluna_privacy_requests set verification_status='authenticated' where id=email_only_case;
  perform pg_temp.check_result(public.aluna_read_personal_data_review(admin,email_only_case)->>'identity'='association_required',
    'Mailbox-origin relabel bypassed association');

  review := public.aluna_read_personal_data_review(admin,external_case);
  perform pg_temp.check_result(review->>'identity'='dossier_only','Manual verification lacks exact dossier access');
  perform pg_temp.check_result((review#>'{sources,0,count}')='null','Unassociated source reported as a successful zero');
  perform pg_temp.check_result(public.aluna_bind_historical_privacy_identity(admin,external_case,access_case,
    'Verified synthetic legal reference establishes the same subject.'),'Historical association failed');
  begin
    delete from public.aluna_privacy_requests where id=access_case;
    raise exception 'A dossier protected by a historical association was deleted';
  exception when foreign_key_violation then null;
  end;
  review := public.aluna_read_personal_data_review(admin,external_case,3,43);
  perform pg_temp.check_result(review->>'identity'='historical_association'
    and (review#>>'{sources,0,count}')::int=1052,'Historic association did not remain request-bound');

  begin
    perform public.aluna_read_personal_data_review(other_member,access_case);
    raise exception 'Ordinary role impersonation succeeded';
  exception when insufficient_privilege then null;
  end;

  select * into preview from public.aluna_preview_privacy_original(access_case,admin,'post',upload_post);
  perform pg_temp.check_result(preview.version is not null,'Owner file preview failed');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_preview_privacy_original(wrong_case,admin,'post',upload_post)),
    'Unrelated request reviewed owner file');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_privacy_original(access_case,admin,'post',upload_post,
    preview.version,code,'One original synthetic post','Reviewed third-party eligibility and exact original','Article 15 individual entitlement','')),
    'Binary authorization failed');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_authorize_original_download(access_case,code,other_member,null,false)),
    'Wrong authenticated requester received original');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_authorize_original_download(wrong_case,code,owner,null,false)),
    'Wrong case used original grant');
  select * into released from public.aluna_authorize_original_download(access_case,code,owner,null,true);
  perform pg_temp.check_result(released.path=upload_path and released.etag=repeat('9',32),'Authorized original failed');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_authorize_original_download(access_case,code,owner,null,true)),
    'Binary grant replay succeeded');

  select * into preview from public.aluna_preview_privacy_original(external_case,admin,'post',upload_post);
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_privacy_original(external_case,admin,'post',upload_post,
    preview.version,code,'One historically linked original','Reviewed third-party eligibility and exact original','Article 15 individual entitlement','')),
    'External approved original grant failed');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_authorize_original_download(external_case,code,null,'alternate@example.test',false)),
    'Wrong external mailbox accepted');
  perform pg_temp.check_result(exists(select 1 from public.aluna_authorize_original_download(external_case,code,null,'ops-external@example.test',true)),
    'Correct external mailbox failed');
  select * into preview from public.aluna_preview_privacy_original(portable_case,admin,'post',upload_post);
  perform pg_temp.check_result(not exists(select 1 from public.aluna_offer_privacy_original(portable_case,admin,'post',upload_post,
    preview.version,code,'One original synthetic post','Reviewed third-party eligibility and exact original','Article 20 manual assessment','')),
    'Article 20 original authorized without a consent/contract basis');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_privacy_original(portable_case,admin,'post',upload_post,
    preview.version,code,'One original synthetic post','Reviewed third-party eligibility and exact original','Article 20 manual assessment','contract')),
    'Qualifying Article 20 original was denied');
  update storage.objects set version=gen_random_uuid()::text where name=upload_path;
  perform pg_temp.check_result(not exists(select 1 from public.aluna_authorize_original_download(portable_case,code,owner,null,false)),
    'Replacement Storage version passed reviewed file check');
  perform pg_temp.check_result(public.aluna_revoke_privacy_original(portable_case,admin,code),'Original revoke failed');
  select * into preview from public.aluna_preview_privacy_original(access_case,admin,'post',upload_post);
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_privacy_original(access_case,admin,'post',upload_post,
    preview.version,code,'One original synthetic post','Reviewed third-party eligibility and exact original','Article 15 individual entitlement','')),
    'Controlled reissue failed');
  update public.aluna_privacy_original_grants set expires_at=now()-interval '1 second' where request_id=access_case;
  perform pg_temp.check_result(not exists(select 1 from public.aluna_authorize_original_download(access_case,code,owner,null,false)),
    'Expired original grant succeeded');
  perform pg_temp.check_result(public.aluna_clear_expired_original_grants(admin,5,true)=1
    and (select token_hash is not null from public.aluna_privacy_original_grants where request_id=access_case),
    'Credential dry run modified original grant');
  perform pg_temp.check_result(public.aluna_clear_expired_original_grants(admin,5,false)=1,
    'Expired original credential removal failed');

  update public.aluna_privacy_requests set requester_email='changed@example.test' where id=external_case;
  perform pg_temp.check_result(public.aluna_read_personal_data_review(admin,external_case)->>'identity'='dossier_only',
    'Identity change did not revoke historical match');

  protected_path := closed_account::text||'/'||protected_post::text||'/protected.pdf';
  absent_path := closed_account::text||'/'||gen_random_uuid()::text||'/absent.pdf';
  failed_path := closed_account::text||'/'||gen_random_uuid()::text||'/failed.pdf';
  insert into public.posts(id,actor_id,body,media_path,media_type) values(protected_post,other_actor,'Shared reference',protected_path,'document');
  insert into storage.objects(bucket_id,name,owner_id) values('post-media',failed_path,closed_account::text);
  insert into public.aluna_account_deletion_media(account_id,bucket,object_path)
    values(closed_account,'post-media',protected_path),(closed_account,'post-media',absent_path),(closed_account,'post-media',failed_path);
  for claim in select * from public.aluna_claim_account_media_cleanup(closed_account,5,false) loop
    perform pg_temp.check_result(claim.object_path<>protected_path,'Worker claimed protected shared media');
    perform pg_temp.check_result(not exists (
      select 1 from public.aluna_claim_account_media_cleanup(closed_account,5,false) c where c.lease=claim.lease
    ),'Worker reclaimed leased row');
    if claim.object_path=absent_path then
      perform pg_temp.check_result(public.aluna_finish_account_media_cleanup(claim.lease,true)='removed','Absent object kept pending');
    elsif claim.object_path=failed_path then
      perform pg_temp.check_result(public.aluna_finish_account_media_cleanup(claim.lease,true)='storage_error','Storage failure not recorded');
    end if;
  end loop;
  perform pg_temp.check_result((select retry_count=1 and retry_at>now() from public.aluna_account_deletion_media
    where object_path=failed_path),'No retry backoff');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_claim_account_media_cleanup(closed_account,5,false)),
    'Retry ignored backoff');
  perform pg_temp.check_result((select failed_objects=1 and protected_objects=1 from public.aluna_media_cleanup_queue
    where account_id=closed_account),'Queue conflated failures and protection');

  hold_id:=public.aluna_manage_retention_hold('create',admin,'B14',access_case,
    'Synthetic documented evidence preservation reason','Release after case review',now()+interval '1 day');
  update public.aluna_retention_holds set next_review_at=now()-interval '1 minute',responsible_admin=other_member where id=hold_id;
  perform pg_temp.check_result(public.aluna_queue_retention_notices(5)=2,'Due hold or protected media escalation missing');
  perform pg_temp.check_result(public.aluna_queue_retention_notices(5)=0,'Repeat worker duplicated notices');
  perform pg_temp.check_result(exists(select 1 from public.notifications n where n.kind='retention_hold_due'
    and n.target_id=hold_id and n.recipient_actor_id=hold_admin_actor),'No eligible fallback administrator');
  perform pg_temp.check_result((select released_at is null from public.aluna_retention_holds where id=hold_id),'Notice released hold');
  perform pg_temp.check_result(public.aluna_dispose_retention_dossier(admin,'B14',access_case,
    'Synthetic individual disposition reason',true)='ineligible','Held dossier disposition passed');

  perform public.aluna_record_retention_batch('B04',1,1);
  perform pg_temp.check_result((select succeeded=1 and failed=1 from public.aluna_retention_processing_daily where policy_code='B04'),
    'Batch aggregate unavailable');
end $$;
rollback;
