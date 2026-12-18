begin;

-- Keep only the approved selectors, their fingerprint and one-time credential.
-- Recipient payloads are reconstructed from the authoritative sources.
create table public.aluna_privacy_record_grants (
  request_id uuid primary key references public.aluna_privacy_requests(id) on delete cascade,
  decision_id uuid not null references public.aluna_privacy_disclosure_decisions(id) on delete cascade,
  administrator_id uuid not null references auth.users(id) on delete cascade,
  selection jsonb not null check (jsonb_typeof(selection)='array' and jsonb_array_length(selection) between 1 and 100),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
alter table public.aluna_privacy_record_grants enable row level security;
revoke all on public.aluna_privacy_record_grants from public,anon,authenticated;
grant select (request_id,expires_at) on public.aluna_privacy_record_grants to service_role;
create index aluna_privacy_record_grants_expiry on public.aluna_privacy_record_grants(expires_at,request_id);

-- Mirror the review UI's narrow Article 20 field candidates at the release boundary.
create function public.aluna_reviewed_portability_fields(p_source int)
returns text[] language sql immutable set search_path = '' as $$
  select case p_source
    when 1 then array['email','phone']
    when 2 then array['display_name','first_name','last_name','date_of_birth','gender','bio','location_text','website','skills','interests']
    when 3 then array['body','visibility','media_type','created_at','updated_at']
    when 4 then array['body','created_at','edited_at']
    when 5 then array['body','visibility','scheduled_for','media_type','created_at']
    when 6 then array['created_at','vote']
    when 7 then array['created_at']
    when 13 then array['joined_at']
    when 14 then array['title','overview','location_text','goal','roles_summary','starts_on','ends_on','created_at']
    when 15 then array['participation_kind','joined_at']
    when 16 then array['title','story','goal_amount','currency_code','created_at']
    when 17 then array['title','story','goal_amount','kind','created_at']
    when 18 then array['joined_at']
    when 22 then array['title','description','contribution_type','contributed_on','quantity','quantity_unit','created_at']
    when 25 then array['slug','version','accepted_at']
    when 26 then array['slug','version','acknowledged_at']
    when 31 then array['created_at']
    when 33 then array['redeemed_at']
    when 11 then array['body','media_type','created_at']
    else '{}'::text[] end
$$;
revoke all on function public.aluna_reviewed_portability_fields(int) from public,anon,authenticated;

create function public.aluna_render_reviewed_records(p_request uuid,p_admin uuid,p_selection jsonb)
returns table (fingerprint text,payload jsonb,identity_state text,recipient text,subject_user uuid)
language plpgsql stable security definer set search_path = '' set timezone = 'UTC' as $$
declare
  identity record;
  item jsonb;
  page_snapshot jsonb;
  previous_page jsonb;
  source jsonb;
  source_row jsonb;
  wanted text[];
  fields jsonb;
  output jsonb := '[]'::jsonb;
  versions jsonb := '[]'::jsonb;
  slot text;
  slots text[] := '{}';
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if jsonb_typeof(p_selection) is distinct from 'array' then return; end if;
  if jsonb_array_length(p_selection) not between 1 and 100 then return; end if;

  select s.*,r.requester_email,r.request_type into identity
  from public.aluna_review_subject(p_request) s join public.aluna_privacy_requests r on r.id=p_request
  where s.identity_state in ('account','historical_association','dossier_only')
    and btrim(r.requester_email)<>''
    and (s.identity_state<>'account' or exists (select 1 from auth.users u
      where u.id=s.subject_user and u.email_confirmed_at is not null and lower(u.email)=lower(r.requester_email)));
  if not found then return; end if;

  -- Sort by source/page so a page is queried once per package. A slot can only
  -- appear once, and only field names present in the existing projection survive.
  for item in select value from jsonb_array_elements(p_selection)
    order by value->>'source',value->>'page',value->>'position' loop
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'fields') is distinct from 'array' then return; end if;
    if item-array['source','page','position','fields','basis']<>'{}'::jsonb
      or jsonb_typeof(item->'basis') is distinct from 'string'
      or coalesce(item->>'source','') !~ '^[1-9][0-9]{0,2}$'
      or coalesce(item->>'page','') !~ '^[1-9][0-9]{0,7}$'
      or coalesce(item->>'position','') !~ '^(0|[1-9]|1[0-9]|2[0-4])$'
      or jsonb_array_length(item->'fields') not between 1 and 50 then return; end if;
    if not exists (select 1 from public.aluna_privacy_review_sources() s where s.source_id=(item->>'source')::int)
      or (item->>'page')::int>10000000 then return; end if;
    if exists (select 1 from jsonb_array_elements(item->'fields') f
      where jsonb_typeof(f)<>'string' or f#>>'{}' !~ '^[a-z][a-z0-9_]{0,79}$'
        or f#>>'{}' = '_review_version') then return; end if;
    slot := concat_ws(':', item->>'source',item->>'page',item->>'position');
    if slot=any(slots) then return; end if;
    slots := array_append(slots,slot);
    if previous_page is distinct from jsonb_build_array(item->>'source',item->>'page') then
      previous_page := jsonb_build_array(item->>'source',item->>'page');
      page_snapshot := public.aluna_read_personal_data_review(p_admin,p_request,(item->>'source')::int,(item->>'page')::int);
      if page_snapshot->>'identity' is distinct from identity.identity_state then return; end if;
      source := page_snapshot->'sources'->0;
    end if;
    source_row := source->'records'->((item->>'position')::int);
    if jsonb_typeof(source_row) is distinct from 'object' or not (source_row ? '_review_version') then return; end if;
    select array_agg(distinct f) into wanted from jsonb_array_elements_text(item->'fields') f;
    if not (source_row ?& wanted) then return; end if;
    if identity.request_type='portability' then
      if coalesce(item->>'basis','') not in ('consent','contract')
        or source->>'classification' not in ('supplied','observed')
        or not (wanted <@ public.aluna_reviewed_portability_fields((item->>'source')::int)) then return; end if;
    elsif coalesce(item->>'basis','')<>'' then return; end if;
    select jsonb_object_agg(f.key,f.value) into fields from jsonb_each(source_row) f where f.key=any(wanted);
    if identity.identity_state='account' and (item->>'source')::int=35 then
      -- Fresh password verification itself changes this timestamp.
      if 'last_sign_in_at'=any(wanted) then return; end if;
      source_row := source_row-'last_sign_in_at';
    end if;
    if (item->>'source')::int in (1,35) then
      -- Auth updates internal session-related columns when verifying passwords.
      -- Bind to the exact reviewed projection instead of its MVCC row ID.
      source_row := source_row-'_review_version';
    end if;
    output := output || jsonb_build_array(jsonb_build_object('source',source->>'label','category',source->>'category',
      'record',((item->>'page')::int-1)*25+(item->>'position')::int+1,'fields',fields));
    versions := versions || jsonb_build_array(jsonb_build_array(slot,page_snapshot->'version',source_row,wanted));
  end loop;

  return query select encode(sha256(convert_to(jsonb_build_array(p_request,identity.request_type,
    identity.requester_email,identity.identity_state,versions)::text,'UTF8')),'hex'),
    jsonb_build_object('kind',identity.request_type,'scope','reviewed_selection','records',output),
    identity.identity_state,identity.requester_email,identity.subject_user;
end
$$;

-- The server action compares this projected payload with the reviewed preview
-- and signs the result. No recipient address is returned to the browser.
create function public.aluna_preview_reviewed_records(p_request uuid,p_admin uuid,p_selection jsonb)
returns table (fingerprint text,payload jsonb)
language sql stable security definer set search_path = '' as $$
  select r.fingerprint,r.payload from public.aluna_render_reviewed_records(p_request,p_admin,p_selection) r
$$;

create function public.aluna_offer_reviewed_records(p_request uuid,p_admin uuid,p_selection jsonb,
  p_fingerprint text,p_hash text,p_scope text,p_review text,p_basis text)
returns table (recipient text,identity_state text)
language plpgsql security definer set search_path = '' as $$
declare rendered record; decision uuid;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if coalesce(p_hash,'') !~ '^[0-9a-f]{64}$' or coalesce(p_fingerprint,'') !~ '^[0-9a-f]{64}$'
    or length(btrim(coalesce(p_scope,''))) not between 10 and 1000
    or length(btrim(coalesce(p_review,''))) not between 10 and 1000
    or length(btrim(coalesce(p_basis,''))) not between 10 and 1000 then return; end if;
  perform 1 from public.aluna_privacy_requests r where r.id=p_request for update;
  if not found then return; end if;
  select * into rendered from public.aluna_render_reviewed_records(p_request,p_admin,p_selection);
  if not found or rendered.fingerprint is distinct from p_fingerprint then return; end if;

  insert into public.aluna_privacy_disclosure_decisions(request_id,administrator_id,data_scope,
    redaction_decision,legal_basis_assessment,outcome,delivery_channel)
    values(p_request,p_admin,p_scope,p_review,p_basis,'offered',
      case when rendered.identity_state='account' then 'one_time_export' else 'supplementary_download' end)
    returning id into decision;
  insert into public.aluna_privacy_record_grants(request_id,decision_id,administrator_id,selection,fingerprint,token_hash,expires_at)
    values(p_request,decision,p_admin,p_selection,p_fingerprint,p_hash,now()+interval '15 minutes')
    on conflict (request_id) do update set decision_id=excluded.decision_id,administrator_id=excluded.administrator_id,
      selection=excluded.selection,fingerprint=excluded.fingerprint,token_hash=excluded.token_hash,expires_at=excluded.expires_at;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'export_issued','Reviewed record selection authorized for 15 minutes');
  return query select rendered.recipient,rendered.identity_state;
end
$$;

create function public.aluna_consume_reviewed_records(p_request uuid,p_hash text,p_user uuid,p_mailbox text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare grant_row record; rendered record;
begin
  if coalesce(p_hash,'') !~ '^[0-9a-f]{64}$' then return null; end if;
  perform 1 from public.aluna_privacy_requests r where r.id=p_request for update;
  if not found then return null; end if;
  select g.* into grant_row from public.aluna_privacy_record_grants g
    where g.request_id=p_request and g.token_hash=p_hash and g.expires_at>now() for update;
  if not found then return null; end if;
  select * into rendered from public.aluna_render_reviewed_records(p_request,grant_row.administrator_id,grant_row.selection);
  if not found or rendered.fingerprint is distinct from grant_row.fingerprint then return null; end if;
  if rendered.identity_state='account' then
    if p_user is null or p_user is distinct from rendered.subject_user or p_mailbox is not null then return null; end if;
  elsif p_user is not null or p_mailbox is distinct from rendered.recipient then return null;
  end if;
  delete from public.aluna_privacy_record_grants g where g.request_id=p_request;
  insert into public.aluna_privacy_request_events(request_id,event_type,summary) values
    (p_request,'status_changed','One-time reviewed record authorization consumed'),
    (p_request,'export_downloaded','Reviewed records released by server to the authorized session');
  return rendered.payload;
end
$$;

create function public.aluna_revoke_reviewed_records(p_request uuid,p_admin uuid,p_hash text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  delete from public.aluna_privacy_record_grants g
    where g.request_id=p_request and (p_hash is null or g.token_hash=p_hash);
  if not found then return false; end if;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'status_changed','Reviewed record authorization revoked');
  return true;
end
$$;

-- Escalate recorded secure-disclosure delivery failures without putting
-- recipient addresses, credentials or message contents into notifications.
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check(kind in
 ('follow','connection','comment','reaction','message','membership','mention','comment_mention',
  'retention_hold_due','retention_media_review','privacy_delivery_review'));
alter policy "Retention notices require current Super Admin" on public.notifications
  using (kind not in ('retention_hold_due','retention_media_review','privacy_delivery_review') or public.is_aluna_super_admin());
alter policy "Update retention notices requires current Super Admin" on public.notifications
  using (kind not in ('retention_hold_due','retention_media_review','privacy_delivery_review') or public.is_aluna_super_admin())
  with check (kind not in ('retention_hold_due','retention_media_review','privacy_delivery_review') or public.is_aluna_super_admin());
create unique index aluna_privacy_delivery_notice_once on public.notifications(target_id)
  where kind='privacy_delivery_review';
create index aluna_privacy_delivery_notice_age on public.notifications(created_at,id)
  where kind='privacy_delivery_review';

create function public.aluna_notify_privacy_delivery_failure()
returns trigger language plpgsql security definer set search_path = '' as $$
declare recipient uuid;
begin
  select a.id into recipient
  from public.aluna_privacy_requests r cross join public.aluna_super_admins s
    join public.actors a on a.profile_id=s.profile_id
  where r.id=new.request_id and r.status<>'denied' and public.aluna_super_admin_active(s.profile_id)
  order by case when s.profile_id=r.assigned_admin then 0 when s.profile_id=new.actor_id then 1 else 2 end,
    s.profile_id limit 1;
  if recipient is not null then
    insert into public.notifications as n (recipient_actor_id,kind,target_id)
      values(recipient,'privacy_delivery_review',new.request_id)
      on conflict (target_id) where kind='privacy_delivery_review'
      do update set recipient_actor_id=excluded.recipient_actor_id,is_read=false,created_at=now()
      where n.is_read or n.recipient_actor_id is distinct from excluded.recipient_actor_id;
  end if;
  return new;
end
$$;
revoke all on function public.aluna_notify_privacy_delivery_failure() from public,anon,authenticated;
create trigger aluna_notify_privacy_delivery_failure after insert on public.aluna_privacy_request_events
  for each row when (new.event_type='response_failed' and new.summary in
    ('Reviewed record notification failed','Original file notification failed','Supplementary code notification failed'))
  execute function public.aluna_notify_privacy_delivery_failure();

create function public.aluna_clear_expired_reviewed_record_grants(p_admin uuid,p_limit int,p_preview boolean)
returns bigint language plpgsql security definer set search_path = '' as $$
declare cleared bigint;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100 or p_preview is null then raise exception 'Invalid grant batch'; end if;
  if p_preview then
    return (select count(*) from (select 1 from public.aluna_privacy_record_grants g
      where g.expires_at<=now() order by g.expires_at,g.request_id limit p_limit) candidates);
  end if;
  with expired as (select g.request_id from public.aluna_privacy_record_grants g
    where g.expires_at<=now() order by g.expires_at,g.request_id limit p_limit for update skip locked)
  delete from public.aluna_privacy_record_grants g using expired e where g.request_id=e.request_id;
  get diagnostics cleared=row_count;
  with expired_notices as (
    select n.id from public.notifications n where n.kind='privacy_delivery_review' and n.created_at<now()-interval '90 days'
    order by n.created_at,n.id limit p_limit for update skip locked
  ) delete from public.notifications n using expired_notices e where n.id=e.id;
  return cleared;
end
$$;

revoke all on function public.aluna_render_reviewed_records(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.aluna_preview_reviewed_records(uuid,uuid,jsonb),
  public.aluna_offer_reviewed_records(uuid,uuid,jsonb,text,text,text,text,text),
  public.aluna_consume_reviewed_records(uuid,text,uuid,text),
  public.aluna_revoke_reviewed_records(uuid,uuid,text),
  public.aluna_clear_expired_reviewed_record_grants(uuid,int,boolean) from public,anon,authenticated;
grant execute on function public.aluna_preview_reviewed_records(uuid,uuid,jsonb),
  public.aluna_offer_reviewed_records(uuid,uuid,jsonb,text,text,text,text,text),
  public.aluna_consume_reviewed_records(uuid,text,uuid,text),
  public.aluna_revoke_reviewed_records(uuid,uuid,text),
  public.aluna_clear_expired_reviewed_record_grants(uuid,int,boolean) to service_role;
commit;
