select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);
do $$ begin
  if (select count(*) from public.aluna_legal_documents where slug='terms-of-service' and version='1.0' and is_current and required_from <= now()) <> 1 then
    raise exception 'Terms v1.0 is not current and required';
  end if;
  if (select count(*) from public.aluna_legal_documents where slug='terms-of-service' and version like 'PR54-TEST-%') <> 1 then
    raise exception 'Historical Terms version was removed';
  end if;
  if (select count(*) from public.aluna_legal_documents where slug='community-guidelines' and version like 'PR54-TEST-%' and is_current) <> 1 then
    raise exception 'Community Guidelines changed';
  end if;
  if not public.aluna_has_pending_legal_acceptance() then
    raise exception 'Missing current legal action did not gate user';
  end if;
end $$;
insert into public.aluna_legal_acknowledgements(user_id,slug,version)
values ('11111111-1111-4111-8111-111111111111','privacy-policy','1.0');
insert into public.aluna_legal_acceptances(user_id,slug,version) values
('11111111-1111-4111-8111-111111111111','terms-of-service','1.0'),
('11111111-1111-4111-8111-111111111111','community-guidelines','PR54-TEST-GUIDELINES-001');
do $$ begin
  if public.aluna_has_pending_legal_acceptance() then
    raise exception 'Exact current Terms acceptance did not satisfy gate';
  end if;
end $$;
update public.aluna_legal_documents set is_current=false where slug='terms-of-service' and is_current;
insert into public.aluna_legal_documents(slug,version,body,published_at,is_current,required_from)
values ('terms-of-service','1.1','Future local Terms',now(),true,now());
do $$ begin
  if not public.aluna_has_pending_legal_acceptance() then
    raise exception 'Future Terms version did not require renewed acceptance';
  end if;
end $$;
