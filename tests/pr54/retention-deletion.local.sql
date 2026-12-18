create trigger aluna_scrub_deleted_privacy_responses before update of deleted_at on auth.users
  for each row execute function public.aluna_scrub_deleted_privacy_responses();
create trigger aluna_scrub_deleted_privacy_requests after update of deleted_at on auth.users
  for each row execute function public.aluna_scrub_deleted_privacy_requests();
create trigger aluna_scrub_deleted_moderation_dossier before update of reporter_id on public.aluna_community_reports
  for each row execute function public.aluna_scrub_deleted_moderation_dossier();

insert into public.aluna_privacy_requests(id,user_id,requester_email,details,internal_notes,public_response,request_type,verification_status)
 values('77777777-7777-4777-8777-777777777777','22222222-2222-4222-8222-222222222222','member@example.test',
 'Held request facts','Held notes','Held response','access','manual_verified'),
 ('88888888-8888-4888-8888-888888888888','22222222-2222-4222-8222-222222222222','member@example.test',
 'Ordinary request facts','Ordinary notes','Ordinary response','access','manual_verified');
insert into public.aluna_privacy_responses(id,request_id,delivery_status)
 values('99999999-9999-4999-8999-999999999999','77777777-7777-4777-8777-777777777777','delivered'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','88888888-8888-4888-8888-888888888888','delivered');
insert into public.aluna_privacy_verification_tokens(request_id)
 values('77777777-7777-4777-8777-777777777777');
insert into public.aluna_community_reports(id,status,reporter_id,explanation,internal_notes,latest_response)
 values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','resolved','22222222-2222-4222-8222-222222222222',
 'Held report facts','Held review notes','Held answer'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','resolved','22222222-2222-4222-8222-222222222222',
 'Ordinary report facts','Ordinary review notes','Ordinary answer');

select public.aluna_manage_retention_hold('create','11111111-1111-4111-8111-111111111111',
  'B14','77777777-7777-4777-8777-777777777777',
  'Specific claim requires the held request facts.',
  'Release after the specific claim is resolved.',now()+interval '30 days');
select public.aluna_manage_retention_hold('create','11111111-1111-4111-8111-111111111111',
  'B15','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  'Specific claim requires the held report facts.',
  'Release after the specific claim is resolved.',now()+interval '30 days');
select public.aluna_record_privacy_disclosure('77777777-7777-4777-8777-777777777777',
  '11111111-1111-4111-8111-111111111111','Held request data categories',
  'Third parties separated','Article 15 individual review','reviewed','none');
select public.aluna_record_privacy_disclosure('88888888-8888-4888-8888-888888888888',
  '11111111-1111-4111-8111-111111111111','Ordinary request data categories',
  'Third parties separated','Article 15 individual review','reviewed','none');

update auth.users set deleted_at=now() where id='22222222-2222-4222-8222-222222222222';
update public.aluna_community_reports set reporter_id=null,explanation=null
  where reporter_id='22222222-2222-4222-8222-222222222222';
do $$ begin
  if (select details from public.aluna_privacy_requests where id='77777777-7777-4777-8777-777777777777')<>'Held request facts'
    or (select count(*) from public.aluna_privacy_responses where request_id='77777777-7777-4777-8777-777777777777')<>1
  then raise exception 'Held privacy evidence lost'; end if;
  if (select details from public.aluna_privacy_requests where id='88888888-8888-4888-8888-888888888888')<>''
    or (select count(*) from public.aluna_privacy_responses where request_id='88888888-8888-4888-8888-888888888888')<>0
  then raise exception 'Unheld privacy evidence not scrubbed'; end if;
  if (select count(*) from public.aluna_privacy_verification_tokens)<>0 then
    raise exception 'Held verification token survived'; end if;
  if (select count(*) from public.aluna_privacy_disclosure_decisions where request_id='77777777-7777-4777-8777-777777777777')<>1
    or (select count(*) from public.aluna_privacy_disclosure_decisions where request_id='88888888-8888-4888-8888-888888888888')<>0
  then raise exception 'Disclosure decision scrub mismatch'; end if;
  if (select explanation from public.aluna_community_reports where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')<>'Held report facts'
    or (select internal_notes from public.aluna_community_reports where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')<>'Held review notes'
  then raise exception 'Held moderation evidence lost'; end if;
  if (select internal_notes from public.aluna_community_reports where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc')<>''
  then raise exception 'Unheld moderation evidence not scrubbed'; end if;
end $$;
do $$
declare v_privacy uuid; v_moderation uuid;
begin
  select id into v_privacy from public.aluna_retention_holds where record_id='77777777-7777-4777-8777-777777777777';
  select id into v_moderation from public.aluna_retention_holds where record_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  if not (select scrub_deferred from public.aluna_retention_holds where id=v_privacy)
    or not (select scrub_deferred from public.aluna_retention_holds where id=v_moderation) then
    raise exception 'Deferred scrub marker missing'; end if;
  perform public.aluna_manage_retention_hold('release','11111111-1111-4111-8111-111111111111',
    'B14','77777777-7777-4777-8777-777777777777',
    'Claim resolved; release the held privacy evidence.',null,null,v_privacy);
  perform public.aluna_manage_retention_hold('release','11111111-1111-4111-8111-111111111111',
    'B15','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'Claim resolved; release the held moderation evidence.',null,null,v_moderation);
  if (select details from public.aluna_privacy_requests where id='77777777-7777-4777-8777-777777777777')<>''
    or (select count(*) from public.aluna_privacy_responses where request_id='77777777-7777-4777-8777-777777777777')<>0
    or (select count(*) from public.aluna_privacy_disclosure_decisions where request_id='77777777-7777-4777-8777-777777777777')<>0
    or (select internal_notes from public.aluna_community_reports where id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')<>''
  then raise exception 'Released evidence was not scrubbed'; end if;
end $$;
select 'PASS account closure preserves only held case evidence and removes verification tokens' as result;
