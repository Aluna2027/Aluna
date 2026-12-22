begin;

alter table public.aluna_account_deletion_media
  add column last_attempt_at timestamptz,
  add column retry_count integer not null default 0 check (retry_count between 0 and 5),
  add column retry_at timestamptz,
  add column failure_category text check (failure_category in ('storage_error','storage_object_present','protected_reference')),
  add column lease uuid,
  add column lease_until timestamptz,
  add constraint aluna_media_lease_pair check ((lease is null)=(lease_until is null));

create index aluna_media_queue_due on public.aluna_account_deletion_media
  (coalesce(retry_at,created_at),account_id,bucket,object_path)
  where retry_count<5 and failure_category is distinct from 'protected_reference';
create index aluna_media_posts_path on public.posts(media_path) where media_path is not null;
create index aluna_media_scheduled_path on public.scheduled_posts(media_path) where media_path is not null;
create index aluna_media_messages_path on public.direct_messages(media_path) where media_path is not null;
create index aluna_media_retention_reports on public.aluna_community_reports(target_kind,target_id);

-- Account cleanup remains limited to objects inventoried by account closure.
-- Retain paths with another live reference, a proof link, or dossier evidence.
create function public.aluna_media_cleanup_protected(p_account uuid,p_bucket text,p_path text)
returns boolean language sql stable set search_path = '' as $$
  select split_part(p_path,'/',1)<>p_account::text
    or p_bucket not in ('profile-media','post-media','message-media')
    or not exists (select 1 from auth.users u where u.id=p_account and u.deleted_at is not null)
    or exists (
      select 1 from public.aluna_retention_holds h
      where h.released_at is null and (
        (h.source_table='aluna_privacy_requests' and exists (
          select 1 from public.aluna_privacy_requests r where r.id=h.record_id and r.user_id=p_account
        )) or (h.source_table='aluna_community_reports' and exists (
          select 1 from public.aluna_community_reports r where r.id=h.record_id
            and (r.target_profile_id=p_account or r.reporter_id=p_account)
        ))
      )
    )
    or (p_bucket='profile-media' and split_part(p_path,'/',2) not like 'avatar-%')
    or (p_bucket='post-media' and (
      exists (select 1 from public.posts p where p.media_path=p_path)
      or exists (select 1 from public.scheduled_posts p where p.media_path=p_path)
      or exists (select 1 from public.proofs p where p.post_id=case
        when split_part(p_path,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then split_part(p_path,'/',2)::uuid end and p.evidence_redacted_at is null)
      or exists (select 1 from public.aluna_community_reports r where r.target_kind='post'
        and r.target_id=case when split_part(p_path,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then split_part(p_path,'/',2)::uuid end)
    ))
    or (p_bucket='message-media' and exists (select 1 from public.direct_messages m where m.media_path=p_path))
    or exists (select 1 from public.aluna_account_deletion_media m
      where m.bucket=p_bucket and m.object_path=p_path and m.account_id<>p_account);
$$;
revoke all on function public.aluna_media_cleanup_protected(uuid,text,text) from public,anon,authenticated;

create view public.aluna_media_cleanup_queue as
select q.account_id,count(*) as pending_objects,min(q.created_at) as queued_at,
  max(q.last_attempt_at) as last_attempt_at,max(q.retry_count) as retry_count,
  min(q.retry_at) filter (where q.retry_count<5 and q.failure_category is distinct from 'protected_reference') as retry_at,
  bool_or(q.lease_until>now()) as processing,
  count(*) filter (where q.failure_category in ('storage_error','storage_object_present')) as failed_objects,
  count(*) filter (where q.failure_category='protected_reference') as protected_objects,
  count(*) filter (where q.retry_count>=5 or q.failure_category='protected_reference') as review_objects,
  string_agg(distinct q.failure_category,', ' order by q.failure_category) as failure_category
from public.aluna_account_deletion_media q group by q.account_id;
revoke all on public.aluna_media_cleanup_queue from public,anon,authenticated;
grant select on public.aluna_media_cleanup_queue to service_role;

create function public.aluna_claim_account_media_cleanup(
  p_account uuid, p_limit integer, p_manual boolean default false
) returns table(account_id uuid,bucket text,object_path text,lease uuid)
language plpgsql security definer set search_path = '' as $$
declare q record; claim uuid;
begin
  if p_limit is null or p_limit not between 1 and 100 or p_manual is null or (p_manual and p_account is null) then
    raise exception 'Invalid cleanup batch' using errcode='22023';
  end if;
  for q in
    select m.* from public.aluna_account_deletion_media m
    where (p_account is null or m.account_id=p_account)
      and (m.lease_until is null or m.lease_until<=now())
      and (p_manual or (m.retry_count<5 and m.failure_category is distinct from 'protected_reference'
        and coalesce(m.retry_at,m.created_at)<=now()))
    order by coalesce(m.retry_at,m.created_at),m.account_id,m.bucket,m.object_path
    limit p_limit for update skip locked
  loop
    if public.aluna_media_cleanup_protected(q.account_id,q.bucket,q.object_path) then
      update public.aluna_account_deletion_media m set failure_category='protected_reference',
        last_attempt_at=now(),retry_at=null,lease=null,lease_until=null
      where (m.account_id,m.bucket,m.object_path)=(q.account_id,q.bucket,q.object_path);
    else
      claim := gen_random_uuid();
      update public.aluna_account_deletion_media m set last_attempt_at=now(),
        lease=claim,lease_until=now()+interval '10 minutes'
      where (m.account_id,m.bucket,m.object_path)=(q.account_id,q.bucket,q.object_path);
      return query select q.account_id,q.bucket,q.object_path,claim;
    end if;
  end loop;
end
$$;

create function public.aluna_finish_account_media_cleanup(p_lease uuid,p_storage_error boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare q record; category text; retries integer;
begin
  select m.* into q from public.aluna_account_deletion_media m
    where m.lease=p_lease and m.lease_until>now() for update;
  if not found or p_storage_error is null then return 'claim_unavailable'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id=q.bucket and o.name=q.object_path) then
    delete from public.aluna_account_deletion_media m where m.lease=p_lease;
    return 'removed';
  end if;
  category := case when p_storage_error then 'storage_error' else 'storage_object_present' end;
  retries := least(q.retry_count+1,5);
  update public.aluna_account_deletion_media m set retry_count=retries,failure_category=category,
    retry_at=case when retries<5 then now()+interval '5 minutes'*(1 << (retries-1)) end,
    lease=null,lease_until=null where m.lease=p_lease;
  return category;
end
$$;
create unique index aluna_media_cleanup_lease on public.aluna_account_deletion_media(lease) where lease is not null;
revoke all on function public.aluna_claim_account_media_cleanup(uuid,integer,boolean),
  public.aluna_finish_account_media_cleanup(uuid,boolean) from public,anon,authenticated;
grant execute on function public.aluna_claim_account_media_cleanup(uuid,integer,boolean),
  public.aluna_finish_account_media_cleanup(uuid,boolean) to service_role;

alter table public.aluna_retention_holds add column notified_review_at timestamptz;
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check(kind in
 ('follow','connection','comment','reaction','message','membership','mention','comment_mention','retention_hold_due','retention_media_review'));
create policy "Retention notices require current Super Admin" on public.notifications as restrictive
  for select to authenticated using (kind not in ('retention_hold_due','retention_media_review') or public.is_aluna_super_admin());
create policy "Update retention notices requires current Super Admin" on public.notifications as restrictive
  for update to authenticated using (kind not in ('retention_hold_due','retention_media_review') or public.is_aluna_super_admin())
  with check (kind not in ('retention_hold_due','retention_media_review') or public.is_aluna_super_admin());
create unique index aluna_retention_notification_once on public.notifications(kind,target_id)
  where kind in ('retention_hold_due','retention_media_review');

-- Destination roles are checked again at display and when following the link.
create function public.aluna_queue_retention_notices(p_limit integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare item record; fallback uuid; delivered integer:=0;
begin
  if p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid notice limit'; end if;
  select a.id into fallback from public.aluna_super_admins s join public.actors a on a.profile_id=s.profile_id
    where public.aluna_super_admin_active(s.profile_id) order by s.profile_id limit 1;
  if fallback is null then return 0; end if;
  delete from public.notifications n
    where n.kind in ('retention_hold_due','retention_media_review') and n.created_at<now()-interval '90 days'
      and (n.kind='retention_hold_due' or not exists (
        select 1 from public.aluna_account_deletion_media m where m.account_id=n.target_id
          and (m.retry_count>=5 or m.failure_category='protected_reference')
      ));
  for item in
    select h.id,h.next_review_at,coalesce(a.id,fallback) as recipient
      from public.aluna_retention_holds h left join public.actors a
        on a.profile_id=h.responsible_admin and public.aluna_super_admin_active(h.responsible_admin)
      where h.released_at is null and h.next_review_at<=now() and h.notified_review_at is distinct from h.next_review_at
      order by h.next_review_at,h.id limit p_limit for update of h skip locked
  loop
    insert into public.notifications(recipient_actor_id,kind,target_id)
      values(item.recipient,'retention_hold_due',item.id)
      on conflict (kind,target_id) where kind in ('retention_hold_due','retention_media_review')
      do update set recipient_actor_id=excluded.recipient_actor_id,is_read=false,created_at=now();
    update public.aluna_retention_holds set notified_review_at=item.next_review_at where id=item.id;
    delivered:=delivered+1;
  end loop;
  with escalations as (
    select q.account_id from public.aluna_media_cleanup_queue q
      where q.review_objects>0 and not exists (
        select 1 from public.notifications n where n.kind='retention_media_review' and n.target_id=q.account_id
      )
      order by q.queued_at,q.account_id limit greatest(p_limit-delivered,0)
  ), inserted as (
    insert into public.notifications(recipient_actor_id,kind,target_id)
      select fallback,'retention_media_review',e.account_id from escalations e
      on conflict do nothing returning 1
  ) select delivered+count(*) into delivered from inserted;
  return delivered;
end
$$;
revoke all on function public.aluna_queue_retention_notices(integer) from public,anon,authenticated;
grant execute on function public.aluna_queue_retention_notices(integer) to service_role;

-- Restrict account candidate preparation to rows with no recognized dependencies.
-- Auth deletion needs provider-side confirmation/revalidation across a concurrent
-- signup confirmation; this read-only queue does not authorize an Auth delete.
create function public.aluna_preview_unconfirmed_cleanup(p_admin uuid,p_limit integer)
returns table(account_id uuid,registered_at timestamptz,requires_review boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid preview limit'; end if;
  return query select u.id,u.created_at,
    u.last_sign_in_at is not null or u.is_sso_user or u.is_anonymous
    or exists (select 1 from public.organization_members m where m.profile_id=u.id)
    or exists (select 1 from public.donation_checkouts d where d.donor_user_id=u.id)
    or exists (select 1 from public.aluna_privacy_requests r where r.user_id=u.id)
    or exists (select 1 from public.aluna_community_reports r where r.reporter_id=u.id or r.target_profile_id=u.id)
    or exists (
      select 1 from public.actors a where a.profile_id=u.id and (
        exists (select 1 from public.posts p where p.actor_id=a.id)
        or exists (select 1 from public.mesh_community_members m where m.actor_id=a.id)
        or exists (select 1 from public.missions m where m.created_by_actor_id=a.id)
        or exists (select 1 from public.mission_participations m where m.actor_id=a.id)
        or exists (select 1 from public.fundraising_campaigns c where c.actor_id=a.id)
        or exists (select 1 from public.fundraisers f where f.actor_id=a.id)
        or exists (select 1 from public.proofs p where p.actor_id=a.id)
      )
    )
    from auth.users u where u.confirmed_at is null and u.deleted_at is null
      and u.created_at<=now()-interval '30 days'
    order by u.created_at,u.id limit p_limit;
end
$$;
revoke all on function public.aluna_preview_unconfirmed_cleanup(uuid,integer) from public,anon,authenticated;
grant execute on function public.aluna_preview_unconfirmed_cleanup(uuid,integer) to service_role;

-- One bounded aggregate row per policy and UTC day, retained for 90 days.
create table public.aluna_retention_processing_daily (
  run_day date not null,
  policy_code text not null references public.aluna_retention_policies(code),
  succeeded bigint not null check (succeeded>=0),
  failed bigint not null check (failed>=0),
  last_run_at timestamptz not null default now(),
  primary key (run_day,policy_code)
);
alter table public.aluna_retention_processing_daily enable row level security;
revoke all on public.aluna_retention_processing_daily from public,anon,authenticated;
grant select on public.aluna_retention_processing_daily to service_role;

create function public.aluna_record_retention_batch(p_policy text,p_succeeded integer,p_failed integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_policy is null or p_policy not in ('B04','B22') or p_succeeded is null or p_failed is null
    or p_succeeded not between 0 and 1000 or p_failed not between 0 and 100 then
    raise exception 'Invalid retention batch aggregate';
  end if;
  delete from public.aluna_retention_processing_daily where run_day<(now() at time zone 'UTC')::date-89;
  insert into public.aluna_retention_processing_daily as d(run_day,policy_code,succeeded,failed)
    values((now() at time zone 'UTC')::date,p_policy,p_succeeded,p_failed)
  on conflict (run_day,policy_code) do update set succeeded=d.succeeded+excluded.succeeded,
    failed=d.failed+excluded.failed,last_run_at=now();
end
$$;
revoke all on function public.aluna_record_retention_batch(text,integer,integer) from public,anon,authenticated;
grant execute on function public.aluna_record_retention_batch(text,integer,integer) to service_role;

commit;
