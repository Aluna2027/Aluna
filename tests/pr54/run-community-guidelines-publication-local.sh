#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
container="aluna-pr54-guidelines-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD=localtest ghcr.io/supabase/postgres:17.11.0.004 >/dev/null
for _ in $(seq 1 30); do docker exec "$container" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done
docker exec "$container" psql -U postgres -v ON_ERROR_STOP=1 -c "create database guidelines_test template template0" >/dev/null
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
create schema auth;
create table auth.users(id uuid primary key, deleted_at timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select '{"role":"authenticated"}'::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function public.aluna_is_active_account() returns boolean language sql stable as $$ select auth.uid() is not null $$;
create table public.aluna_legal_documents (
  slug text not null, version text not null, body text not null,
  published_at timestamptz not null default now(), is_current boolean not null default false,
  required_from timestamptz, primary key(slug,version)
);
create unique index aluna_one_current_legal_document on public.aluna_legal_documents(slug) where is_current;
create table public.aluna_legal_acknowledgements(user_id uuid,slug text,version text,acknowledged_at timestamptz default now(),primary key(user_id,slug,version));
create table public.aluna_legal_acceptances (
  user_id uuid not null, slug text not null, version text not null,
  accepted_at timestamptz not null default now(), primary key(user_id,slug,version)
);
insert into public.aluna_legal_documents(slug,version,body,published_at,is_current,required_from)
values ('community-guidelines','PR54-TEST-GUIDELINES-001','Temporary guidelines draft',now()-interval '1 day',true,now()-interval '1 day');
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
SQL
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 < supabase/migrations/20261218110000_pr54_privacy_policy_v1.sql >/dev/null
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 < supabase/migrations/20261218111000_pr54_terms_of_service_v1.sql >/dev/null
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 < supabase/migrations/20261218112000_pr54_privacy_acknowledgement_consent.sql >/dev/null
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 >/dev/null <<'SQL'
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.aluna_acknowledge_and_consent_privacy('1.0');
insert into public.aluna_legal_acceptances(user_id,slug,version) values
('11111111-1111-4111-8111-111111111111','terms-of-service','1.0'),
('11111111-1111-4111-8111-111111111111','community-guidelines','PR54-TEST-GUIDELINES-001');
SQL
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 < supabase/migrations/20261218113000_pr54_community_guidelines_v1.sql >/dev/null
docker exec -i "$container" psql -U postgres -d guidelines_test -v ON_ERROR_STOP=1 <<'SQL'
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
do $$ begin
  if not public.aluna_has_pending_legal_acceptance() then raise exception 'Temporary acceptance incorrectly satisfied v1.0 gate'; end if;
  if (select count(*) from public.aluna_legal_acceptances where slug='community-guidelines' and version like 'PR54-TEST-%') <> 1 then raise exception 'Historical acceptance lost'; end if;
  if (select count(*) from public.aluna_legal_documents where slug='community-guidelines' and version='1.0' and is_current and required_from <= now()) <> 1 then raise exception 'Guidelines v1.0 not current'; end if;
end $$;
insert into public.aluna_legal_acceptances(user_id,slug,version) values ('11111111-1111-4111-8111-111111111111','community-guidelines','1.0');
do $$ begin
  if public.aluna_has_pending_legal_acceptance() then raise exception 'Current Community acceptance did not satisfy gate'; end if;
  if (select count(*) from public.aluna_legal_acceptances where slug='terms-of-service' and version='1.0') <> 1 then raise exception 'Terms acceptance changed'; end if;
  if (select count(*) from public.aluna_privacy_consents where slug='privacy-policy' and version='1.0') <> 1 then raise exception 'Privacy consent changed'; end if;
end $$;
select 'PASS: historical Community acceptance gated; final v1.0 acceptance satisfies gate' as result;
SQL
