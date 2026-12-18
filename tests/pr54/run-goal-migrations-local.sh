#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="aluna-pr54-goal-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD=localtest postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do docker exec "$container" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key,email text,deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role',true),'') $$;
create table public.aluna_legal_documents(slug text,version text,body text,published_at timestamptz default now(),is_current boolean,primary key(slug,version));
create function public.aluna_is_active_account() returns boolean language sql stable as $$ select true $$;
create function public.aluna_has_pending_legal_acceptance() returns boolean language sql stable as $$ select false $$;
create type public.organization_type as enum('ngo','company','university');
create table public.organizations(id uuid primary key default gen_random_uuid(),name text,organization_type public.organization_type,description text);
create table public.actors(id uuid primary key default gen_random_uuid(),organization_id uuid unique references public.organizations(id),profile_id uuid unique references auth.users(id));
create function public.make_actor() returns trigger language plpgsql as $$ begin insert into public.actors(organization_id) values(new.id);return new;end $$;
create trigger make_actor after insert on public.organizations for each row execute function public.make_actor();
create table public.conversations(id uuid primary key default gen_random_uuid(),actor_a uuid references public.actors(id),actor_b uuid references public.actors(id),unique(actor_a,actor_b));
create table public.direct_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid references public.conversations(id),sender_actor_id uuid references public.actors(id),body text,created_at timestamptz not null default now());
create table public.notifications(id uuid primary key default gen_random_uuid(),recipient_actor_id uuid references public.actors(id),sender_actor_id uuid references public.actors(id),kind text,target_id uuid);
create table public.message_blocks(blocker_actor_id uuid,blocked_actor_id uuid);
create table public.conversation_hidden(profile_id uuid,conversation_id uuid);
create function public.guard_private_message() returns trigger language plpgsql security definer as $$
begin
 if auth.uid() is null or not public.can_act_as(new.sender_actor_id) then raise exception 'Not permitted'; end if;
 return new;
end $$;
create trigger guard_private_message before insert on public.direct_messages for each row execute function public.guard_private_message();
create function public.notify_social_event() returns trigger language plpgsql security definer as $$
declare recipient uuid;
begin
 select case when actor_a=new.sender_actor_id then actor_b else actor_a end into recipient from public.conversations where id=new.conversation_id;
 insert into public.notifications(recipient_actor_id,sender_actor_id,kind,target_id) values(recipient,new.sender_actor_id,'message',new.conversation_id);
 return new;
end $$;
create trigger notify_message after insert on public.direct_messages for each row execute function public.notify_social_event();

create table public.profiles(id uuid primary key references auth.users(id));
create table public.posts(id uuid primary key,actor_id uuid,body text);
create table public.comments(id uuid primary key,actor_id uuid,post_id uuid,body text);
create function public.aluna_can_see_profile(uuid) returns boolean language sql as $$select true$$;
create function public.can_view_post(uuid) returns boolean language sql as $$select true$$;
create function public.can_act_as(uuid) returns boolean language sql as $$select false$$;
create function public.aluna_can_see_actor(uuid) returns boolean language sql as $$select true$$;
create function public.aluna_content_hidden(text,uuid) returns boolean language sql as $$select false$$;
create table public.aluna_community_reports(id uuid primary key default gen_random_uuid(),reporter_id uuid,target_kind text,target_id uuid,target_profile_id uuid,category text,explanation text,evidence_text text,status text default 'pending',created_at timestamptz not null default now());
create unique index aluna_report_once_per_active_case on public.aluna_community_reports(reporter_id,target_kind,target_id) where status in('pending','under_review');
SQL
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261214090000_pr54_privacy_requests.sql >/dev/null
for file in supabase/migrations/2026121509*.sql; do docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < "$file" >/dev/null; echo "PASS $file"; done
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
begin;
select set_config('request.jwt.claim.role','service_role',true);
insert into auth.users(id,email) values ('11111111-1111-4111-8111-111111111111','synthetic@example.test');
insert into public.actors(profile_id) values ('11111111-1111-4111-8111-111111111111');
do $$ declare sender uuid; recipient uuid; conversation uuid; blocked boolean:=false; begin
 select a.id into sender from public.aluna_privacy_sender s join public.actors a on a.organization_id=s.organization_id;
 select id into recipient from public.actors where profile_id='11111111-1111-4111-8111-111111111111';
 insert into public.conversations(actor_a,actor_b) values(least(sender,recipient),greatest(sender,recipient)) returning id into conversation;
 begin
  insert into public.direct_messages(conversation_id,sender_actor_id,body) values(conversation,sender,'Unauthorized official message');
 exception when others then
  if sqlerrm='Not permitted' then blocked:=true; else raise; end if; end;
 if not blocked then raise exception 'official impersonation accepted'; end if;
end $$;
insert into public.aluna_privacy_requests(user_id,requester_email,request_type,verification_status)
 values('11111111-1111-4111-8111-111111111111','synthetic@example.test','access','authenticated');
do $$ declare req uuid; resp uuid; begin
 select id into req from public.aluna_privacy_requests limit 1;
 resp:=public.aluna_record_privacy_response(req,'11111111-1111-4111-8111-111111111111','First response');
 if not public.aluna_deliver_privacy_response(resp) then raise exception 'delivery failed'; end if;
 if not public.aluna_deliver_privacy_response(resp) then raise exception 'repeat delivery failed'; end if;
 if (select count(*) from public.direct_messages)<>1 or (select count(*) from public.notifications)<>1 then raise exception 'duplicate delivery'; end if;
 resp:=public.aluna_record_privacy_response(req,'11111111-1111-4111-8111-111111111111',repeat('X',7800));
 if not public.aluna_deliver_privacy_response(resp) then raise exception 'long delivery failed'; end if;
 if (select count(*) from public.direct_messages)<>3 then raise exception 'long response not fully split'; end if;
end $$;
insert into auth.users(id,email) values ('22222222-2222-4222-8222-222222222222','reporter@example.test');
insert into public.actors(profile_id) values ('22222222-2222-4222-8222-222222222222');
insert into public.profiles(id) values ('11111111-1111-4111-8111-111111111111');
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $$ declare a uuid; b uuid; c uuid; begin
 a:=public.aluna_submit_community_report('user','11111111-1111-4111-8111-111111111111','spam','First','33333333-3333-4333-8333-333333333333');
 b:=public.aluna_submit_community_report('user','11111111-1111-4111-8111-111111111111','spam','First','33333333-3333-4333-8333-333333333333');
 c:=public.aluna_submit_community_report('user','11111111-1111-4111-8111-111111111111','spam','Second','44444444-4444-4444-8444-444444444444');
 if a<>b or a=c then raise exception 'report retry/idempotency failed'; end if;
end $$;
insert into public.aluna_community_reports(reporter_id,target_kind,target_id,category)
 values('22222222-2222-4222-8222-222222222222','user','11111111-1111-4111-8111-111111111111','spam');
do $$ declare r uuid; x uuid; begin
 select id into r from public.aluna_community_reports limit 1;
 x:=public.aluna_record_moderation_response(r,'11111111-1111-4111-8111-111111111111','Moderation response');
 if not public.aluna_deliver_moderation_response(x) or not public.aluna_deliver_moderation_response(x) then raise exception 'moderation delivery failed'; end if;
 if (select count(*) from public.direct_messages where body='Moderation response')<>1 or (select count(*) from public.notifications n join public.aluna_moderation_sender s on true join public.actors a on a.organization_id=s.organization_id where n.sender_actor_id=a.id)<>1 then raise exception 'duplicate moderation delivery'; end if;
end $$;
update public.aluna_moderation_policy set treatment_days=7 where singleton;
do $$ declare r uuid; x uuid; begin
 select id into r from public.aluna_community_reports limit 1;
 x:=public.aluna_record_moderation_extension(r,'11111111-1111-4111-8111-111111111111',2,'Requires additional evidence review');
 if not public.aluna_deliver_moderation_response(x) or not public.aluna_finalize_moderation_extension(x) then raise exception 'moderation extension failed'; end if;
 if not public.aluna_finalize_moderation_extension(x) then raise exception 'moderation extension retry failed'; end if;
 if (select count(*) from public.aluna_moderation_extensions where report_id=r and notified_at is not null)<>1 then raise exception 'extension duplicate'; end if;
end $$;
update public.aluna_community_reports set reporter_id=null where reporter_id='22222222-2222-4222-8222-222222222222';
do $$ begin
 if exists(select 1 from public.aluna_moderation_responses) or exists(select 1 from public.aluna_moderation_extensions) or exists(select 1 from public.direct_messages where body='Moderation response') then raise exception 'moderation correspondence retained after account scrub'; end if;
end $$;
update auth.users set deleted_at=now() where id='11111111-1111-4111-8111-111111111111';
do $$ begin
 if exists(select 1 from public.aluna_privacy_responses) or exists(select 1 from public.direct_messages where body='First response') then raise exception 'responses retained after deletion'; end if;
 if not exists(select 1 from public.aluna_privacy_requests where request_type='deletion' and user_id is null and requester_email='') then raise exception 'minimal audit missing'; end if;
end $$;
rollback;
SQL
