#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="aluna-pr54-retention-scheduler-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD=localtest postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do
  if docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
sleep 2
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema vault;
create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema net;
create table net.retention_test_requests(request_id bigint,url text,headers jsonb,body jsonb,timeout_milliseconds integer);
create table net._http_response(id bigint,status_code integer,error_msg text,content text);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
returns bigint language plpgsql as $$ begin
  insert into net.retention_test_requests values(4242,url,headers,body,timeout_milliseconds);
  insert into net._http_response values(4242,200,null,null);
  return 4242;
end $$;
SQL
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261218100000_pr54_retention_scheduler.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < tests/pr54/retention-scheduler.local.sql
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261218101000_pr54_retention_response_outcomes.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < tests/pr54/retention-response-outcomes.local.sql
node --test tests/pr54/retention-scheduler-worker.test.mjs
