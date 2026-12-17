-- Synthetic fixtures on the disposable local PR54 database only.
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
  other uuid := gen_random_uuid();
  account_case uuid := gen_random_uuid();
  portability_case uuid := gen_random_uuid();
  external_case uuid := gen_random_uuid();
  code text := repeat('a',64);
  revoked_code text := repeat('b',64);
  account_selection jsonb := '[{"source":1,"page":1,"position":0,"basis":"","fields":["created_at"]}]';
  portability_selection jsonb := '[{"source":1,"page":1,"position":0,"basis":"contract","fields":["email"]}]';
  external_selection jsonb := '[{"source":27,"page":1,"position":0,"basis":"","fields":["details"]}]';
  preview record;
  payload jsonb;
begin
  perform pg_temp.check_result(not has_function_privilege('authenticated',
    'public.aluna_offer_reviewed_records(uuid,uuid,jsonb,text,text,text,text,text)','execute'),'Member grant issue enabled');
  perform pg_temp.check_result(not has_function_privilege('anon',
    'public.aluna_consume_reviewed_records(uuid,text,uuid,text)','execute'),'Anonymous reviewed download enabled');
  perform pg_temp.check_result(not has_column_privilege('authenticated',
    'public.aluna_privacy_record_grants','selection','select'),'Member saw grant contents');
  insert into auth.users(id,email,created_at,email_confirmed_at) values
    (admin,'records-admin@example.test',now(),now()),(owner,'records-owner@example.test',now(),now()),
    (other,'records-other@example.test',now(),now());
  insert into public.aluna_super_admins(profile_id) values(admin);
  insert into public.aluna_privacy_requests(id,user_id,requester_email,request_type,verification_status,details) values
    (account_case,owner,'records-owner@example.test','access','authenticated','Synthetic account case'),
    (portability_case,owner,'records-owner@example.test','portability','authenticated','Synthetic portability case'),
    (external_case,null,'records-external@example.test','access','manual_verified','External safe projection');
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(external_case,admin,'manual_verified','Synthetic signed identity evidence was verified.');

  begin
    perform public.aluna_preview_reviewed_records(account_case,other,account_selection);
    raise exception 'Ordinary role impersonation succeeded';
  exception when insufficient_privilege then null;
  end;

  select * into preview from public.aluna_preview_reviewed_records(account_case,admin,account_selection);
  perform pg_temp.check_result(preview.fingerprint is not null and preview.payload->>'scope'='reviewed_selection',
    'Account projection missing');
  perform pg_temp.check_result(preview.payload#>'{records,0,fields}' ? 'created_at' and
    not (preview.payload#>'{records,0,fields}' ? 'email'),'Renderer returned excluded personal field');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_offer_reviewed_records(external_case,admin,
    external_selection,preview.fingerprint,code,'One synthetic account record','No third-party fields are in the preview','Article 15 individual entitlement')),
    'One case could offer another case fingerprint');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_reviewed_records(account_case,admin,
    account_selection,preview.fingerprint,code,'One synthetic account record','No third-party fields are in the preview','Article 15 individual entitlement')),
    'Account grant failed');
  perform pg_temp.check_result((select not(selection::text like '%example.test%' or selection::text like '%20%T%')
    from public.aluna_privacy_record_grants where request_id=account_case),'Grant stored source data');
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(account_case,code,other,null) is null,
    'Wrong account consumed review');
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(account_case,code,null,'records-owner@example.test') is null,
    'Mailbox bypassed account grant');
  update auth.users set last_sign_in_at=now() where id=owner;
  payload := public.aluna_consume_reviewed_records(account_case,code,owner,null);
  perform pg_temp.check_result(payload=preview.payload,'Authorized redirect did not return exact reviewed payload');
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(account_case,code,owner,null) is null,'Account replay succeeded');
  perform pg_temp.check_result((select count(*)=2 from public.aluna_privacy_request_events e where e.request_id=account_case
    and e.summary in ('One-time reviewed record authorization consumed','Reviewed records released by server to the authorized session')),
    'Consumption and release events missing');

  perform pg_temp.check_result(not exists(select 1 from public.aluna_preview_reviewed_records(portability_case,admin,account_selection)),
    'Article 20 ineligible field or absent legal basis accepted');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_preview_reviewed_records(account_case,admin,
    '[{"source":35,"page":1,"position":0,"basis":"","fields":["last_sign_in_at"]}]')),
    'Fresh password verification would invalidate an included last sign-in timestamp');
  select * into preview from public.aluna_preview_reviewed_records(portability_case,admin,portability_selection);
  perform pg_temp.check_result(preview.payload#>>'{records,0,fields,email}'='records-owner@example.test',
    'Qualifying portability selection failed');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_preview_reviewed_records(portability_case,admin,
    '[{"source":1,"page":1,"position":0,"basis":"contract","fields":["email"],"extra":"personal data"}]')),
    'Grant manifest accepted unapproved metadata');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_reviewed_records(portability_case,admin,
    portability_selection,preview.fingerprint,code,'One synthetic account record','No third-party fields are in the preview','Automated consent or contract processing')),
    'Portability grant failed');
  update auth.users set phone='+15550001234' where id=owner;
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(portability_case,code,owner,null) is null,
    'Stale profile source consumed after change in omitted field');
  perform pg_temp.check_result(public.aluna_revoke_reviewed_records(portability_case,admin,code),'Stale grant could not be revoked');

  select * into preview from public.aluna_preview_reviewed_records(external_case,admin,external_selection);
  perform pg_temp.check_result(preview.payload#>>'{records,0,fields,details}'='External safe projection',
    'Exact dossier external projection unavailable');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_reviewed_records(external_case,admin,
    external_selection,preview.fingerprint,revoked_code,'One synthetic external record','Proportionate redaction confirmed','Article 15 individual entitlement')),
    'External grant failed');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_reviewed_records(external_case,admin,
    external_selection,preview.fingerprint,code,'One synthetic external record','Proportionate redaction confirmed','Article 15 individual entitlement')),
    'External reissuance failed');
  perform pg_temp.check_result(not public.aluna_revoke_reviewed_records(external_case,admin,revoked_code),
    'Older request could revoke a reissued grant');
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(external_case,revoked_code,null,'records-external@example.test') is null,
    'Superseded code remained usable');
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(external_case,code,null,'other@example.test') is null,
    'Wrong external mailbox authorized');
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(external_case,code,null,'records-external@example.test')=preview.payload,
    'Correct external mailbox failed');
  perform pg_temp.check_result(exists(select 1 from public.aluna_offer_reviewed_records(external_case,admin,
    external_selection,preview.fingerprint,code,'One synthetic external record','Proportionate redaction confirmed','Article 15 individual entitlement')),
    'External grant could not be recreated');
  update public.aluna_privacy_record_grants set expires_at=now()-interval '1 second' where request_id=external_case;
  perform pg_temp.check_result(public.aluna_consume_reviewed_records(external_case,code,null,'records-external@example.test') is null,
    'Expired reviewed selection was released');
  perform pg_temp.check_result(public.aluna_clear_expired_reviewed_record_grants(admin,5,true)=1 and
    exists(select 1 from public.aluna_privacy_record_grants where request_id=external_case),'Dry run modified an expired grant');
  perform pg_temp.check_result(public.aluna_clear_expired_reviewed_record_grants(admin,5,false)=1,'Expired grant not cleaned');
  perform pg_temp.check_result(not exists(select 1 from public.aluna_privacy_record_grants where request_id=external_case),
    'Expired grant persisted after cleanup');
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary) values
    (external_case,admin,'response_failed','Reviewed record notification failed'),
    (external_case,admin,'response_failed','Reviewed record notification failed');
  perform pg_temp.check_result((select count(*)=1 from public.notifications n
    join public.actors a on a.id=n.recipient_actor_id where n.kind='privacy_delivery_review'
      and n.target_id=external_case and a.profile_id=admin and not n.is_read),
    'Secure delivery failure did not create exactly one notice for an eligible administrator');
  update public.notifications set created_at=now()-interval '91 days'
    where kind='privacy_delivery_review' and target_id=external_case;
  perform public.aluna_clear_expired_reviewed_record_grants(admin,5,true);
  perform pg_temp.check_result(exists(select 1 from public.notifications where target_id=external_case and kind='privacy_delivery_review'),
    'Dry run modified an aged notice');
  perform public.aluna_clear_expired_reviewed_record_grants(admin,5,false);
  perform pg_temp.check_result(not exists(select 1 from public.notifications where target_id=external_case and kind='privacy_delivery_review'),
    'Aged delivery notice was not pruned');
end $$;
rollback;
