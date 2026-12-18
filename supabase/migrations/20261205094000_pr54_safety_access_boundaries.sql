begin;

create function public.aluna_pending_account_media_cleanup()
returns table(account_id uuid, pending_objects bigint)
language sql stable security definer set search_path = '' as $$
  select m.account_id, count(*) from public.aluna_account_deletion_media m
  group by m.account_id order by min(m.created_at), m.account_id limit 40
$$;
revoke all on function public.aluna_pending_account_media_cleanup() from public, anon, authenticated;
grant execute on function public.aluna_pending_account_media_cleanup() to service_role;

create function public.aluna_can_view_comment(p_comment uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.comments c where c.id = p_comment
      and public.aluna_can_see_actor(c.actor_id) and not public.aluna_content_hidden('comment', c.id)
      and public.can_view_post(c.post_id)
  )
$$;
revoke all on function public.aluna_can_view_comment(uuid) from public, anon, authenticated;

create policy "Aluna post mention boundary" on public.post_mentions as restrictive for select to authenticated
using (public.aluna_can_see_actor(actor_id));
create policy "Aluna comment mention boundary" on public.comment_mentions as restrictive for select to authenticated
using (public.aluna_can_see_actor(actor_id));

-- Newly issued links use the authenticated application media handler.
-- Scheduled media remains accessible to its existing author workflow.
create policy "Aluna post media handler required" on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'post-media' or public.pr47_storage_client_readable(name)
  and not public.can_view_post(
    case when split_part(name, '/', 2) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
         then split_part(name, '/', 2)::uuid end
  ));

create or replace function public.pr47_edit_comment(p_comment_id uuid, p_body text, p_mentions jsonb default '[]'::jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare existing record; clean_body text;
begin
  if not public.aluna_is_active_account() then return false; end if;
  clean_body := btrim(p_body);
  if clean_body is null or char_length(clean_body) not between 1 and 2000
     or jsonb_typeof(p_mentions) is distinct from 'array'
     or jsonb_array_length(p_mentions)>30 then return false; end if;
  select id,actor_id,post_id into existing from public.comments where id=p_comment_id for update;
  if not found or not public.can_act_as(existing.actor_id)
     or not public.aluna_can_view_comment(p_comment_id) then return false; end if;
  -- The existing BEFORE UPDATE trigger validates every stable mention reference.
  update public.comments set body=clean_body, mention_refs=p_mentions, edited_at=now()
    where id=p_comment_id;
  -- The INSERT-only comment trigger does not run for edits. Replace derived references
  -- atomically; editing never sends new mention notifications.
  delete from public.comment_mentions where comment_id=p_comment_id;
  insert into public.comment_mentions(comment_id,actor_id,start_offset,label)
    select p_comment_id,(item->>'actorId')::uuid,(item->>'start')::integer,item->>'label'
    from jsonb_array_elements(p_mentions) item;
  -- Retain notifications for unchanged mentions, drop only obsolete recipients; never issue new ones.
  delete from public.notifications n where n.kind='comment_mention' and n.target_id=p_comment_id
    and not exists (select 1 from public.comment_mentions cm
      where cm.comment_id=p_comment_id and cm.actor_id=n.recipient_actor_id);
  return true;
end $$;
revoke all on function public.pr47_edit_comment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.pr47_edit_comment(uuid,text,jsonb) to authenticated;

create or replace function public.pr47_vote_comment(p_comment_id uuid,p_vote smallint)
returns table(upvotes bigint,downvotes bigint,my_vote smallint)
language plpgsql security definer set search_path='' as $$
declare parent_post uuid; prior_vote smallint;
begin
  if not public.aluna_is_active_account() or p_vote not in (-1,1) then raise exception 'Vote not authorized'; end if;
  select post_id into parent_post from public.comments where id=p_comment_id;
  if not found or not public.aluna_can_view_comment(p_comment_id) then raise exception 'Vote not authorized'; end if;
  -- Advisory transaction lock per comment/voter prevents concurrent toggles from racing.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_comment_id::text||auth.uid()::text,0));
  select v.vote into prior_vote from public.comment_votes v
     where v.comment_id=p_comment_id and v.voter_id=auth.uid();
  if prior_vote=p_vote then
    delete from public.comment_votes where comment_id=p_comment_id and voter_id=auth.uid();
  else
    insert into public.comment_votes(comment_id,voter_id,vote)
       values(p_comment_id,auth.uid(),p_vote)
       on conflict(comment_id,voter_id) do update set vote=excluded.vote;
  end if;
  return query select
    count(*) filter(where v.vote=1),
    count(*) filter(where v.vote=-1),
    coalesce(max(v.vote) filter(where v.voter_id=auth.uid()),0)::smallint
    from public.comment_votes v where v.comment_id=p_comment_id;
end $$;
revoke all on function public.pr47_vote_comment(uuid,smallint) from public,anon,authenticated;
grant execute on function public.pr47_vote_comment(uuid,smallint) to authenticated;

create or replace function public.pr47_comment_vote_summary(p_comment_ids uuid[])
returns table(comment_id uuid,upvotes bigint,downvotes bigint,my_vote smallint)
language sql stable security definer set search_path='' as $$
  select c.id,
    count(v.vote) filter(where v.vote=1),
    count(v.vote) filter(where v.vote=-1),
    coalesce(max(v.vote) filter(where v.voter_id=auth.uid()),0)::smallint
  from public.comments c left join public.comment_votes v on v.comment_id=c.id
  where auth.uid() is not null and c.id=any(p_comment_ids) and public.aluna_can_view_comment(c.id)
  group by c.id
$$;
revoke all on function public.pr47_comment_vote_summary(uuid[]) from public,anon,authenticated;
grant execute on function public.pr47_comment_vote_summary(uuid[]) to authenticated;


commit;
