begin;

create or replace function public.mission_fundraising_totals(p_mission uuid)
returns table(amount_raised numeric, donor_count bigint)
language sql stable security definer set search_path = ''
as $$
  -- Match the signed-in mission page: members may view missions that have
  -- not been removed. Only the donation aggregate needs elevated privileges.
  select totals.amount_raised, totals.donor_count
  from public.missions m
  cross join lateral (
    select coalesce(sum(d.amount - d.refunded_amount), 0)::numeric as amount_raised,
           count(distinct d.donor_reference) filter (where d.amount > d.refunded_amount) as donor_count
    from public.fundraiser_donations d
    join public.fundraising_campaigns c on c.id = d.campaign_id
    where c.mission_id = m.id
  ) totals
  where m.id = p_mission
    and m.removed_at is null
    and auth.uid() is not null
    and public.aluna_is_active_account();
$$;

revoke execute on function public.mission_fundraising_totals(uuid) from public, anon;
grant execute on function public.mission_fundraising_totals(uuid) to authenticated;

commit;
