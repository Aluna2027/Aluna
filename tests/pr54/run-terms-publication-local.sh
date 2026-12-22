#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="aluna-pr54-terms-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD=localtest postgres:16-alpine >/dev/null
for _ in $(seq 1 30); do docker exec "$container" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.aluna_legal_documents (
  slug text not null,
  version text not null,
  body text not null,
  published_at timestamptz not null default now(),
  is_current boolean not null default false,
  required_from timestamptz,
  primary key(slug,version)
);
create unique index aluna_one_current_legal_document on public.aluna_legal_documents(slug) where is_current;
create table public.aluna_legal_acknowledgements (
  user_id uuid not null,
  slug text not null,
  version text not null,
  acknowledged_at timestamptz not null default now(),
  primary key(user_id,slug,version)
);
create table public.aluna_legal_acceptances (
  user_id uuid not null,
  slug text not null,
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key(user_id,slug,version)
);
insert into public.aluna_legal_documents(slug,version,body,published_at,is_current,required_from)
values
  ('privacy-policy','PR54-TEST-PRIVACY-001','Temporary privacy draft',now()-interval '1 day',true,null),
  ('terms-of-service','PR54-TEST-TERMS-001','Temporary terms draft',now()-interval '1 day',true,now()-interval '1 day'),
  ('community-guidelines','PR54-TEST-GUIDELINES-001','Temporary guidelines draft',now()-interval '1 day',true,now()-interval '1 day');
SQL
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261218110000_pr54_privacy_policy_v1.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < supabase/migrations/20261218111000_pr54_terms_of_service_v1.sql >/dev/null
docker exec -i "$container" psql -U postgres -v ON_ERROR_STOP=1 < tests/pr54/terms-publication.local.sql
