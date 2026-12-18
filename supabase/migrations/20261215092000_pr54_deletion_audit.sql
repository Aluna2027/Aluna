begin;

-- The existing deletion RPC updates auth.users.deleted_at. Record only an
-- unlinked completion event after the existing scrub has removed personal data.
create function public.aluna_record_account_deletion_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_request uuid;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    insert into public.aluna_privacy_requests(
      user_id,requester_email,requester_name,request_type,details,
      status,verification_status,submitted_at,deadline_at,completed_at,
      internal_notes,public_response
    ) values (
      null,'',null,'deletion','',
      'completed','authenticated',new.deleted_at,new.deleted_at,new.deleted_at,
      '','Account deletion completed.'
    ) returning id into v_request;
    insert into public.aluna_privacy_request_events(request_id,event_type,summary)
      values(v_request,'status_changed','Account deletion completed; personal identifiers removed');
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_record_account_deletion_audit() from public,anon,authenticated;
create trigger zz_aluna_record_account_deletion_audit after update of deleted_at on auth.users
  for each row execute function public.aluna_record_account_deletion_audit();

commit;
