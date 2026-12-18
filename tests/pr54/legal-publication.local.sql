select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', false);

do $$ begin
  if not (select public.aluna_has_pending_legal_acceptance()) then
    raise exception 'Unacknowledged current Privacy Policy did not trigger the legal gate';
  end if;
  if (select count(*) from public.aluna_legal_documents
    where slug in ('terms-of-service','community-guidelines') and version like 'PR54-TEST-%'
      and is_current and required_from is not null) <> 2 then
    raise exception 'Existing Staging Terms and Guidelines test versions were changed';
  end if;
  if (select count(*) from public.aluna_legal_documents
    where slug='privacy-policy' and version='1.0' and is_current) <> 1 then
    raise exception 'Privacy Policy v1.0 is not current';
  end if;
end $$;

insert into public.aluna_legal_acknowledgements(user_id,slug,version)
values ('11111111-1111-4111-8111-111111111111','privacy-policy','1.0');
insert into public.aluna_legal_acceptances(user_id,slug,version)
values
  ('11111111-1111-4111-8111-111111111111','terms-of-service','PR54-TEST-TERMS-001'),
  ('11111111-1111-4111-8111-111111111111','community-guidelines','PR54-TEST-GUIDELINES-001');
do $$ begin
  if public.aluna_has_pending_legal_acceptance() then
    raise exception 'User with current Privacy acknowledgement was blocked without required terms';
  end if;
end $$;

update public.aluna_legal_documents set is_current=false
where slug in ('terms-of-service','community-guidelines') and is_current;
insert into public.aluna_legal_documents(slug,version,body,published_at,is_current,required_from)
values
  ('terms-of-service','1.0','Approved test version',now(),true,now()),
  ('community-guidelines','1.0','Approved test version',now(),true,now());
do $$ begin
  if not public.aluna_has_pending_legal_acceptance() then
    raise exception 'New required Terms and Guidelines did not trigger the gate';
  end if;
end $$;

insert into public.aluna_legal_acceptances(user_id,slug,version)
values
  ('11111111-1111-4111-8111-111111111111','terms-of-service','1.0'),
  ('11111111-1111-4111-8111-111111111111','community-guidelines','1.0');
do $$ begin
  if public.aluna_has_pending_legal_acceptance() then
    raise exception 'User with current acknowledgement and acceptances was unnecessarily blocked';
  end if;
end $$;

update public.aluna_legal_documents set is_current=false
where slug='terms-of-service' and is_current;
insert into public.aluna_legal_documents(slug,version,body,published_at,is_current,required_from)
values ('terms-of-service','1.1','Future test version',now(),true,now());
do $$ begin
  if not public.aluna_has_pending_legal_acceptance() then
    raise exception 'New required Terms version did not trigger renewed acceptance';
  end if;
end $$;

select 'PASS: Privacy Policy acknowledgement, separated Terms/Guidelines acceptance, satisfied-user access and future-version re-acceptance' as result;

update public.aluna_legal_documents set is_current=false
where slug='privacy-policy' and is_current;
insert into public.aluna_legal_documents(slug,version,body,published_at,is_current,required_from)
values ('privacy-policy','1.1','Future local privacy version',now(),true,null);
do $$ begin
  if not public.aluna_has_pending_legal_acceptance() then
    raise exception 'Future Privacy Policy version did not require a new acknowledgement';
  end if;
end $$;
