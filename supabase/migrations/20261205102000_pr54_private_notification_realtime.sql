begin;

-- Postgres Changes DELETE cannot check the removed row's RLS policy.
-- Remove the source table entirely so raw subscriptions cannot get its IDs.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime drop table public.notifications;
  end if;
end;
$$;

create policy "Read own notification invalidations"
on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  and realtime.topic() = 'aluna-notifications:' || (auth.jwt()->>'session_id')
  and public.aluna_is_active_account()
  and not public.aluna_has_pending_legal_acceptance()
);

create function public.aluna_notify_notification_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  notice public.notifications%rowtype;
  destination record;
begin
  if tg_op = 'DELETE' then notice := old; else notice := new; end if;
  if tg_op = 'UPDATE' and old.is_read is not distinct from new.is_read then return null; end if;

  for destination in
    select session.id
    from public.actors recipient
    left join public.actors sender on sender.id = notice.sender_actor_id
    join auth.users member on (
      member.id = recipient.profile_id or exists (
        select 1 from public.organization_members membership
        join public.organizations organization on organization.id = membership.organization_id
        where membership.organization_id = recipient.organization_id
          and membership.profile_id = member.id
          and membership.member_role = 'admin' and organization.removed_at is null
      )
    )
    join auth.sessions session on session.user_id = member.id
    where recipient.id = notice.recipient_actor_id
      and member.deleted_at is null
      and (member.banned_until is null or member.banned_until <= now())
      and (session.not_after is null or session.not_after > now())
      and public.aluna_social_pair_allowed(member.id, sender.profile_id)
      and not exists (
        select 1 from public.aluna_legal_documents d
        where d.is_current and d.required_from <= now()
          and not exists (
            select 1 from public.aluna_legal_acceptances a
            where a.user_id = member.id and a.slug = d.slug and a.version = d.version
          )
      )
  loop
    -- All operations use the same event with no row data, IDs or operation type.
    perform realtime.send('{}'::jsonb, 'refresh', 'aluna-notifications:' || destination.id, true);
  end loop;
  return null;
end;
$$;
revoke all on function public.aluna_notify_notification_change() from public, anon, authenticated;

create trigger aluna_notification_invalidation
after insert or update of is_read or delete on public.notifications
for each row execute function public.aluna_notify_notification_change();

commit;
