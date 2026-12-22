do $$
declare v_hold uuid; v_record uuid := '33333333-3333-4333-8333-333333333333';
begin
  if (select count(*) from public.aluna_retention_policies)<>24 then raise exception 'Policy count mismatch'; end if;
  if (select count(*) from public.aluna_retention_case_review where retention_status='expired_review')<>2 then
    raise exception 'Expired case calculation mismatch'; end if;
  if has_table_privilege('authenticated','public.aluna_retention_holds','SELECT')
     or has_table_privilege('authenticated','public.aluna_retention_audit','SELECT')
     or has_table_privilege('authenticated','public.aluna_retention_case_review','SELECT')
     or has_function_privilege('authenticated','public.aluna_manage_retention_hold(text,uuid,text,uuid,text,text,timestamptz,uuid)','EXECUTE')
  then raise exception 'Ordinary user privilege leak'; end if;
  if has_table_privilege('service_role','public.aluna_retention_holds','INSERT')
     or has_table_privilege('service_role','public.aluna_retention_holds','UPDATE')
     or not has_function_privilege('service_role','public.aluna_manage_retention_hold(text,uuid,text,uuid,text,text,timestamptz,uuid)','EXECUTE')
  then raise exception 'Service role privilege mismatch'; end if;
  begin
    perform public.aluna_manage_retention_hold('create','22222222-2222-4222-8222-222222222222',
      'B14',v_record,'A specific unresolved legal claim needs this case.',
      'Release after the specific claim is resolved.',now()+interval '30 days');
    raise exception 'Non-admin was allowed';
  exception when insufficient_privilege then null; end;
  v_hold:=public.aluna_manage_retention_hold('create','11111111-1111-4111-8111-111111111111',
    'B14',v_record,'A specific unresolved legal claim needs this case.',
    'Release after the specific claim is resolved.',now()+interval '30 days');
  if v_hold is null then raise exception 'Hold was not created'; end if;
  if (select retention_status from public.aluna_retention_case_review where record_id=v_record)<>'active_hold' then
    raise exception 'Hold not reflected in review'; end if;
  begin
    delete from public.aluna_privacy_requests where id=v_record;
    raise exception 'Held case was deleted';
  exception when insufficient_privilege then null; end;
  perform public.aluna_manage_retention_hold('review','11111111-1111-4111-8111-111111111111',
    'B14',v_record,'The specific unresolved claim still requires this case.',
    null,now()+interval '60 days',v_hold);
  perform public.aluna_manage_retention_hold('release','11111111-1111-4111-8111-111111111111',
    'B14',v_record,'Claim resolved and the case no longer needs a hold.',null,null,v_hold);
  delete from public.aluna_privacy_requests where id=v_record;
  if found is false then raise exception 'Released case could not be deleted'; end if;
  if (select count(*) from public.aluna_retention_audit where hold_id=v_hold)<>3 then
    raise exception 'Hold audit incomplete'; end if;
end $$;
set role service_role;
select count(*) as service_visible_review_rows from public.aluna_retention_case_review;
reset role;
select 'PASS retention policy, authorization, hold lifecycle, audit and deletion guard' as result;
