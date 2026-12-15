#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="aluna-pr54-retention-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD=localtest postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do
  if docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
# The official image briefly starts a bootstrap server before its final
# postmaster; wait for the latter rather than racing that restart.
sleep 2
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,deleted_at timestamptz,banned_until timestamptz);
create table public.aluna_super_admins(profile_id uuid primary key references auth.users(id));
create table public.aluna_privacy_requests(id uuid primary key,status text,completed_at timestamptz,
  request_type text,verification_status text,user_id uuid,requester_email text,requester_name text,
  details text,internal_notes text,public_response text,download_token_hash text,download_expires_at timestamptz,
  download_consumed_at timestamptz,last_actor_id uuid,assigned_admin uuid);
create table public.aluna_community_reports(id uuid primary key,status text,reporter_id uuid,explanation text,
  internal_notes text,latest_response text,extension_reason text,extension_notified_at timestamptz);
create table public.aluna_community_moderation_events(id bigint generated always as identity primary key,
  report_id uuid,action text,occurred_at timestamptz);
create table public.aluna_privacy_responses(id uuid primary key,request_id uuid,delivery_status text);
create table public.aluna_privacy_request_events(id bigint generated always as identity primary key,
  request_id uuid,actor_id uuid,event_type text,summary text);
create table public.actors(id uuid primary key,profile_id uuid,organization_id uuid);
create table public.aluna_privacy_sender(singleton boolean,organization_id uuid);
create table public.aluna_moderation_sender(singleton boolean,organization_id uuid);
create table public.notifications(recipient_actor_id uuid,sender_actor_id uuid);
create table public.conversations(id uuid,actor_a uuid,actor_b uuid);
create table public.direct_messages(conversation_id uuid,sender_actor_id uuid);
create table public.aluna_privacy_verification_tokens(request_id uuid);
create table public.aluna_legal_acknowledgements(user_id uuid);
create table public.aluna_moderation_extensions(report_id uuid);
create table public.aluna_moderation_responses(report_id uuid);
insert into auth.users(id,email) values ('11111111-1111-4111-8111-111111111111','admin@example.test'),('22222222-2222-4222-8222-222222222222','member@example.test');
insert into public.aluna_super_admins values ('11111111-1111-4111-8111-111111111111');
insert into public.aluna_privacy_requests(id,status,completed_at,request_type,verification_status)
 values ('33333333-3333-4333-8333-333333333333','completed',now()-interval '13 months','access','manual_verified');
insert into public.aluna_privacy_requests(id,status,request_type,verification_status,user_id)
 values ('55555555-5555-4555-8555-555555555555','prepared','access','authenticated','22222222-2222-4222-8222-222222222222');
insert into public.aluna_privacy_responses values('66666666-6666-4666-8666-666666666666','55555555-5555-4555-8555-555555555555','delivered');
insert into public.aluna_community_reports values ('44444444-4444-4444-8444-444444444444','resolved');
insert into public.aluna_community_moderation_events(report_id,action,occurred_at)
 values('44444444-4444-4444-8444-444444444444','resolved',now()-interval '25 months');
grant select on public.aluna_privacy_requests,public.aluna_community_reports,
  public.aluna_community_moderation_events to service_role;
SQL
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261215220000_pr54_retention_administration.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261215221000_pr54_disclosure_decisions.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261215222000_pr54_retention_hold_race_guard.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < tests/pr54/retention.local.sql
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < tests/pr54/disclosure.local.sql
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < tests/pr54/retention-deletion.local.sql
# A direct delete that already holds the case row must finish before hold
# creation. The hold RPC must then fail, leaving no orphan hold or audit.
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
insert into public.aluna_privacy_requests(id,status,request_type,verification_status,requester_email)
 values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','completed','access','authenticated','race@example.test');
SQL
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL' &
begin;
select id from public.aluna_privacy_requests
 where id='dddddddd-dddd-4ddd-8ddd-dddddddddddd' for update;
select pg_sleep(2);
delete from public.aluna_privacy_requests where id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';
commit;
SQL
deleter=$!
sleep 1
race_error=$(mktemp)
if docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null 2>"$race_error" <<'SQL'
select public.aluna_manage_retention_hold('create','11111111-1111-4111-8111-111111111111',
 'B14','dddddddd-dddd-4ddd-8ddd-dddddddddddd',
 'Documented evidence preservation reason','Release after case review',now()+interval '1 month');
SQL
then
  echo 'FAIL: concurrent deletion allowed orphan hold' >&2
  exit 1
fi
if ! grep -q 'Record unavailable or already scrubbed' "$race_error"; then
  echo 'FAIL: hold failed for an unexpected reason' >&2
  cat "$race_error" >&2
  exit 1
fi
rm -f "$race_error"
wait "$deleter"
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
  if exists (select 1 from public.aluna_retention_holds where record_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd')
    or exists (select 1 from public.aluna_retention_audit where record_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd')
    or exists (select 1 from public.aluna_privacy_requests where id='dddddddd-dddd-4ddd-8ddd-dddddddddddd')
  then raise exception 'concurrent deletion parity failed'; end if;
end $$;
SQL
echo 'PASS concurrent delete prevents orphan retention hold'
