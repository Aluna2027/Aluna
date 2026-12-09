begin;

create function public.aluna_finalize_account_deletion(p_account uuid)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from auth.users where id = p_account and deleted_at is not null for update;
  if not found then return 'unavailable'; end if;

  if exists (select 1 from public.aluna_account_deletion_media where account_id = p_account) then
    return 'media_pending';
  end if;
  -- Keep a scrubbed identifier when shared files or a conversation counterpart
  -- still depend on it. Remaining protected relational references reject DELETE.
  if exists (select 1 from storage.objects where owner_id = p_account::text)
    or exists (
      select 1 from public.actors a
      join public.conversations c on a.id in (c.actor_a, c.actor_b)
      join public.direct_messages m on m.conversation_id = c.id
      where a.profile_id = p_account
    ) then return 'retained'; end if;

  begin
    delete from auth.users where id = p_account;
  exception when foreign_key_violation then
    return 'retained';
  end;
  return 'removed';
end;
$$;
revoke all on function public.aluna_finalize_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.aluna_finalize_account_deletion(uuid) to service_role;

create function public.aluna_deleted_profile_ids(p_profiles uuid[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where id = any(p_profiles) and deleted_at is not null
$$;
revoke all on function public.aluna_deleted_profile_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.aluna_deleted_profile_ids(uuid[]) to service_role;

commit;
