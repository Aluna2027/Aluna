begin;

-- Proposed operational policy, effective only if the owner approves this exact
-- migration package: seven calendar days for ordinary reports, 24 hours for threats.
-- This is an internal triage target, not a claim about statutory compliance.
update public.aluna_moderation_policy set treatment_days=7, urgent_hours=24 where singleton=true;

update public.aluna_community_reports
set deadline_at=case when category='threats' then created_at + interval '24 hours'
  else created_at + interval '7 days' end
where deadline_at is null and status in ('pending','under_review');

commit;
