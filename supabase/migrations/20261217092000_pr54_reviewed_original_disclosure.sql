begin;

alter table public.aluna_privacy_verification_tokens add column mailbox_fingerprint text
  check (mailbox_fingerprint ~ '^[0-9a-f]{64}$');

-- Keep only one request-bound grant and immutable source references. The
-- original remains in private Storage. Existing text/JSON grants are separate.
create table public.aluna_privacy_original_grants (
  request_id uuid primary key references public.aluna_privacy_requests(id) on delete cascade,
  decision_id uuid not null references public.aluna_privacy_disclosure_decisions(id) on delete cascade,
  source_kind text not null check (source_kind in ('post','message','contribution')),
  record_id uuid not null,
  source_version text not null,
  token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz
);
alter table public.aluna_privacy_original_grants enable row level security;
revoke all on public.aluna_privacy_original_grants from public,anon,authenticated;
grant select (request_id,source_kind,record_id,expires_at,consumed_at) on public.aluna_privacy_original_grants to service_role;
create index aluna_privacy_original_expired on public.aluna_privacy_original_grants(expires_at,request_id);

-- Only an existing requester-owned original referenced by its original post
-- or sent message may qualify. The pinned Storage ETag is checked at download.
create function public.aluna_privacy_original_source(p_request uuid,p_kind text,p_record uuid)
returns table (bucket text,path text,etag text,version text,identity_state text,recipient text,request_kind text,subject_user uuid)
language sql stable set search_path = '' as $$
  with identity as (
    select s.*,r.request_type,r.requester_email,r.xmin::text as request_version
    from public.aluna_review_subject(p_request) s join public.aluna_privacy_requests r on r.id=p_request
    where s.identity_state in ('account','historical_association') and r.requester_email<>''
      and (s.identity_state='historical_association' or exists (
        select 1 from auth.users u where u.id=s.subject_user and u.email_confirmed_at is not null
          and lower(u.email)=lower(r.requester_email)
      ))
  ), selected as (
    select 'post-media'::text as bucket,p.media_path as path,p.xmin::text as row_version
    from identity i join public.actors a on a.profile_id=i.subject_user
    join public.posts p on p.actor_id=a.id and p.id=p_record
    where p_kind='post' and split_part(p.media_path,'/',2)=p.id::text
      and not public.aluna_content_hidden('post',p.id)
      and not exists (select 1 from public.aluna_community_reports r where r.target_kind='post' and r.target_id=p.id
        and r.status not in ('resolved','dismissed'))
    union all
    select 'message-media',m.media_path,m.xmin::text
    from identity i join public.actors a on a.profile_id=i.subject_user
    join public.direct_messages m on m.sender_actor_id=a.id and m.id=p_record
    join public.conversations c on c.id=m.conversation_id and a.id in (c.actor_a,c.actor_b)
    where p_kind='message' and split_part(m.media_path,'/',2)=m.conversation_id::text
    union all
    select 'contribution-evidence',f.storage_path,f.xmin::text
    from identity i join public.actors a on a.profile_id=i.subject_user
    join public.contributions c on c.actor_id=a.id
    join public.pr43_contribution_files f on f.contribution_id=c.id and f.id=p_record
    where p_kind='contribution' and split_part(f.storage_path,'/',2)=c.id::text
      and not exists (select 1 from public.proofs p where p.contribution_id=c.id and p.evidence_redacted_at is not null)

  )
  select s.bucket,s.path,trim(both '"' from o.metadata->>'eTag'),
    encode(sha256(convert_to(jsonb_build_array(p_request,p_kind,p_record,s.row_version,
      i.subject_user,i.identity_state,i.request_version,i.request_type,i.requester_email,
      s.bucket,s.path,o.id,o.version,o.updated_at,o.metadata->>'eTag',
      (select h.verification_event_id from public.aluna_privacy_historical_associations h where h.request_id=p_request)
    )::text,'UTF8')),'hex'),i.identity_state,i.requester_email,i.request_type,i.subject_user
  from selected s cross join identity i
  join storage.objects o on o.bucket_id=s.bucket and o.name=s.path and o.owner_id=i.subject_user::text
  join storage.buckets b on b.id=o.bucket_id and not b.public
  where split_part(s.path,'/',1)=i.subject_user::text and o.version is not null
    and trim(both '"' from o.metadata->>'eTag') ~ '^[a-fA-F0-9]{32}(-[0-9]+)?$'
    and (o.metadata->>'size') ~ '^[0-9]{1,9}$' and (o.metadata->>'size')::integer between 1 and 52428800;
$$;
revoke all on function public.aluna_privacy_original_source(uuid,text,uuid) from public,anon,authenticated;

create function public.aluna_preview_privacy_original(p_request uuid,p_admin uuid,p_kind text,p_record uuid)
returns table (version text,identity_state text,request_kind text,bucket text,path text,etag text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  return query select s.version,s.identity_state,s.request_kind,s.bucket,s.path,s.etag from public.aluna_privacy_original_source(p_request,p_kind,p_record) s;
end
$$;

create function public.aluna_offer_privacy_original(p_request uuid,p_admin uuid,p_kind text,p_record uuid,
  p_version text,p_hash text,p_scope text,p_review text,p_basis text,p_portability_basis text)
returns table (recipient text,identity_state text)
language plpgsql security definer set search_path = '' as $$
declare source record; decision uuid;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
    or length(btrim(coalesce(p_scope,''))) not between 10 and 1000
    or length(btrim(coalesce(p_review,''))) not between 20 and 1000
    or length(btrim(coalesce(p_basis,''))) not between 10 and 1000 then return; end if;
  perform 1 from public.aluna_privacy_requests where id=p_request for update;
  select * into source from public.aluna_privacy_original_source(p_request,p_kind,p_record);
  if not found or source.version is distinct from p_version or
    (source.request_kind='portability' and coalesce(p_portability_basis,'') not in ('consent','contract')) then return; end if;
  insert into public.aluna_privacy_disclosure_decisions(request_id,administrator_id,data_scope,
    redaction_decision,legal_basis_assessment,outcome,delivery_channel)
    values(p_request,p_admin,p_scope,p_review,
      case when source.request_kind='portability' then p_portability_basis||' · ' else '' end || left(p_basis,970),
      'offered',case when source.identity_state='account' then 'one_time_export' else 'supplementary_download' end)
    returning id into decision;
  insert into public.aluna_privacy_original_grants(request_id,decision_id,source_kind,record_id,source_version,token_hash,expires_at)
    values(p_request,decision,p_kind,p_record,p_version,p_hash,now()+interval '15 minutes')
    on conflict (request_id) do update set decision_id=excluded.decision_id,source_kind=excluded.source_kind,
      record_id=excluded.record_id,source_version=excluded.source_version,token_hash=excluded.token_hash,
      expires_at=excluded.expires_at,consumed_at=null;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'export_issued','Reviewed original file authorized for 15 minutes');
  return query select source.recipient,source.identity_state;
end
$$;

create function public.aluna_revoke_privacy_original(p_request uuid,p_admin uuid,p_hash text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  update public.aluna_privacy_original_grants g set token_hash=null
    where g.request_id=p_request and g.token_hash is not null and (p_hash is null or p_hash=g.token_hash);
  if not found then return false; end if;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'status_changed','Original file authorization revoked');
  return true;
end
$$;

-- The server first obtains the pinned object response, then consumes the
-- grant while rechecking the same row, identity association and Storage version.
create function public.aluna_authorize_original_download(p_request uuid,p_hash text,
  p_user uuid,p_mailbox text,p_consume boolean)
returns table (bucket text,path text,etag text)
language plpgsql security definer set search_path = '' as $$
declare grant_row record; source record;
begin
  if p_consume is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return; end if;
  if p_consume then perform 1 from public.aluna_privacy_requests where id=p_request for update; end if;
  select * into grant_row from public.aluna_privacy_original_grants g
    where g.request_id=p_request and g.token_hash=p_hash and g.expires_at>now() and g.consumed_at is null;
  if not found then return; end if;
  select * into source from public.aluna_privacy_original_source(p_request,grant_row.source_kind,grant_row.record_id);
  if not found or source.version<>grant_row.source_version then return; end if;
  if source.identity_state='account' then
    if p_user is distinct from source.subject_user then return; end if;
  elsif p_user is not null or p_mailbox is distinct from source.recipient then return;
  end if;
  if p_consume then
    update public.aluna_privacy_original_grants g set token_hash=null,consumed_at=now()
      where g.request_id=p_request and g.token_hash=p_hash and g.expires_at>now()
        and g.source_version=grant_row.source_version and g.consumed_at is null;
    if not found then return; end if;
    insert into public.aluna_privacy_request_events(request_id,event_type,summary)
      values(p_request,'status_changed','One-time original file authorization consumed');
  end if;
  return query select source.bucket,source.path,source.etag;
end
$$;

create function public.aluna_clear_expired_original_grants(p_admin uuid,p_limit integer,p_preview boolean)
returns bigint language plpgsql security definer set search_path = '' as $$
declare cleared bigint;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100 or p_preview is null then raise exception 'Invalid grant batch'; end if;
  if p_preview then
    return (select count(*) from (select 1 from public.aluna_privacy_original_grants g
      where g.expires_at<=now() and g.token_hash is not null order by g.expires_at,g.request_id limit p_limit) candidates);
  end if;
  with candidates as (
    select g.request_id from public.aluna_privacy_original_grants g
      where g.expires_at<=now() and g.token_hash is not null order by g.expires_at,g.request_id
      limit p_limit for update skip locked
  ) update public.aluna_privacy_original_grants g set token_hash=null
    from candidates c where c.request_id=g.request_id;
  get diagnostics cleared=row_count;
  return cleared;
end
$$;
revoke all on function public.aluna_clear_expired_original_grants(uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.aluna_clear_expired_original_grants(uuid,integer,boolean) to service_role;

revoke all on function public.aluna_preview_privacy_original(uuid,uuid,text,uuid),
  public.aluna_offer_privacy_original(uuid,uuid,text,uuid,text,text,text,text,text,text),
  public.aluna_revoke_privacy_original(uuid,uuid,text),
  public.aluna_authorize_original_download(uuid,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.aluna_preview_privacy_original(uuid,uuid,text,uuid),
  public.aluna_offer_privacy_original(uuid,uuid,text,uuid,text,text,text,text,text,text),
  public.aluna_revoke_privacy_original(uuid,uuid,text),
  public.aluna_authorize_original_download(uuid,text,uuid,text,boolean) to service_role;

commit;
