begin;

create table public.aluna_user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index aluna_blocks_reverse on public.aluna_user_blocks(blocked_id, blocker_id);
alter table public.aluna_user_blocks enable row level security;
revoke all on public.aluna_user_blocks from public, anon, authenticated;

create function public.aluna_social_pair_allowed(p_first uuid, p_second uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (
    select 1 from public.aluna_user_blocks
    where (blocker_id = p_first and blocked_id = p_second)
       or (blocker_id = p_second and blocked_id = p_first)
  )
$$;
revoke all on function public.aluna_social_pair_allowed(uuid, uuid) from public, anon, authenticated;

create function public.aluna_can_see_profile(p_profile uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_profile is null or public.aluna_social_pair_allowed(auth.uid(), p_profile)
$$;
revoke all on function public.aluna_can_see_profile(uuid) from public, anon, authenticated;
grant execute on function public.aluna_can_see_profile(uuid) to authenticated;

create function public.aluna_can_see_actor(p_actor uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.aluna_can_see_profile((select profile_id from public.actors where id = p_actor))
$$;
revoke all on function public.aluna_can_see_actor(uuid) from public, anon, authenticated;
grant execute on function public.aluna_can_see_actor(uuid) to authenticated;

create function public.aluna_set_user_block(p_profile uuid, p_block boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.aluna_is_active_account() or p_profile = auth.uid()
    or p_profile is null or p_block is null then
    raise exception 'User unavailable' using errcode = '42501';
  end if;
  if p_block then
    perform 1 from public.profiles where id = p_profile for key share;
    if not found or not public.aluna_can_see_profile(p_profile) and not exists (
      select 1 from public.aluna_user_blocks where blocker_id = auth.uid() and blocked_id = p_profile
    ) then
      raise exception 'User unavailable' using errcode = '42501';
    end if;
    insert into public.aluna_user_blocks(blocker_id, blocked_id) values(auth.uid(), p_profile)
    on conflict do nothing;
  else
    delete from public.aluna_user_blocks where blocker_id = auth.uid() and blocked_id = p_profile;
  end if;
end;
$$;
revoke all on function public.aluna_set_user_block(uuid, boolean) from public, anon, authenticated;
grant execute on function public.aluna_set_user_block(uuid, boolean) to authenticated;

create function public.aluna_list_blocked_users()
returns table(profile_id uuid, display_name text, blocked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, b.created_at
  from public.aluna_user_blocks b join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid() and public.aluna_is_active_account()
  order by b.created_at desc, p.id
$$;
revoke all on function public.aluna_list_blocked_users() from public, anon, authenticated;
grant execute on function public.aluna_list_blocked_users() to authenticated;

-- Keep actor rows usable for shared organization, finance and verification records.
-- The public profile projection is the user-facing source of personal details.
create or replace view public.public_profiles with (security_barrier = true) as
select id, display_name, first_name, last_name, bio, avatar_url, created_at, updated_at,
  location_text, website, skills, interests, onboarded_at, aluna_role
from public.profiles where public.aluna_can_see_profile(id);

create table public.aluna_hidden_content (
  target_kind text not null check (target_kind in ('post','comment')),
  target_id uuid not null,
  primary key (target_kind, target_id)
);
alter table public.aluna_hidden_content enable row level security;
revoke all on public.aluna_hidden_content from public, anon, authenticated;

create function public.aluna_content_hidden(p_kind text, p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.aluna_hidden_content where target_kind = p_kind and target_id = p_id)
$$;
revoke all on function public.aluna_content_hidden(text, uuid) from public, anon, authenticated;
grant execute on function public.aluna_content_hidden(text, uuid) to authenticated;

-- Keep INSERT ... RETURNING visibility independent of re-reading the new row.
create policy "Aluna social post boundary" on public.posts as restrictive for select to authenticated
using (public.aluna_can_see_actor(actor_id) and not public.aluna_content_hidden('post', id));
create policy "Aluna social comment boundary" on public.comments as restrictive for select to authenticated
using (public.aluna_can_see_actor(actor_id) and not public.aluna_content_hidden('comment', id));
create policy "Aluna visible reactions" on public.reactions as restrictive for select to authenticated
using (public.aluna_can_see_actor(actor_id));

create or replace function public.can_view_post(p_post uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.posts p where p.id = p_post
      and public.aluna_can_see_actor(p.actor_id)
      and not public.aluna_content_hidden('post', p.id)
      and public.pr47_can_view_post_fields(p.visibility, p.actor_id, p.community_id, p.mission_id)
  )
$$;

create policy "Aluna follow boundary" on public.follows as restrictive for all to authenticated
using (public.aluna_can_see_actor(follower_actor_id) and public.aluna_can_see_actor(followed_actor_id))
with check (public.aluna_can_see_actor(follower_actor_id) and public.aluna_can_see_actor(followed_actor_id));
create policy "Aluna connection boundary" on public.connections as restrictive for all to authenticated
using (public.aluna_can_see_actor(actor_a) and public.aluna_can_see_actor(actor_b))
with check (public.aluna_can_see_actor(actor_a) and public.aluna_can_see_actor(actor_b));
create policy "Aluna relationship boundary" on public.actor_relationships as restrictive for all to authenticated
using (public.aluna_can_see_actor(source_actor_id) and public.aluna_can_see_actor(target_actor_id))
with check (public.aluna_can_see_actor(source_actor_id) and public.aluna_can_see_actor(target_actor_id));

create or replace function public.can_read_conversation(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c where c.id = p_id
      and public.aluna_is_active_account()
      and public.aluna_can_see_actor(c.actor_a) and public.aluna_can_see_actor(c.actor_b)
      and (public.can_act_as(c.actor_a) or public.can_act_as(c.actor_b))
  )
$$;
create policy "Aluna conversation boundary" on public.conversations as restrictive for select to authenticated
using (public.can_read_conversation(id));

create or replace function public.open_conversation(p_sender uuid, p_recipient uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_a uuid; v_b uuid;
begin
  if p_sender = p_recipient or not public.aluna_is_active_account() or not public.can_act_as(p_sender)
    or not public.aluna_can_see_actor(p_sender) or not public.aluna_can_see_actor(p_recipient) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  if not exists (select 1 from public.actors where id = p_recipient) then
    raise exception 'Recipient unavailable';
  end if;
  v_a := least(p_sender,p_recipient);
  v_b := greatest(p_sender,p_recipient);
  insert into public.conversations(actor_a,actor_b) values(v_a,v_b) on conflict(actor_a,actor_b) do nothing;
  select id into v_id from public.conversations where actor_a=v_a and actor_b=v_b;
  return v_id;
end;
$$;

create policy "Aluna notification boundary" on public.notifications as restrictive for all to authenticated
using (public.aluna_is_active_account() and public.aluna_can_see_actor(sender_actor_id))
with check (public.aluna_is_active_account() and public.aluna_can_see_actor(sender_actor_id));

create function public.aluna_guard_social_mentions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and exists (
    select 1 from jsonb_array_elements(new.mention_refs) item
    where not public.aluna_can_see_actor((item->>'actorId')::uuid)
  ) then
    raise exception 'A mentioned account is unavailable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_guard_social_mentions() from public, anon, authenticated;
create trigger aluna_guard_social_mentions before insert or update of mention_refs on public.posts
for each row execute function public.aluna_guard_social_mentions();
create trigger aluna_guard_social_mentions before insert or update of mention_refs on public.comments
for each row execute function public.aluna_guard_social_mentions();
create trigger aluna_guard_social_mentions before insert or update of mention_refs on public.scheduled_posts
for each row execute function public.aluna_guard_social_mentions();

create function public.aluna_suppress_blocked_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.aluna_social_pair_allowed(
    (select profile_id from public.actors where id = new.sender_actor_id),
    (select profile_id from public.actors where id = new.recipient_actor_id)
  ) then
    return null;
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_suppress_blocked_notification() from public, anon, authenticated;
create trigger aluna_suppress_blocked_notification before insert on public.notifications
for each row execute function public.aluna_suppress_blocked_notification();

commit;
