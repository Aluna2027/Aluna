begin;

create or replace function public.aluna_is_active_account()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and (
        auth.jwt()->>'session_id' is null
        or exists (select 1 from auth.sessions s where s.user_id = u.id
          and s.id::text = auth.jwt()->>'session_id' and (s.not_after is null or s.not_after > now()))
      )
  )
$$;

create or replace function public.aluna_require_active_data_api_session()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.jwt()->>'role' = 'authenticated' and not public.aluna_is_active_account() then
    raise exception 'Aluna account or session unavailable' using errcode = '42501';
  end if;
end;
$$;

create function public.aluna_revoke_suspended_sessions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.banned_until > now() and new.banned_until is distinct from old.banned_until)
    or (new.deleted_at is not null and old.deleted_at is null) then
    delete from auth.refresh_tokens where user_id = new.id::text;
    delete from auth.sessions where user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_revoke_suspended_sessions() from public, anon, authenticated;
create trigger aluna_revoke_suspended_sessions after update of banned_until, deleted_at on auth.users
for each row execute function public.aluna_revoke_suspended_sessions();

create or replace function public.aluna_can_see_profile(p_profile uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_profile is null or (
    public.aluna_social_pair_allowed(auth.uid(), p_profile)
    and exists (select 1 from auth.users u where u.id = p_profile and u.deleted_at is null)
  )
$$;

create table public.aluna_account_deletion_media (
  account_id uuid not null,
  bucket text not null,
  object_path text not null,
  created_at timestamptz not null default now(),
  primary key (account_id, bucket, object_path)
);
alter table public.aluna_account_deletion_media enable row level security;
revoke all on public.aluna_account_deletion_media from public, anon, authenticated;
grant select, delete on public.aluna_account_deletion_media to service_role;

create function public.aluna_delete_account(p_user uuid, p_reauth_session uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  account auth.users%rowtype;
  personal_actor uuid;
begin
  select * into account from auth.users where id = p_user for update;
  if not found or account.deleted_at is not null then return 'deleted'; end if;
  if account.banned_until > now() or not exists (
    select 1 from auth.sessions where id = p_reauth_session and user_id = p_user
      and created_at > now() - interval '5 minutes'
  ) then return 'reauthentication'; end if;

  -- Serialize membership checks with changes to the corresponding role tables.
  lock table public.organization_members, public.mesh_community_members,
    public.aluna_super_admins, public.aluna_admins, public.proof_verifier_grants,
    public.pr45_l4_verifier_grants, public.pr43_l3_assignments in share row exclusive mode;
  select id into personal_actor from public.actors where profile_id = p_user;

  if exists (select 1 from public.aluna_super_admins where profile_id = p_user)
    or exists (select 1 from public.aluna_admins where profile_id = p_user)
    or exists (select 1 from public.proof_verifier_grants where profile_id = p_user)
    or exists (select 1 from public.pr45_l4_verifier_grants where profile_id = p_user and revoked_at is null)
    or exists (select 1 from public.pr43_l3_assignments where reviewer_profile_id = p_user and revoked_at is null)
    or exists (
      select 1 from public.organization_members m join public.organizations o on o.id = m.organization_id
      where m.profile_id = p_user and m.member_role = 'admin' and o.removed_at is null
        and not exists (
          select 1 from public.organization_members peer
          join auth.users u on u.id = peer.profile_id
          where peer.organization_id = m.organization_id and peer.profile_id <> p_user and peer.member_role = 'admin'
            and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
        )
    ) or exists (
      select 1 from public.mesh_community_members m join public.mesh_communities c on c.id = m.community_id
      where m.actor_id = personal_actor and m.member_role = 'steward' and c.removed_at is null
        and not exists (
          select 1 from public.mesh_community_members peer join public.actors a on a.id = peer.actor_id
          left join auth.users u on u.id = a.profile_id
          where peer.community_id = m.community_id and peer.actor_id <> personal_actor and peer.member_role = 'steward'
            and ((u.id is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now()))
              or exists (
                select 1 from public.organization_members admins
                join auth.users au on au.id = admins.profile_id
                join public.organizations o on o.id = admins.organization_id
                where admins.organization_id = a.organization_id and admins.member_role = 'admin'
                  and admins.profile_id <> p_user and o.removed_at is null and au.deleted_at is null
                  and (au.banned_until is null or au.banned_until <= now())
              ))
        )
    )
    or exists (select 1 from public.missions where created_by_actor_id = personal_actor and removed_at is null)
    or exists (select 1 from public.fundraising_campaigns where actor_id = personal_actor and removed_at is null and archived_at is null)
  then return 'protected'; end if;

  -- Take an inventory before scrubbing content; Storage deletes file bytes via
  -- its API, independently of this database transaction.
  insert into public.aluna_account_deletion_media(account_id, bucket, object_path)
  select p_user, o.bucket_id, o.name from storage.objects o
  where (
    (o.bucket_id = 'profile-media' and split_part(o.name,'/',1) = p_user::text
      and split_part(o.name,'/',2) like 'avatar-%')
    or (o.bucket_id = 'post-media' and (
      exists (select 1 from public.posts where actor_id = personal_actor and media_path = o.name)
      or exists (select 1 from public.scheduled_posts where actor_id = personal_actor and media_path = o.name)
      or (split_part(o.name,'/',1) = p_user::text
        and not exists (select 1 from public.posts where media_path = o.name)
        and not exists (select 1 from public.scheduled_posts where media_path = o.name))))
    or (o.bucket_id = 'message-media' and (
      exists (select 1 from public.direct_messages where sender_actor_id = personal_actor and media_path = o.name)
      or (split_part(o.name,'/',1) = p_user::text
        and not exists (select 1 from public.direct_messages where media_path = o.name))))
  )
  on conflict do nothing;

  delete from public.organization_members where profile_id = p_user;
  delete from public.mesh_community_members where actor_id = personal_actor;
  delete from public.mission_participations where actor_id = personal_actor;
  delete from public.fundraiser_team_members where actor_id = personal_actor;
  delete from public.message_blocks where blocker_actor_id = personal_actor or blocked_actor_id = personal_actor;
  delete from public.aluna_user_blocks where blocker_id = p_user or blocked_id = p_user;
  delete from public.conversation_hidden where profile_id = p_user;
  delete from public.direct_messages where sender_actor_id = personal_actor;
  delete from public.actor_relationships where source_actor_id = personal_actor or target_actor_id = personal_actor;
  delete from public.connections where actor_a = personal_actor or actor_b = personal_actor;
  delete from public.follows where follower_actor_id = personal_actor or followed_actor_id = personal_actor;
  delete from public.reactions where actor_id = personal_actor;
  delete from public.comment_votes where voter_id = p_user;
  delete from public.notifications where sender_actor_id = personal_actor or recipient_actor_id = personal_actor;
  delete from public.comments where actor_id = personal_actor;
  delete from public.scheduled_posts where actor_id = personal_actor;

  -- Preserve foreign-key targets for proof history and shared posts.
  update public.posts p set body = '[Deleted post]', mention_refs = '[]', media_path = null, media_type = null,
    city_hashtag_refs = '[]'
  where actor_id = personal_actor and (
    exists (select 1 from public.proofs where post_id = p.id)
    or exists (select 1 from public.posts shared where shared.repost_of_id = p.id)
  );
  delete from public.posts p where actor_id = personal_actor
    and not exists (select 1 from public.proofs where post_id = p.id)
    and not exists (select 1 from public.posts shared where shared.repost_of_id = p.id);

  delete from public.aluna_legal_acceptances where user_id = p_user;
  update public.aluna_community_reports set reporter_id = null, explanation = null where reporter_id = p_user;
  update public.aluna_community_reports set target_profile_id = null where target_profile_id = p_user;
  delete from public.organization_membership_requests where requester_id = p_user;
  delete from public.first340_team_members t using public.first340_applications a
  where t.application_id = a.id and a.profile_id = p_user;
  delete from public.first340_applications a where a.profile_id = p_user
    and not exists (select 1 from public.first340_audit where application_id = a.id);
  update public.first340_applications set motivation = '', country = '', languages = '{}', skills = '{}',
    expertise = null, relevant_experience = null, availability = null, preferred_role = null,
    travel_availability = null, additional_information = null, contact_email = null,
    phone_e164 = null, phone_country_code = null, status = 'withdrawn'
  where profile_id = p_user;
  update public.organization_claim_requests set requester_email = '', challenge = null,
    challenge_expires_at = null, status = case when status in ('needs_review','dns_pending') then 'rejected' else status end
  where requester_id = p_user;
  update public.organization_invitations set recipient_email = '', revoked_at = coalesce(revoked_at, now())
  where redeemed_by = p_user or lower(recipient_email) = lower(account.email);
  update public.organization_invitations set revoked_at = now()
  where invited_by = p_user and redeemed_at is null and revoked_at is null;

  update public.profiles set display_name = 'Deleted member', first_name = null, last_name = null,
    avatar_url = null, bio = null, website = null, location_text = null, skills = '{}', interests = '{}',
    date_of_birth = null, gender = null, onboarded_at = null, updated_at = now()
  where id = p_user;

  delete from auth.identities where user_id = p_user;
  delete from auth.mfa_factors where user_id = p_user;
  delete from auth.one_time_tokens where user_id = p_user;
  update auth.users set email = null, phone = null, encrypted_password = null, email_change = '',
    email_change_token_new = '', email_change_token_current = '', phone_change = '', phone_change_token = '',
    confirmation_token = '', recovery_token = '', reauthentication_token = '', raw_user_meta_data = '{}',
    raw_app_meta_data = '{}', banned_until = now() + interval '100 years', deleted_at = now(), updated_at = now()
  where id = p_user;
  return 'deleted';
end;
$$;
revoke all on function public.aluna_delete_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.aluna_delete_account(uuid, uuid) to service_role;

commit;
