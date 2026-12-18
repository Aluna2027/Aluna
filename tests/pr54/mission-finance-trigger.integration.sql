-- Local authorization and trigger semantics only. All synthetic changes roll back.
\set ON_ERROR_STOP on
begin;

do $$
begin
  if has_function_privilege('anon', 'public.sync_campaign_mission_finances()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.sync_campaign_mission_finances()', 'EXECUTE') then
    raise exception 'Direct finance trigger EXECUTE is still granted to a client role';
  end if;
  if (select count(*) from pg_trigger where not tgisinternal
      and tgfoid='public.sync_campaign_mission_finances()'::regprocedure) <> 1 then
    raise exception 'Review scope changed: expected exactly one persistent trigger';
  end if;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform public.sync_campaign_mission_finances();
    raise exception 'Trigger unexpectedly ran as an ordinary SQL function';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- Use a real owner/ordinary-member permission test on public.missions.
insert into auth.users(id,email,raw_user_meta_data)
values ('54000000-0000-4000-8000-000000000311','pr54-mission-owner@example.invalid','{}'),
       ('54000000-0000-4000-8000-000000000312','pr54-mission-peer@example.invalid','{}');
insert into public.places(id,name,country_code)
values ('54000000-0000-4000-8000-000000000313','PR54 Finance City','NL');
insert into public.missions(id,city_id,created_by_actor_id,title,overview,location_text,goal,funding_goal_amount)
select '54000000-0000-4000-8000-000000000314','54000000-0000-4000-8000-000000000313',
  id,'PR54 Finance Mission','Synthetic finance mission overview','PR54 Finance City','Preserve project history',100
from public.actors where profile_id='54000000-0000-4000-8000-000000000311';
insert into public.fundraising_campaigns(id,mission_id,actor_id,title,story,goal_amount,currency_code)
select '54000000-0000-4000-8000-000000000315','54000000-0000-4000-8000-000000000314',
  id,'PR54 Finance Campaign','Synthetic finance campaign story',100,'EUR'
from public.actors where profile_id='54000000-0000-4000-8000-000000000311';

set local role anon;
do $$
begin
  update public.missions set funding_goal_amount=200 where id='54000000-0000-4000-8000-000000000314';
  if found then raise exception 'Anon updated mission finances despite RLS'; end if;
end;
$$;
reset role;

select set_config('request.jwt.claims','{"sub":"54000000-0000-4000-8000-000000000312","role":"authenticated"}',true);
set local role authenticated;
do $$
begin
  update public.missions set funding_goal_amount=200 where id='54000000-0000-4000-8000-000000000314';
  if found then raise exception 'An unrelated member updated mission finances'; end if;
end;
$$;
reset role;

select set_config('request.jwt.claims','{"sub":"54000000-0000-4000-8000-000000000311","role":"authenticated"}',true);
set local role authenticated;
update public.missions set funding_goal_amount=150 where id='54000000-0000-4000-8000-000000000314';
reset role;

insert into public.fundraiser_donations (campaign_id, donor_reference, amount, currency_code, provider_reference, confirmed_at)
values ('54000000-0000-4000-8000-000000000315', 'synthetic-finance-test', 12.50, 'EUR', 'pr54-finance-acl-fixture', now());

set local role anon;
do $$
begin
  begin
    perform public.mission_fundraising_totals('54000000-0000-4000-8000-000000000314');
    raise exception 'Anonymous mission totals were accessible';
  exception when insufficient_privilege then null;
  end;
  if not exists (
    select 1 from public.fundraising_totals('54000000-0000-4000-8000-000000000315')
    where fundraiser_id is null and amount_raised = 12.50 and donor_count = 1
  ) then raise exception 'Public campaign totals changed'; end if;
end;
$$;
reset role;

select set_config('request.jwt.claims','{"sub":"54000000-0000-4000-8000-000000000312","role":"authenticated"}',true);
set local role authenticated;
do $$
begin
  if not exists (
    select 1 from public.mission_fundraising_totals('54000000-0000-4000-8000-000000000314')
    where amount_raised = 12.50 and donor_count = 1
  ) then raise exception 'Active member cannot read visible mission totals'; end if;
  if exists (select 1 from public.mission_fundraising_totals('54000000-0000-4000-8000-000000000399'))
  then raise exception 'Unknown mission returned an aggregate'; end if;
end;
$$;
reset role;

update auth.users set banned_until = now() + interval '1 day'
where id = '54000000-0000-4000-8000-000000000312';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.mission_fundraising_totals('54000000-0000-4000-8000-000000000314'))
  then raise exception 'Suspended account read mission totals'; end if;
end;
$$;
reset role;

select set_config('request.jwt.claims','{"sub":"54000000-0000-4000-8000-000000000311","role":"authenticated"}',true);

set local role authenticated;
do $$
begin
  begin
    update public.missions set currency_code='USD' where id='54000000-0000-4000-8000-000000000314';
    raise exception 'Currency changed after a donation';
  exception when raise_exception then
    if sqlerrm <> 'Cannot change currency after donations are recorded' then raise; end if;
  end;
end;
$$;
reset role;

do $$
begin
  if not exists (select 1 from public.fundraiser_donations
    where provider_reference='pr54-finance-acl-fixture' and amount=12.50 and currency_code='EUR') then
    raise exception 'Financial history changed';
  end if;
  if (select goal_amount from public.fundraising_campaigns where id='54000000-0000-4000-8000-000000000315')
    is distinct from 150::numeric then
    raise exception 'Authorized mission update did not synchronize the campaign';
  end if;
end;
$$;
update public.missions set removed_at = now() where id = '54000000-0000-4000-8000-000000000314';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.mission_fundraising_totals('54000000-0000-4000-8000-000000000314'))
  then raise exception 'Removed mission returned an aggregate'; end if;
end;
$$;
reset role;
rollback;
\echo 'PASS: mission totals authorization, public campaign totals, finance trigger, and financial history'
