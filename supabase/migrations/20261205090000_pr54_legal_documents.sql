begin;

create table public.aluna_legal_documents (
  slug text not null check (slug in ('privacy-policy', 'terms-of-service', 'community-guidelines')),
  version text not null check (length(version) between 1 and 80),
  body text not null check (length(btrim(body)) > 0),
  published_at timestamptz not null default now(),
  is_current boolean not null default false,
  required_from timestamptz,
  primary key (slug, version),
  check (required_from is null or (slug <> 'privacy-policy' and required_from >= published_at))
);

create unique index aluna_one_current_legal_document
  on public.aluna_legal_documents (slug) where is_current;

create table public.aluna_legal_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null check (slug in ('terms-of-service', 'community-guidelines')),
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, slug, version),
  foreign key (slug, version) references public.aluna_legal_documents (slug, version)
);

alter table public.aluna_legal_documents enable row level security;
alter table public.aluna_legal_acceptances enable row level security;
revoke all on public.aluna_legal_documents, public.aluna_legal_acceptances from public, anon, authenticated;
grant select on public.aluna_legal_documents to anon, authenticated;
grant select on public.aluna_legal_acceptances to authenticated;
create policy aluna_read_published_legal_documents on public.aluna_legal_documents
  for select to anon, authenticated using (published_at <= now());
create policy aluna_read_own_legal_acceptances on public.aluna_legal_acceptances
  for select to authenticated using (user_id = (select auth.uid()));

create function public.aluna_accept_legal_documents(p_versions jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  document record;
begin
  if auth.uid() is null or not public.aluna_is_active_account() then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_versions), '') <> 'object'
    or p_versions - array['terms-of-service', 'community-guidelines'] <> '{}'::jsonb then
    raise exception 'Invalid document selection' using errcode = '22023';
  end if;

  for document in select key as slug, value as version from jsonb_each_text(p_versions) order by key
  loop
    perform 1 from public.aluna_legal_documents
    where slug = document.slug and version = document.version and is_current and published_at <= now()
    for share;
    if not found then
      raise exception 'Document version is no longer available for acceptance' using errcode = '22023';
    end if;
    insert into public.aluna_legal_acceptances (user_id, slug, version)
    values (auth.uid(), document.slug, document.version)
    on conflict do nothing;
  end loop;
end;
$$;
revoke all on function public.aluna_accept_legal_documents(jsonb) from public, anon, authenticated;
grant execute on function public.aluna_accept_legal_documents(jsonb) to authenticated;

commit;
