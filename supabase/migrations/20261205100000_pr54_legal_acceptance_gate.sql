begin;

create function public.aluna_has_pending_legal_acceptance()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.aluna_legal_documents d
    where d.is_current and d.required_from <= now()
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
    request_path in ('/rpc/aluna_has_pending_legal_acceptance', '/rpc/aluna_accept_legal_documents')
    or (request_method in ('GET','HEAD') and request_path in ('/aluna_legal_documents', '/aluna_legal_acceptances', '/profiles'))
  ), false) then
    raise exception 'Current Aluna terms and guidelines require acceptance' using errcode = '42501';
  end if;
end;
$$;

create policy "Aluna legal acceptance required for uploads" on storage.objects as restrictive
for insert to authenticated with check (not public.aluna_has_pending_legal_acceptance());
create policy "Aluna legal acceptance required for private media" on storage.objects as restrictive
for select to authenticated using (not public.aluna_has_pending_legal_acceptance());
create policy "Aluna legal acceptance required for notifications" on public.notifications as restrictive
for select to authenticated using (not public.aluna_has_pending_legal_acceptance());

commit;
