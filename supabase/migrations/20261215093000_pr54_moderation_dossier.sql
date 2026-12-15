begin;

alter table public.aluna_community_reports
  add column assigned_admin uuid references auth.users(id) on delete set null,
  add column internal_notes text not null default '' check (length(internal_notes)<=8000),
  add column deadline_at timestamptz,
  add column extension_reason text,
  add column extension_notified_at timestamptz,
  add column latest_response text not null default '' check (length(latest_response)<=8000);
create index aluna_moderation_deadline on public.aluna_community_reports(deadline_at,status);
create table public.aluna_moderation_policy (
  singleton boolean primary key default true check(singleton),
  treatment_days integer check(treatment_days between 1 and 365),
  urgent_hours integer check(urgent_hours between 1 and 168)
);
insert into public.aluna_moderation_policy(singleton,treatment_days,urgent_hours) values(true,null,null);
alter table public.aluna_moderation_policy enable row level security;
revoke all on public.aluna_moderation_policy from public,anon,authenticated;
grant select on public.aluna_moderation_policy to service_role;

create table public.aluna_moderation_dossier_events (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.aluna_community_reports(id),
  administrator_id uuid references auth.users(id) on delete set null,
  event_type text not null check(event_type in ('assigned','status','notes','extension','extension_delivered','extension_failed','response','response_delivered','response_failed')),
  summary text not null default '' check(length(summary)<=500),
  occurred_at timestamptz not null default now()
);
create index aluna_moderation_dossier_events_report on public.aluna_moderation_dossier_events(report_id,id);
alter table public.aluna_moderation_dossier_events enable row level security;
revoke all on public.aluna_moderation_dossier_events from public,anon,authenticated;
grant all on public.aluna_moderation_dossier_events to service_role;
grant usage,select on sequence public.aluna_moderation_dossier_events_id_seq to service_role;

create table public.aluna_moderation_responses (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.aluna_community_reports(id),
  administrator_id uuid references auth.users(id) on delete set null,
  body text not null check(length(body) between 1 and 8000),
  kind text not null default 'response' check(kind in ('response','extension')),
  created_at timestamptz not null default now(),
  message_id uuid unique references public.direct_messages(id) on delete set null,
  notification_id uuid unique references public.notifications(id) on delete set null,
  message_delivered_at timestamptz,
  notification_created_at timestamptz,
  delivery_status text not null default 'pending' check(delivery_status in ('pending','delivered','failed'))
);
create index aluna_moderation_responses_report on public.aluna_moderation_responses(report_id,created_at,id);
alter table public.aluna_moderation_responses enable row level security;
revoke all on public.aluna_moderation_responses from public,anon,authenticated;
grant all on public.aluna_moderation_responses to service_role;

create table public.aluna_moderation_sender (
  singleton boolean primary key default true check(singleton),
  organization_id uuid not null unique references public.organizations(id)
);
alter table public.aluna_moderation_sender enable row level security;
revoke all on public.aluna_moderation_sender from public,anon,authenticated;
grant select on public.aluna_moderation_sender to service_role;
with official as (
  insert into public.organizations(name,organization_type,description)
  values('Aluna Community Moderation','ngo','Official community moderation correspondence') returning id
) insert into public.aluna_moderation_sender(singleton,organization_id) select true,id from official;

create function public.aluna_record_moderation_response(p_report uuid,p_administrator uuid,p_body text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if p_body is null or length(btrim(p_body)) not between 1 and 8000 then raise exception 'Invalid response' using errcode='22023'; end if;
  perform 1 from public.aluna_community_reports where id=p_report and reporter_id is not null for update;
  if not found then raise exception 'Reporter unavailable' using errcode='42501'; end if;
  insert into public.aluna_moderation_responses(report_id,administrator_id,body) values(p_report,p_administrator,btrim(p_body)) returning id into v_id;
  update public.aluna_community_reports set latest_response=btrim(p_body) where id=p_report;
  insert into public.aluna_moderation_dossier_events(report_id,administrator_id,event_type,summary) values(p_report,p_administrator,'response','Response saved');
  return v_id;
end $$;
revoke all on function public.aluna_record_moderation_response(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.aluna_record_moderation_response(uuid,uuid,text) to service_role;

create function public.aluna_deliver_moderation_response(p_response uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_response public.aluna_moderation_responses%rowtype; v_report public.aluna_community_reports%rowtype;
  v_sender uuid; v_recipient uuid; v_conversation uuid; v_message uuid; v_notification uuid; v_part integer; v_parts integer;
begin
  select * into v_response from public.aluna_moderation_responses where id=p_response for update;
  if not found then return false; end if;
  if v_response.message_id is not null and v_response.notification_id is not null then return true; end if;
  select * into v_report from public.aluna_community_reports where id=v_response.report_id;
  if v_report.reporter_id is null then return false; end if;
  select a.id into v_sender from public.aluna_moderation_sender s join public.actors a on a.organization_id=s.organization_id where s.singleton;
  select id into v_recipient from public.actors where profile_id=v_report.reporter_id;
  if v_sender is null or v_recipient is null or v_sender=v_recipient then return false; end if;
  insert into public.conversations(actor_a,actor_b) values(least(v_sender,v_recipient),greatest(v_sender,v_recipient)) on conflict(actor_a,actor_b) do nothing;
  select id into v_conversation from public.conversations where actor_a=least(v_sender,v_recipient) and actor_b=greatest(v_sender,v_recipient);
  if v_response.message_id is null then
    v_parts:=ceil(length(v_response.body)::numeric/3900)::integer;
    for v_part in 1..v_parts loop
      insert into public.direct_messages(conversation_id,sender_actor_id,body) values(v_conversation,v_sender,
        case when v_parts=1 then v_response.body else format('Moderation response %s — part %s/%s\n\n%s',p_response,v_part,v_parts,substring(v_response.body from (v_part-1)*3900+1 for 3900)) end)
        returning id into v_message;
      if v_part=1 then update public.aluna_moderation_responses set message_id=v_message,message_delivered_at=now() where id=p_response; end if;
    end loop;
  end if;
  if v_response.notification_id is null then
    insert into public.notifications(recipient_actor_id,sender_actor_id,kind,target_id) values(v_recipient,v_sender,'message',v_conversation) returning id into v_notification;
    update public.aluna_moderation_responses set notification_id=v_notification,notification_created_at=now(),delivery_status='delivered' where id=p_response;
  end if;
  insert into public.aluna_moderation_dossier_events(report_id,administrator_id,event_type,summary) values(v_report.id,v_response.administrator_id,'response_delivered','Private message and notification delivered');
  return true;
end $$;
revoke all on function public.aluna_deliver_moderation_response(uuid) from public,anon,authenticated;
grant execute on function public.aluna_deliver_moderation_response(uuid) to service_role;
create table public.aluna_moderation_extensions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.aluna_community_reports(id),
  administrator_id uuid references auth.users(id) on delete set null,
  previous_deadline timestamptz not null,
  proposed_deadline timestamptz not null,
  reason text not null check(length(btrim(reason)) between 10 and 500),
  response_id uuid not null unique references public.aluna_moderation_responses(id),
  created_at timestamptz not null default now(),
  notified_at timestamptz
);
create index aluna_moderation_extensions_report on public.aluna_moderation_extensions(report_id,created_at,id);
alter table public.aluna_moderation_extensions enable row level security;
revoke all on public.aluna_moderation_extensions from public,anon,authenticated;
grant all on public.aluna_moderation_extensions to service_role;

create function public.aluna_record_moderation_extension(p_report uuid,p_administrator uuid,p_extra_days integer,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_report public.aluna_community_reports%rowtype; v_days integer; v_urgent integer; v_previous timestamptz; v_proposed timestamptz; v_response uuid;
begin
  select treatment_days,urgent_hours into v_days,v_urgent from public.aluna_moderation_policy where singleton;
  if v_days is null then raise exception 'Moderation deadline policy requires approval' using errcode='22023'; end if;
  if p_extra_days is null or p_extra_days not between 1 and v_days or p_reason is null or length(btrim(p_reason)) not between 10 and 500 then
    raise exception 'Invalid extension' using errcode='22023'; end if;
  select * into v_report from public.aluna_community_reports where id=p_report for update;
  if not found or v_report.reporter_id is null or v_report.status not in ('pending','under_review') then raise exception 'Report unavailable' using errcode='42501'; end if;
  if exists(select 1 from public.aluna_moderation_extensions where report_id=p_report and notified_at is null) then
    raise exception 'Pending extension must be retried' using errcode='23505'; end if;
  v_previous:=coalesce(v_report.deadline_at,case when v_report.category='threats' and v_urgent is not null then v_report.created_at + make_interval(hours=>v_urgent) else v_report.created_at + make_interval(days=>v_days) end);
  v_proposed:=v_previous + make_interval(days=>p_extra_days);
  insert into public.aluna_moderation_responses(report_id,administrator_id,kind,body) values(p_report,p_administrator,'extension',
    format('We need more time to review your report. Reason: %s. New deadline: %s.',btrim(p_reason),v_proposed)) returning id into v_response;
  insert into public.aluna_moderation_extensions(report_id,administrator_id,previous_deadline,proposed_deadline,reason,response_id)
    values(p_report,p_administrator,v_previous,v_proposed,btrim(p_reason),v_response);
  insert into public.aluna_moderation_dossier_events(report_id,administrator_id,event_type,summary)
    values(p_report,p_administrator,'extension','Extension proposed; delivery pending');
  return v_response;
end $$;
revoke all on function public.aluna_record_moderation_extension(uuid,uuid,integer,text) from public,anon,authenticated;
grant execute on function public.aluna_record_moderation_extension(uuid,uuid,integer,text) to service_role;

create function public.aluna_finalize_moderation_extension(p_response uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_extension public.aluna_moderation_extensions%rowtype;
begin
  select * into v_extension from public.aluna_moderation_extensions where response_id=p_response for update;
  if not found then return false; end if;
  if v_extension.notified_at is not null then return true; end if;
  if not exists(select 1 from public.aluna_moderation_responses where id=p_response and message_id is not null and notification_id is not null) then return false; end if;
  update public.aluna_community_reports set deadline_at=v_extension.proposed_deadline,extension_reason=v_extension.reason,extension_notified_at=now()
    where id=v_extension.report_id and (deadline_at is null or deadline_at=v_extension.previous_deadline);
  if not found then return false; end if;
  update public.aluna_moderation_extensions set notified_at=now() where id=v_extension.id;
  insert into public.aluna_moderation_dossier_events(report_id,administrator_id,event_type,summary)
    values(v_extension.report_id,v_extension.administrator_id,'extension_delivered','Reporter notified of new deadline');
  return true;
end $$;
revoke all on function public.aluna_finalize_moderation_extension(uuid) from public,anon,authenticated;
grant execute on function public.aluna_finalize_moderation_extension(uuid) to service_role;

-- Account deletion clears reporter-linked correspondence before the existing
-- account scrub removes the reporter relationship.
create function public.aluna_scrub_deleted_moderation_dossier()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_recipient uuid; v_sender uuid;
begin
  if old.reporter_id is not null and new.reporter_id is null then
    select id into v_recipient from public.actors where profile_id=old.reporter_id;
    select a.id into v_sender from public.aluna_moderation_sender s join public.actors a on a.organization_id=s.organization_id where s.singleton;
    if v_recipient is not null and v_sender is not null then
      delete from public.notifications where recipient_actor_id=v_recipient and sender_actor_id=v_sender;
      delete from public.direct_messages m using public.conversations c
        where m.conversation_id=c.id and m.sender_actor_id=v_sender
          and c.actor_a=least(v_sender,v_recipient) and c.actor_b=greatest(v_sender,v_recipient);
    end if;
    delete from public.aluna_moderation_extensions where report_id=old.id;
    delete from public.aluna_moderation_responses where report_id=old.id;
    new.internal_notes:='';
    new.latest_response:='';
    new.extension_reason:=null;
    new.extension_notified_at:=null;
  end if;
  return new;
end $$;
revoke all on function public.aluna_scrub_deleted_moderation_dossier() from public,anon,authenticated;
create trigger aluna_scrub_deleted_moderation_dossier before update of reporter_id on public.aluna_community_reports
  for each row execute function public.aluna_scrub_deleted_moderation_dossier();

create function public.aluna_set_moderation_deadline()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_days integer; v_urgent integer;
begin
  if new.deadline_at is null then
    select treatment_days,urgent_hours into v_days,v_urgent from public.aluna_moderation_policy where singleton;
    if v_days is not null then
      new.deadline_at:=case when new.category='threats' and v_urgent is not null then new.created_at + make_interval(hours=>v_urgent)
        else new.created_at + make_interval(days=>v_days) end;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.aluna_set_moderation_deadline() from public,anon,authenticated;
create trigger aluna_set_moderation_deadline before insert on public.aluna_community_reports
  for each row execute function public.aluna_set_moderation_deadline();

commit;
