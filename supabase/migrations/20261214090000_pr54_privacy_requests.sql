begin;

-- PR54 privacy requests share one register. Only the service role writes it;
-- authenticated members can read their own public fields through a view.
create table public.aluna_privacy_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  parent_request_id uuid references public.aluna_privacy_requests(id) on delete set null,
  requester_email text not null check (requester_email = '' or length(requester_email) between 3 and 254),
  requester_name text check (requester_name is null or length(requester_name) <= 160),
  request_type text not null check (request_type in (
    'access','correction','erasure','restriction','objection','portability',
    'consent','human_review','support','complaint','question','follow_up','deletion'
  )),
  details text not null default '' check (length(details) <= 4000),
  export_scope text[] not null default '{}'::text[],
  status text not null default 'new' check (status in
    ('new','under_review','awaiting_verification','prepared','completed','denied')),
  verification_status text not null default 'pending' check (verification_status in
    ('pending','authenticated','email_verified','manual_pending','manual_verified','failed')),
  submitted_at timestamptz not null default now(),
  deadline_at timestamptz not null default (now() + interval '1 month'),
  extension_months smallint not null default 0 check (extension_months between 0 and 2),
  extension_reason text,
  extension_notified_at timestamptz,
  assigned_admin uuid references auth.users(id) on delete set null,
  last_actor_id uuid references auth.users(id) on delete set null,
  internal_notes text not null default '' check (length(internal_notes) <= 8000),
  public_response text not null default '' check (length(public_response) <= 8000),
  completed_at timestamptz,
  download_token_hash text unique check (download_token_hash is null or download_token_hash ~ '^[0-9a-f]{64}$'),
  download_expires_at timestamptz,
  download_consumed_at timestamptz,
  check (extension_months = 0 or (extension_reason is not null and extension_notified_at is not null)),
  check (download_token_hash is null or request_type in ('access','portability'))
);
create index aluna_privacy_requests_user_time on public.aluna_privacy_requests(user_id,submitted_at desc);
create index aluna_privacy_requests_status_deadline on public.aluna_privacy_requests(status,deadline_at);
create index aluna_privacy_requests_email_time on public.aluna_privacy_requests(lower(requester_email),submitted_at desc);

create table public.aluna_privacy_request_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.aluna_privacy_requests(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in (
    'submitted','verification_sent','verification_failed','email_verified',
    'manual_verified','verification_rejected','assigned','status_changed',
    'extension_notified','response_sent','response_failed','export_issued',
    'export_downloaded','export_expired'
  )),
  occurred_at timestamptz not null default now(),
  summary text not null default '' check (length(summary) <= 500)
);
create index aluna_privacy_events_request_time on public.aluna_privacy_request_events(request_id,occurred_at,id);

create function public.aluna_log_privacy_request_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.aluna_privacy_request_events(request_id,actor_id,event_type)
      values(new.id,new.last_actor_id,'submitted');
  elsif new.status is distinct from old.status
     or new.verification_status is distinct from old.verification_status
     or new.assigned_admin is distinct from old.assigned_admin
     or new.public_response is distinct from old.public_response
     or new.deadline_at is distinct from old.deadline_at then
    insert into public.aluna_privacy_request_events(request_id,actor_id,event_type)
      values(new.id,new.last_actor_id,
        case when new.verification_status is distinct from old.verification_status then 'status_changed'
             when new.assigned_admin is distinct from old.assigned_admin then 'assigned'
             when new.public_response is distinct from old.public_response then 'status_changed'
             else 'status_changed' end);
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_log_privacy_request_change() from public, anon, authenticated;
create trigger aluna_log_privacy_request_change after insert or update on public.aluna_privacy_requests
  for each row execute function public.aluna_log_privacy_request_change();

create table public.aluna_privacy_verification_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  request_id uuid not null references public.aluna_privacy_requests(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index aluna_privacy_verification_request on public.aluna_privacy_verification_tokens(request_id);

create table public.aluna_legal_acknowledgements (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null default 'privacy-policy' check (slug = 'privacy-policy'),
  version text not null,
  acknowledged_at timestamptz not null default now(),
  primary key(user_id,slug,version),
  foreign key(slug,version) references public.aluna_legal_documents(slug,version)
);

alter table public.aluna_privacy_requests enable row level security;
alter table public.aluna_privacy_request_events enable row level security;
alter table public.aluna_privacy_verification_tokens enable row level security;
alter table public.aluna_legal_acknowledgements enable row level security;
revoke all on public.aluna_privacy_requests, public.aluna_privacy_request_events,
  public.aluna_privacy_verification_tokens, public.aluna_legal_acknowledgements from public, anon, authenticated;
grant all on public.aluna_privacy_requests, public.aluna_privacy_request_events,
  public.aluna_privacy_verification_tokens, public.aluna_legal_acknowledgements to service_role;
grant usage, select on sequence public.aluna_privacy_request_events_id_seq to service_role;
grant select on public.aluna_privacy_requests, public.aluna_legal_acknowledgements to authenticated;
create policy aluna_read_own_privacy_requests on public.aluna_privacy_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy aluna_read_own_privacy_acknowledgements on public.aluna_legal_acknowledgements
  for select to authenticated using (user_id = (select auth.uid()));

-- Do not expose administrator notes, requester email or verification secrets in
-- the member API even when the member owns the request.
revoke select on public.aluna_privacy_requests from authenticated;
create view public.aluna_my_privacy_requests with (security_invoker = true) as
  select id,request_type,details,export_scope,status,verification_status,
    submitted_at,deadline_at,extension_months,extension_notified_at,
    public_response,completed_at,download_expires_at,download_consumed_at
  from public.aluna_privacy_requests;
grant select on public.aluna_my_privacy_requests to authenticated;
grant select (id,user_id,request_type,details,export_scope,status,verification_status,
  submitted_at,deadline_at,extension_months,extension_notified_at,
  public_response,completed_at,download_expires_at,download_consumed_at)
  on public.aluna_privacy_requests to authenticated;

create function public.aluna_acknowledge_privacy(p_version text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.aluna_is_active_account() then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  perform 1 from public.aluna_legal_documents
    where slug = 'privacy-policy' and version = p_version
      and is_current and published_at <= now() for share;
  if not found then raise exception 'Current Privacy Policy version required' using errcode = '22023'; end if;
  insert into public.aluna_legal_acknowledgements(user_id,slug,version)
    values(auth.uid(),'privacy-policy',p_version) on conflict do nothing;
end;
$$;
revoke all on function public.aluna_acknowledge_privacy(text) from public, anon, authenticated;
grant execute on function public.aluna_acknowledge_privacy(text) to authenticated;

-- Consume the email proof atomically. The raw link secret never enters this
-- database; its digest can authorize exactly one transition.
create function public.aluna_consume_privacy_verification(p_hash text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_request uuid; v_email text; v_user uuid;
begin
  update public.aluna_privacy_verification_tokens set consumed_at = now()
    where token_hash = p_hash and consumed_at is null and expires_at > now()
    returning request_id into v_request;
  if v_request is null then return null; end if;
  select requester_email into v_email from public.aluna_privacy_requests where id = v_request;
  select id into v_user from auth.users where lower(email) = lower(v_email)
    and deleted_at is null limit 1;
  update public.aluna_privacy_requests set
    user_id = v_user,
    verification_status = case when v_user is null then 'manual_pending' else 'email_verified' end,
    status = case when v_user is null then 'awaiting_verification' else 'new' end
    where id = v_request and verification_status = 'pending';
  insert into public.aluna_privacy_request_events(request_id,event_type)
    values(v_request,'email_verified');
  return v_request;
end;
$$;
revoke all on function public.aluna_consume_privacy_verification(text) from public, anon, authenticated;
grant execute on function public.aluna_consume_privacy_verification(text) to service_role;

create function public.aluna_consume_privacy_download(p_request uuid, p_hash text, p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  update public.aluna_privacy_requests set download_consumed_at = now()
    where id = p_request and user_id = p_user and status = 'prepared'
      and verification_status in ('authenticated','email_verified','manual_verified')
      and download_token_hash = p_hash and download_consumed_at is null
      and download_expires_at > now()
    returning id into v_id;
  if v_id is null then return false; end if;
  insert into public.aluna_privacy_request_events(request_id,event_type)
    values(v_id,'export_downloaded');
  return true;
end;
$$;
revoke all on function public.aluna_consume_privacy_download(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.aluna_consume_privacy_download(uuid,text,uuid) to service_role;

-- The existing pre-request guard continues to protect ordinary application
-- data. Only the narrow privacy and legal endpoints remain available while
-- current Terms or Guidelines are pending.
create or replace function public.aluna_require_active_data_api_session()
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  request_path text := current_setting('request.path', true);
  request_method text := current_setting('request.method', true);
begin
  if auth.jwt()->>'role' is distinct from 'authenticated' then return; end if;
  if not public.aluna_is_active_account() then
    raise exception 'Aluna account or session unavailable' using errcode = '42501';
  end if;
  if public.aluna_has_pending_legal_acceptance() and not coalesce((
    request_path in ('/rpc/aluna_has_pending_legal_acceptance',
      '/rpc/aluna_accept_legal_documents','/rpc/aluna_acknowledge_privacy')
    or (request_method in ('GET','HEAD') and request_path in
      ('/aluna_legal_documents','/aluna_legal_acceptances','/aluna_legal_acknowledgements',
       '/aluna_my_privacy_requests','/profiles'))
  ), false) then
    raise exception 'Current Aluna terms and guidelines require acceptance' using errcode = '42501';
  end if;
end;
$$;

-- Account deletion scrubs request details while retaining the minimum audit
-- timeline. Existing deletion and finalization functions remain unchanged.
create function public.aluna_scrub_deleted_privacy_requests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.aluna_privacy_verification_tokens t using public.aluna_privacy_requests r
      where t.request_id = r.id and (r.user_id = new.id or
        (old.email is not null and lower(r.requester_email) = lower(old.email)));
    update public.aluna_privacy_requests set user_id = null, requester_email = '',
      requester_name = null, details = '', internal_notes = '', public_response = '',
      download_token_hash = null, download_expires_at = null,
      last_actor_id = case when last_actor_id = new.id then null else last_actor_id end,
      assigned_admin = case when assigned_admin = new.id then null else assigned_admin end
    where user_id = new.id or
      (old.email is not null and lower(requester_email) = lower(old.email));
    delete from public.aluna_legal_acknowledgements where user_id = new.id;
    update public.aluna_privacy_request_events set actor_id = null where actor_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_scrub_deleted_privacy_requests() from public, anon, authenticated;
create trigger aluna_scrub_deleted_privacy_requests after update of deleted_at on auth.users
  for each row execute function public.aluna_scrub_deleted_privacy_requests();

commit;
