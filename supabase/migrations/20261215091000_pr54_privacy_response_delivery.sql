begin;

create table public.aluna_privacy_responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.aluna_privacy_requests(id) on delete cascade,
  administrator_id uuid references auth.users(id) on delete set null,
  body text not null check (length(body) between 1 and 8000),
  kind text not null default 'response' check(kind in ('response','extension')),
  extension_months smallint check(extension_months between 1 and 2),
  extension_reason text check(length(extension_reason)<=500),
  extension_deadline timestamptz,
  created_at timestamptz not null default now(),
  message_id uuid unique references public.direct_messages(id) on delete set null,
  notification_id uuid unique references public.notifications(id) on delete set null,
  message_delivered_at timestamptz,
  notification_created_at timestamptz,
  delivered_at timestamptz,
  delivery_status text not null default 'pending' check (delivery_status in ('pending','delivered','email','failed')),
  check ((kind='extension') = (extension_months is not null and extension_deadline is not null and extension_reason is not null))
);
create index aluna_privacy_responses_request_time on public.aluna_privacy_responses(request_id,created_at,id);
alter table public.aluna_privacy_responses enable row level security;
revoke all on public.aluna_privacy_responses from public, anon, authenticated;
grant all on public.aluna_privacy_responses to service_role;

-- A dedicated existing-system organization actor identifies official messages.
create table public.aluna_privacy_sender (
  singleton boolean primary key default true check(singleton),
  organization_id uuid not null unique references public.organizations(id)
);
alter table public.aluna_privacy_sender enable row level security;
revoke all on public.aluna_privacy_sender from public, anon, authenticated;
grant select on public.aluna_privacy_sender to service_role;
with official as (
  insert into public.organizations(name,organization_type,description)
  values('Aluna Privacy Support','ngo','Official privacy request correspondence')
  returning id
) insert into public.aluna_privacy_sender(singleton,organization_id)
  select true,id from official;

create function public.aluna_record_privacy_response(p_request uuid, p_administrator uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_body is null or length(btrim(p_body)) not between 1 and 8000 then
    raise exception 'Invalid response' using errcode='22023';
  end if;
  perform 1 from public.aluna_privacy_requests where id=p_request
    and verification_status in ('authenticated','email_verified','manual_verified') for update;
  if not found then raise exception 'Verified request required' using errcode='42501'; end if;
  insert into public.aluna_privacy_responses(request_id,administrator_id,body)
    values(p_request,p_administrator,btrim(p_body)) returning id into v_id;
  update public.aluna_privacy_requests set public_response=btrim(p_body),last_actor_id=p_administrator
    where id=p_request;
  return v_id;
end;
$$;
revoke all on function public.aluna_record_privacy_response(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.aluna_record_privacy_response(uuid,uuid,text) to service_role;

create function public.aluna_deliver_privacy_response(p_response uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_response public.aluna_privacy_responses%rowtype;
  v_user uuid;
  v_sender uuid;
  v_recipient uuid;
  v_conversation uuid;
  v_message uuid;
  v_notification uuid;
  v_part integer;
  v_parts integer;
begin
  select * into v_response from public.aluna_privacy_responses where id=p_response for update;
  if not found then return false; end if;
  if v_response.message_id is not null and v_response.notification_id is not null then return true; end if;
  select r.user_id into v_user from public.aluna_privacy_requests r
    where r.id=v_response.request_id and r.verification_status in ('authenticated','email_verified','manual_verified');
  if v_user is null then return false; end if;
  select a.id into v_sender from public.aluna_privacy_sender s
    join public.actors a on a.organization_id=s.organization_id where s.singleton;
  select id into v_recipient from public.actors where profile_id=v_user;
  if v_sender is null or v_recipient is null or v_sender=v_recipient then return false; end if;
  insert into public.conversations(actor_a,actor_b)
    values(least(v_sender,v_recipient),greatest(v_sender,v_recipient))
    on conflict(actor_a,actor_b) do nothing;
  select id into v_conversation from public.conversations
    where actor_a=least(v_sender,v_recipient) and actor_b=greatest(v_sender,v_recipient);
  if v_response.message_id is null then
    v_parts := ceil(length(v_response.body)::numeric / 3900)::integer;
    for v_part in 1..v_parts loop
      insert into public.direct_messages(conversation_id,sender_actor_id,body)
        values(v_conversation,v_sender,
          case when v_parts = 1 then v_response.body
               else format('Privacy response %s — part %s/%s\n\n%s',
                 p_response,v_part,v_parts,substring(v_response.body from (v_part-1)*3900+1 for 3900)) end)
        returning id into v_message;
      if v_part = 1 then
        update public.aluna_privacy_responses set message_id=v_message,message_delivered_at=now()
          where id=p_response;
      end if;
    end loop;
  end if;
  if v_response.notification_id is null then
    insert into public.notifications(recipient_actor_id,sender_actor_id,kind,target_id)
      values(v_recipient,v_sender,'message',v_conversation) returning id into v_notification;
    update public.aluna_privacy_responses set notification_id=v_notification,
      notification_created_at=now(),delivery_status='delivered',delivered_at=now()
      where id=p_response;
  end if;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(v_response.request_id,v_response.administrator_id,'response_sent','Private message and notification delivered');
  return true;
end;
$$;
revoke all on function public.aluna_deliver_privacy_response(uuid) from public,anon,authenticated;
grant execute on function public.aluna_deliver_privacy_response(uuid) to service_role;

-- Remove sensitive response history before the existing account scrub trigger runs.
create function public.aluna_scrub_deleted_privacy_responses()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_recipient uuid; v_sender uuid;
begin
  if new.deleted_at is not null and old.deleted_at is null then
    select id into v_recipient from public.actors where profile_id=old.id;
    select a.id into v_sender from public.aluna_privacy_sender s join public.actors a on a.organization_id=s.organization_id where s.singleton;
    if v_recipient is not null and v_sender is not null then
      delete from public.notifications where recipient_actor_id=v_recipient and sender_actor_id=v_sender;
      delete from public.direct_messages m using public.conversations c
        where m.conversation_id=c.id and m.sender_actor_id=v_sender
          and c.actor_a=least(v_sender,v_recipient) and c.actor_b=greatest(v_sender,v_recipient);
    end if;
    delete from public.aluna_privacy_responses x using public.aluna_privacy_requests r
      where x.request_id=r.id and (r.user_id=old.id or lower(r.requester_email)=lower(old.email));
  end if;
  return new;
end;
$$;
revoke all on function public.aluna_scrub_deleted_privacy_responses() from public,anon,authenticated;
create trigger aluna_scrub_deleted_privacy_responses before update of deleted_at on auth.users
  for each row execute function public.aluna_scrub_deleted_privacy_responses();

commit;
