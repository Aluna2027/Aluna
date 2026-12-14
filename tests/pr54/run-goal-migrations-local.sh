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
create table public.aluna_legal_documents(slug text,version text,body text,published_at timestamptz default now(),is_current boolean,primary key(slug,version));
create function public.aluna_is_active_account() returns boolean language sql stable as $$ select true $$;
create function public.aluna_has_pending_legal_acceptance() returns boolean language sql stable as $$ select false $$;
create type public.organization_type as enum('ngo','company','university');
create table public.organizations(id uuid primary key default gen_random_uuid(),name text,organization_type public.organization_type,description text);
create table public.actors(id uuid primary key default gen_random_uuid(),organization_id uuid unique references public.organizations(id),profile_id uuid unique references auth.users(id));
create function public.make_actor() returns trigger language plpgsql as $$ begin insert into public.actors(organization_id) values(new.id);return new;end $$;
create trigger make_actor after insert on public.organizations for each row execute function public.make_actor();
create table public.conversations(id uuid primary key default gen_random_uuid(),actor_a uuid references public.actors(id),actor_b uuid references public.actors(id),unique(actor_a,actor_b));
create table public.direct_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid references public.conversations(id),sender_actor_id uuid references public.actors(id),body text);
create table public.notifications(id uuid primary key default gen_random_uuid(),recipient_actor_id uuid references public.actors(id),sender_actor_id uuid references public.actors(id),kind text,target_id uuid);
create table public.profiles(id uuid primary key references auth.users(id));
create table public.posts(id uuid primary key,actor_id uuid,body text);
create table public.comments(id uuid primary key,actor_id uuid,post_id uuid,body text);
create function public.aluna_can_see_profile(uuid) returns boolean language sql as $$select true$$;
create function public.can_view_post(uuid) returns boolean language sql as $$select true$$;
create function public.can_act_as(uuid) returns boolean language sql as $$select false$$;
create function public.aluna_can_see_actor(uuid) returns boolean language sql as $$select true$$;
create function public.aluna_content_hidden(text,uuid) returns boolean language sql as $$select false$$;
create table public.aluna_community_reports(id uuid primary key default gen_random_uuid(),reporter_id uuid,target_kind text,target_id uuid,target_profile_id uuid,category text,explanation text,evidence_text text,status text default 'pending');
create unique index aluna_report_once_per_active_case on public.aluna_community_reports(reporter_id,target_kind,target_id) where status in('pending','under_review');
SQL
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261214090000_pr54_privacy_requests.sql >/dev/null
for file in supabase/migrations/2026121509*.sql; do docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < "$file" >/dev/null; echo "PASS $file"; done
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
begin;
insert into auth.users(id,email) values ('11111111-1111-4111-8111-111111111111','synthetic@example.test');
insert into public.actors(profile_id) values ('11111111-1111-4111-8111-111111111111');
insert into public.aluna_privacy_requests(user_id,requester_email,request_type,verification_status)
 values('11111111-1111-4111-8111-111111111111','synthetic@example.test','access','authenticated');
do $$ declare req uuid; resp uuid; begin
 select id into req from public.aluna_privacy_requests limit 1;
 resp:=public.aluna_record_privacy_response(req,'11111111-1111-4111-8111-111111111111','First response');
 if not public.aluna_deliver_privacy_response(resp) then raise exception 'delivery failed'; end if;
 if not public.aluna_deliver_privacy_response(resp) then raise exception 'repeat delivery failed'; end if;
 if (select count(*) from public.direct_messages)<>1 or (select count(*) from public.notifications)<>1 then raise exception 'duplicate delivery'; end if;
end $$;
update auth.users set deleted_at=now() where id='11111111-1111-4111-8111-111111111111';
do $$ begin
 if exists(select 1 from public.aluna_privacy_responses) then raise exception 'responses retained after deletion'; end if;
 if not exists(select 1 from public.aluna_privacy_requests where request_type='deletion' and user_id is null and requester_email='') then raise exception 'minimal audit missing'; end if;
end $$;
rollback;
SQL
