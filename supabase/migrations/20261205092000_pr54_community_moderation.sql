begin;

create table public.aluna_community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_kind text not null check (target_kind in ('user','post','comment')),
  target_id uuid not null,
  target_profile_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('harassment','hate','threats','spam','personal-information','other')),
  explanation text check (length(explanation) <= 1500),
  evidence_text text,
  status text not null default 'pending' check (status in ('pending','under_review','resolved','dismissed')),
  created_at timestamptz not null default now()
);
create unique index aluna_report_once_per_active_case on public.aluna_community_reports(reporter_id, target_kind, target_id)
where status in ('pending','under_review');
create index aluna_report_by_status on public.aluna_community_reports(status, created_at desc, id);
create index aluna_report_repeated_submissions on public.aluna_community_reports(reporter_id, created_at desc);

create table public.aluna_community_moderation_events (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.aluna_community_reports(id),
  reviewer_id uuid not null references auth.users(id),
  action text not null check (action in ('under_review','resolved','dismissed','hide','restore')),
  reason text not null check (length(btrim(reason)) between 8 and 500),
  occurred_at timestamptz not null default now()
);
create index aluna_events_by_report on public.aluna_community_moderation_events(report_id, id);
alter table public.aluna_community_reports enable row level security;
alter table public.aluna_community_moderation_events enable row level security;
revoke all on public.aluna_community_reports, public.aluna_community_moderation_events from public, anon, authenticated;
grant select on public.aluna_community_reports, public.aluna_community_moderation_events to authenticated;
create policy aluna_super_admin_reports on public.aluna_community_reports for select to authenticated
using ((select public.aluna_is_active_account()) and (select public.is_aluna_super_admin()));
create policy aluna_super_admin_events on public.aluna_community_moderation_events for select to authenticated
using ((select public.aluna_is_active_account()) and (select public.is_aluna_super_admin()));

create function public.aluna_submit_community_report(
  p_kind text, p_target uuid, p_category text, p_explanation text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  reporter uuid := auth.uid();
  target_actor uuid;
  target_profile uuid;
  evidence text;
begin
  if reporter is null or not public.aluna_is_active_account() then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('user','post','comment') or p_target is null
    or p_category is null or p_category not in ('harassment','hate','threats','spam','personal-information','other')
    or length(btrim(p_explanation)) > 1500 then
    raise exception 'Invalid report' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('community-report:' || reporter::text, 0));
  if exists (
    select 1 from public.aluna_community_reports
    where reporter_id = reporter and target_kind = p_kind and target_id = p_target
      and (status in ('pending','under_review') or created_at > now() - interval '24 hours')
  ) then
    return;
  end if;
  if (select count(*) from public.aluna_community_reports where reporter_id = reporter and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many recent reports' using errcode = 'P0001';
  end if;

  if p_kind = 'user' then
    select p.id into target_profile from public.profiles p
    where p.id = p_target and p.id <> reporter and public.aluna_can_see_profile(p.id);
    if not found then raise exception 'Target unavailable' using errcode = '42501'; end if;
  elsif p_kind = 'post' then
    select actor_id, left(body, 4000) into target_actor, evidence from public.posts
    where id = p_target and public.can_view_post(id);
    if not found or public.can_act_as(target_actor) then
      raise exception 'Target unavailable' using errcode = '42501';
    end if;
  else
    select actor_id, left(body, 2000) into target_actor, evidence from public.comments
    where id = p_target and public.can_view_post(post_id) and public.aluna_can_see_actor(actor_id)
      and not public.aluna_content_hidden('comment', id);
    if not found or public.can_act_as(target_actor) then
      raise exception 'Target unavailable' using errcode = '42501';
    end if;
  end if;

  if target_actor is not null then
    select profile_id into target_profile from public.actors where id = target_actor;
  end if;
  insert into public.aluna_community_reports(reporter_id, target_kind, target_id, target_profile_id, category, explanation, evidence_text)
  values (reporter, p_kind, p_target, target_profile, p_category, nullif(btrim(p_explanation), ''), evidence);
end;
$$;
revoke all on function public.aluna_submit_community_report(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.aluna_submit_community_report(text, uuid, text, text) to authenticated;

create function public.aluna_review_community_report(p_report uuid, p_action text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  report public.aluna_community_reports%rowtype;
begin
  if auth.uid() is null or not public.aluna_is_active_account() or not public.is_aluna_super_admin() then
    raise exception 'Super Admin required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('under_review','resolved','dismissed','hide','restore')
    or p_reason is null or length(btrim(p_reason)) not between 8 and 500 then
    raise exception 'Invalid moderation decision' using errcode = '22023';
  end if;
  select * into report from public.aluna_community_reports where id = p_report for update;
  if not found then raise exception 'Report unavailable'; end if;

  if p_action in ('hide','restore') then
    if report.target_kind = 'user' or report.status = 'dismissed' then
      raise exception 'Content action unavailable';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(report.target_kind || ':' || report.target_id::text, 0));
    if p_action = 'hide' then
      if not (
        (report.target_kind = 'post' and exists (select 1 from public.posts where id = report.target_id))
        or (report.target_kind = 'comment' and exists (select 1 from public.comments where id = report.target_id))
      ) then raise exception 'Content unavailable'; end if;
      insert into public.aluna_hidden_content values (report.target_kind, report.target_id)
      on conflict do nothing;
    else
      delete from public.aluna_hidden_content where target_kind = report.target_kind and target_id = report.target_id;
    end if;
    if not found then return; end if;
  else
    if report.status = p_action then return; end if;
    if report.status in ('resolved','dismissed') then raise exception 'Report already closed'; end if;
    update public.aluna_community_reports set status = p_action where id = report.id;
  end if;
  insert into public.aluna_community_moderation_events(report_id, reviewer_id, action, reason)
  values (report.id, auth.uid(), p_action, btrim(p_reason));
end;
$$;
revoke all on function public.aluna_review_community_report(uuid, text, text) from public, anon, authenticated;
grant execute on function public.aluna_review_community_report(uuid, text, text) to authenticated;

commit;
