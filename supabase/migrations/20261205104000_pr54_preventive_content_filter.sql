begin;

-- Initial high-confidence English text rules. Preserve discussion of the
-- subjects themselves and leave reports and review evidence unfiltered.
create function public.aluna_enforce_community_text()
returns trigger language plpgsql set search_path = '' as $$
declare
  text_to_check text;
begin
  if tg_op = 'UPDATE' and new.body is not distinct from old.body then return new; end if;

  text_to_check := lower(normalize(coalesce(new.body, ''), NFKC));
  text_to_check := regexp_replace(text_to_check, U&'[\00AD\200B-\200F\202A-\202E\2060-\206F\FEFF]', '', 'g');
  text_to_check := regexp_replace(text_to_check, '[[:space:]]+', ' ', 'g');
  text_to_check := btrim(text_to_check);

  if text_to_check ~ '^((i (will|am going to)|i[''’]m going to) (kill|shoot|murder) you(r family)?([[:punct:][:space:]]|$))'
    or text_to_check ~ '^((we (must|should) )?(kill|exterminate) all (jews|muslims|christians|gays|immigrants|refugees)([[:punct:][:space:]]|$))'
  then
    raise exception 'This text cannot be published under the community safety rules.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_enforce_community_text() from public, anon, authenticated;

create trigger aluna_filter_post_text before insert or update of body on public.posts
for each row execute function public.aluna_enforce_community_text();
create trigger aluna_filter_scheduled_post_text before insert or update of body on public.scheduled_posts
for each row execute function public.aluna_enforce_community_text();
create trigger aluna_filter_comment_text before insert or update of body on public.comments
for each row execute function public.aluna_enforce_community_text();
create trigger aluna_filter_message_text before insert or update of body on public.direct_messages
for each row execute function public.aluna_enforce_community_text();
create trigger aluna_filter_fundraiser_comment_text before insert or update of body on public.fundraiser_comments
for each row execute function public.aluna_enforce_community_text();

commit;
