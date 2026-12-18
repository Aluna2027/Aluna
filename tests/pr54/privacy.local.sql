begin;
insert into auth.users(id,email) values
  ('11111111-1111-4111-8111-111111111111','one@example.test'),
  ('22222222-2222-4222-8222-222222222222','two@example.test');
insert into public.aluna_legal_documents(slug,version,body,is_current)
  values('privacy-policy','local-v1','Local test version',true);
insert into public.aluna_privacy_requests(id,user_id,requester_email,request_type,internal_notes,verification_status)
  values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','one@example.test','access','hidden note','authenticated');

set role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ begin
  if (select count(*) from public.aluna_my_privacy_requests) <> 0 then
    raise exception 'Cross-user request exposure'; end if;
  if has_column_privilege('authenticated','public.aluna_privacy_requests','internal_notes','SELECT') then
    raise exception 'Internal notes exposed'; end if;
  if has_function_privilege('authenticated','public.aluna_consume_privacy_verification(text)','EXECUTE') then
    raise exception 'Verification RPC exposed'; end if;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
  if (select count(*) from public.aluna_my_privacy_requests) <> 1 then
    raise exception 'Own request hidden'; end if;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
select set_config('app.pending_legal','true',true);
select set_config('request.method','GET',true);
select set_config('request.path','/aluna_my_privacy_requests',true);
select public.aluna_require_active_data_api_session();
select set_config('request.path','/posts',true);
do $$ begin
  begin
    perform public.aluna_require_active_data_api_session();
    raise exception 'Ordinary data escaped legal gate';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('app.pending_legal','false',true);
select public.aluna_acknowledge_privacy('local-v1');
reset role;

do $$ begin
  if (select count(*) from public.aluna_legal_acknowledgements where user_id = '11111111-1111-4111-8111-111111111111') <> 1 then
    raise exception 'Version acknowledgement absent'; end if;
end $$;
insert into public.aluna_privacy_requests(id,requester_email,request_type)
  values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','one@example.test','deletion'),
        ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','absent@example.test','support');
insert into public.aluna_privacy_verification_tokens(token_hash,request_id,expires_at)
  values(repeat('a',64),'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',now()+interval '10 minutes'),
        (repeat('b',64),'cccccccc-cccc-4ccc-8ccc-cccccccccccc',now()+interval '10 minutes');
do $$ begin
  if public.aluna_consume_privacy_verification(repeat('a',64)) is distinct from 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid then
    raise exception 'Registered email proof failed'; end if;
  if public.aluna_consume_privacy_verification(repeat('a',64)) is not null then
    raise exception 'Verification token replay'; end if;
  perform public.aluna_consume_privacy_verification(repeat('b',64));
  if (select verification_status from public.aluna_privacy_requests where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc') <> 'manual_pending' then
    raise exception 'Unregistered email improperly verified'; end if;
end $$;
update public.aluna_privacy_requests set status = 'prepared', download_token_hash = repeat('c',64),
  download_expires_at = now()+interval '15 minutes' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$ begin
  if not public.aluna_consume_privacy_download('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',repeat('c',64),'11111111-1111-4111-8111-111111111111') then
    raise exception 'Own download denied'; end if;
  if public.aluna_consume_privacy_download('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',repeat('c',64),'11111111-1111-4111-8111-111111111111') then
    raise exception 'Download token replay'; end if;
end $$;
update auth.users set deleted_at = now() where id = '11111111-1111-4111-8111-111111111111';
do $$ begin
  if exists(select 1 from public.aluna_privacy_requests where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and
    (user_id is not null or requester_email <> '' or internal_notes <> '' or download_token_hash is not null)) then
    raise exception 'Deleted account privacy data retained'; end if;
  if exists(select 1 from public.aluna_legal_acknowledgements where user_id = '11111111-1111-4111-8111-111111111111') then
    raise exception 'Deleted account acknowledgement retained'; end if;
end $$;
rollback;
\echo 'PASS: privacy RLS, version history, email verification, single-use downloads and deletion scrub'
