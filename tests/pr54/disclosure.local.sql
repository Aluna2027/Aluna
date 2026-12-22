do $$
declare v_request uuid := '55555555-5555-4555-8555-555555555555'; v_id uuid;
begin
  if has_table_privilege('authenticated','public.aluna_privacy_disclosure_decisions','SELECT')
    or has_function_privilege('authenticated','public.aluna_record_privacy_disclosure(uuid,uuid,text,text,text,text,text,uuid)','EXECUTE')
  then raise exception 'Ordinary user disclosure access'; end if;
  begin
    perform public.aluna_record_privacy_disclosure(v_request,'22222222-2222-4222-8222-222222222222',
      'Profile and authored posts','Redact third-party names','Article 15 personal data',
      'reviewed','none');
    raise exception 'Non-admin disclosure accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.aluna_record_privacy_disclosure(v_request,'11111111-1111-4111-8111-111111111111',
      'Profile and authored posts','Redact third-party names','Article 15 personal data',
      'offered','private_message','33333333-3333-4333-8333-333333333333');
    raise exception 'Wrong response accepted';
  exception when insufficient_privilege then null; end;
  v_id:=public.aluna_record_privacy_disclosure(v_request,'11111111-1111-4111-8111-111111111111',
    'Profile and authored posts','Redact third-party names','Article 15 personal data',
    'offered','private_message','66666666-6666-4666-8666-666666666666');
  if v_id is null or (select count(*) from public.aluna_privacy_request_events where request_id=v_request)<>1 then
    raise exception 'Disclosure metadata or audit missing'; end if;
  if (select count(*) from public.aluna_privacy_disclosure_decisions where request_id=v_request)<>1 then
    raise exception 'Disclosure count mismatch'; end if;
end $$;
select 'PASS disclosure authorization, record binding, metadata and audit' as result;
