begin;

-- Official privacy and moderation messages originate only from service-role
-- response functions. Ordinary member message guards remain in force.
create or replace function public.guard_private_message() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.conversations%rowtype; peer uuid; official boolean;
begin
 select * into c from public.conversations where id=new.conversation_id for update;
 official := auth.role()='service_role' and current_setting('aluna.official_delivery',true)='on'
   and exists(select 1 from public.actors a where a.id=new.sender_actor_id and a.organization_id in
     (select organization_id from public.aluna_privacy_sender union all select organization_id from public.aluna_moderation_sender));
 if c.id is null or new.sender_actor_id not in(c.actor_a,c.actor_b)
   or not (coalesce(official,false) or (auth.uid() is not null and public.can_act_as(new.sender_actor_id)))
 then raise exception 'Not permitted'; end if;
 peer:=case when c.actor_a=new.sender_actor_id then c.actor_b else c.actor_a end;
 if exists(select 1 from public.message_blocks where blocker_actor_id=peer and blocked_actor_id=new.sender_actor_id)
 then raise exception 'Messaging unavailable for this conversation'; end if;
 new.created_at:=clock_timestamp();
 -- Only a successfully accepted new message restores hidden inbox entries.
 delete from public.conversation_hidden where conversation_id=c.id;
 return new;
end $$;

-- The response functions create one explicitly tracked notification; suppress
-- the generic message notification only for this scoped delivery context.
create or replace function public.notify_social_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_target uuid; v_kind text; v_sender uuid; v_id uuid;
begin
 if tg_table_name='follows' then v_target:=new.followed_actor_id;v_sender:=new.follower_actor_id;v_kind:='follow';
 elsif tg_table_name='connections' then
   if tg_op='UPDATE' then v_target:=new.requested_by;v_sender:=case when new.actor_a=v_target then new.actor_b else new.actor_a end;
   else v_sender:=new.requested_by;v_target:=case when new.actor_a=v_sender then new.actor_b else new.actor_a end; end if;
   v_kind:='connection';
 elsif tg_table_name='comments' then select actor_id into v_target from public.posts where id=new.post_id;v_sender:=new.actor_id;v_kind:='comment';v_id:=new.post_id;
 elsif tg_table_name='reactions' then select actor_id into v_target from public.posts where id=new.post_id;v_sender:=new.actor_id;v_kind:='reaction';v_id:=new.post_id;
 elsif tg_table_name='direct_messages' then select case when actor_a=new.sender_actor_id then actor_b else actor_a end into v_target from public.conversations where id=new.conversation_id;v_sender:=new.sender_actor_id;v_kind:='message';v_id:=new.conversation_id;
 end if;
 if tg_table_name='direct_messages' and auth.role()='service_role'
   and current_setting('aluna.official_delivery',true)='on'
   and exists(select 1 from public.actors a where a.id=v_sender and a.organization_id in
     (select organization_id from public.aluna_privacy_sender union all select organization_id from public.aluna_moderation_sender))
 then return new; end if;
 if v_target is not null and v_target<>v_sender then insert into public.notifications(recipient_actor_id,sender_actor_id,kind,target_id) values(v_target,v_sender,v_kind,v_id);end if;
 return new;
end $$;

create or replace function public.aluna_deliver_privacy_response(p_response uuid)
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
    perform set_config('aluna.official_delivery','on',true);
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
    perform set_config('aluna.official_delivery','off',true);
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

create or replace function public.aluna_deliver_moderation_response(p_response uuid)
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
    perform set_config('aluna.official_delivery','on',true);
    v_parts:=ceil(length(v_response.body)::numeric/3900)::integer;
    for v_part in 1..v_parts loop
      insert into public.direct_messages(conversation_id,sender_actor_id,body) values(v_conversation,v_sender,
        case when v_parts=1 then v_response.body else format('Moderation response %s — part %s/%s\n\n%s',p_response,v_part,v_parts,substring(v_response.body from (v_part-1)*3900+1 for 3900)) end)
        returning id into v_message;
      if v_part=1 then update public.aluna_moderation_responses set message_id=v_message,message_delivered_at=now() where id=p_response; end if;
    end loop;
    perform set_config('aluna.official_delivery','off',true);
  end if;
  if v_response.notification_id is null then
    insert into public.notifications(recipient_actor_id,sender_actor_id,kind,target_id) values(v_recipient,v_sender,'message',v_conversation) returning id into v_notification;
    update public.aluna_moderation_responses set notification_id=v_notification,notification_created_at=now(),delivery_status='delivered' where id=p_response;
  end if;
  insert into public.aluna_moderation_dossier_events(report_id,administrator_id,event_type,summary) values(v_report.id,v_response.administrator_id,'response_delivered','Private message and notification delivered');
  return true;
end $$;

commit;
