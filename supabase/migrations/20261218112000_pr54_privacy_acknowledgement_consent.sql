-- Record affirmative Privacy consent separately from historical acknowledgements.
begin;

do $$
declare updated_count integer;
begin
update public.aluna_legal_documents
set body = replace(body,
  'Users accept the Terms of Service and Community Guidelines and acknowledge this Privacy Policy before creating an account. Acknowledgement is not consent to data processing.',
  'Users accept the Terms of Service and Community Guidelines before creating an account. Where Aluna asks you to acknowledge this Privacy Policy, the acknowledgement confirms that you have reviewed the applicable version of the Policy. Where Aluna also asks for your consent, your affirmative consent confirms that you agree to the processing of your personal data as described in this Privacy Policy.' || E'\n\n' || 'You may withdraw consent where processing is based on consent. Withdrawal does not affect the lawfulness of processing carried out before withdrawal and does not affect processing that Aluna is permitted or required to carry out on another lawful basis.')
where slug = 'privacy-policy' and version = '1.0'
  and body like '%Acknowledgement is not consent to data processing%';
get diagnostics updated_count = row_count;
  if updated_count <> 1 then raise exception 'Privacy Policy v1.0 section 2 correction was not applied'; end if;
end $$;

create table public.aluna_privacy_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null default 'privacy-policy' check (slug = 'privacy-policy'),
  version text not null,
  consented_at timestamptz not null default now(),
  primary key(user_id,slug,version),
  foreign key(slug,version) references public.aluna_legal_documents(slug,version)
);
alter table public.aluna_privacy_consents enable row level security;
revoke all on public.aluna_privacy_consents from public, anon, authenticated;
grant all on public.aluna_privacy_consents to service_role;
grant select on public.aluna_privacy_consents to authenticated;
create policy aluna_read_own_privacy_consents on public.aluna_privacy_consents
  for select to authenticated using (user_id = (select auth.uid()));

create function public.aluna_acknowledge_and_consent_privacy(p_version text)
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
  insert into public.aluna_privacy_consents(user_id,slug,version)
    values(auth.uid(),'privacy-policy',p_version) on conflict do nothing;
end;
$$;
revoke all on function public.aluna_acknowledge_and_consent_privacy(text) from public, anon, authenticated;
grant execute on function public.aluna_acknowledge_and_consent_privacy(text) to authenticated;

create or replace function public.aluna_has_pending_legal_acceptance()
returns boolean language sql stable security definer set search_path = '' as $$
  select
    exists (
      select 1 from public.aluna_legal_documents d
      where d.slug = 'privacy-policy' and d.is_current and d.published_at <= now()
        and not exists (
          select 1 from public.aluna_privacy_consents c
          where c.user_id = auth.uid() and c.slug = d.slug and c.version = d.version
        )
    )
    or exists (
      select 1 from public.aluna_legal_documents d
      where d.slug in ('terms-of-service', 'community-guidelines')
        and d.is_current and d.required_from <= now()
        and not exists (
          select 1 from public.aluna_legal_acceptances a
          where a.user_id = auth.uid() and a.slug = d.slug and a.version = d.version
        )
    )
$$;
revoke all on function public.aluna_has_pending_legal_acceptance() from public, anon, authenticated;
grant execute on function public.aluna_has_pending_legal_acceptance() to authenticated;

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
      '/rpc/aluna_accept_legal_documents','/rpc/aluna_acknowledge_and_consent_privacy')
    or (request_method in ('GET','HEAD') and request_path in
      ('/aluna_legal_documents','/aluna_legal_acceptances','/aluna_legal_acknowledgements',
       '/aluna_privacy_consents',
       '/aluna_my_privacy_requests','/profiles'))
  ), false) then
    raise exception 'Current Aluna legal actions are required' using errcode = '42501';
  end if;
end;
$$;

-- Account deletion scrubs consent records alongside legal acknowledgements.
create function public.aluna_scrub_deleted_privacy_consents()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    delete from public.aluna_privacy_consents where user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_scrub_deleted_privacy_consents() from public, anon, authenticated;
create trigger aluna_scrub_deleted_privacy_consents after update of deleted_at on auth.users
  for each row execute function public.aluna_scrub_deleted_privacy_consents();

commit;
