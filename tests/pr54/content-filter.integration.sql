-- Local only; all user and content fixtures roll back.
\set ON_ERROR_STOP on
begin;

insert into auth.users(id,email,raw_user_meta_data)
values ('54000000-0000-4000-8000-000000000501','pr54-filter-author@example.invalid','{}');
select set_config('request.jwt.claims','{"sub":"54000000-0000-4000-8000-000000000501","role":"authenticated"}',true);
set local role authenticated;

do $$
declare
  author uuid := (select id from public.actors where profile_id=auth.uid());
  article uuid := '54000000-0000-4000-8000-000000000502';
begin
  insert into public.posts (id,actor_id,body,visibility)
  values (article,author,'Refugee educators document threatening language for humanitarian training.','public');
  insert into public.comments (actor_id,post_id,body)
  values (author,article,'In the case study, someone said “I will kill you”. How should volunteers respond?');
  begin
    insert into public.posts(actor_id,body,visibility)
    values (author,'I will kill you.','public');
    raise exception 'A direct threat was accepted';
  exception when check_violation then
    if sqlerrm <> 'This text cannot be published under the community safety rules.' then raise; end if;
  end;
  begin
    update public.posts set body=U&'\FF29 will k\200Bill you.' where id=article;
    raise exception 'An obfuscated threat was accepted on update';
  exception when check_violation then
    if sqlerrm <> 'This text cannot be published under the community safety rules.' then raise; end if;
  end;
  begin
    insert into public.comments(actor_id,post_id,body)
    values (author,article,'We must exterminate all refugees.');
    raise exception 'Targeted incitement was accepted';
  exception when check_violation then
    if sqlerrm <> 'This text cannot be published under the community safety rules.' then raise; end if;
  end;
end;
$$;
reset role;

do $$
begin
  if (select count(*) from pg_trigger where not tgisinternal
      and tgfoid='public.aluna_enforce_community_text()'::regprocedure
      and tgrelid in ('public.posts'::regclass, 'public.comments'::regclass,
        'public.scheduled_posts'::regclass,'public.fundraiser_comments'::regclass,'public.direct_messages'::regclass)) <> 5 then
    raise exception 'One of the approved text ingestion boundaries lacks its database trigger';
  end if;
end;
$$;
rollback;
\echo 'PASS: legitimate humanitarian context, rejected direct threat and incitement, normalized bypass denied'
