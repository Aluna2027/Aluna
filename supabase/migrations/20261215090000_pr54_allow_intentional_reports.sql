begin;

-- Keep historical reports and allow distinct intentional submissions for one target.
drop index if exists public.aluna_report_once_per_active_case;
alter table public.aluna_community_reports add column client_submission_id uuid;
create unique index aluna_report_submission_once on public.aluna_community_reports(reporter_id,client_submission_id) where client_submission_id is not null;

create or replace function public.aluna_submit_community_report(
  p_kind text, p_target uuid, p_category text, p_explanation text, p_submission uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  reporter uuid := auth.uid();
  target_actor uuid;
  target_profile uuid;
  evidence text;
  v_report uuid;
begin
  if reporter is null or not public.aluna_is_active_account() then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('user','post','comment') or p_target is null
    or p_category is null or p_category not in ('harassment','hate','threats','spam','personal-information','other')
    or p_submission is null or length(btrim(p_explanation)) > 1500 then
    raise exception 'Invalid report' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('community-report:' || reporter::text, 0));

  select id into v_report from public.aluna_community_reports where reporter_id=reporter and client_submission_id=p_submission;
  if v_report is not null then return v_report; end if;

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
  insert into public.aluna_community_reports(reporter_id, target_kind, target_id, target_profile_id, category, explanation, evidence_text, client_submission_id)
  values (reporter, p_kind, p_target, target_profile, p_category, nullif(btrim(p_explanation), ''), evidence, p_submission) returning id into v_report;
  return v_report;
end;
$$;
revoke all on function public.aluna_submit_community_report(text,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.aluna_submit_community_report(text,uuid,text,text,uuid) to authenticated;

commit;
