begin;

-- Source definitions are closed and service-only. Count queries never read payload fields.
create function public.aluna_privacy_review_sources()
returns table (source_id integer, category text, label text, relation_sql text,
  filter_sql text, order_sql text, fields_sql text, classification text)
language sql immutable set search_path = '' as $$
  values
    (1, 'account', 'Auth account', 'auth.users r', 'r.id=$1', 'r.id', 'r.id, r.email, r.phone, r.created_at, r.confirmed_at', 'supplied'),
    (2, 'account', 'Profile', 'public.profiles r', 'r.id=$1', 'r.id', 'r.id, r.display_name, r.first_name, r.last_name, r.date_of_birth, r.gender, r.bio, r.location_text, r.website, r.skills, r.interests, r.created_at, r.updated_at', 'supplied'),
    (3, 'posts', 'Authored posts', 'public.posts r', 'r.actor_id=$2', 'r.id', 'r.id, r.body, r.visibility, r.media_type, r.created_at, r.updated_at', 'supplied'),
    (4, 'posts', 'Authored comments', 'public.comments r', 'r.actor_id=$2', 'r.id', 'r.id, r.post_id, r.body, r.created_at, r.edited_at', 'supplied'),
    (5, 'posts', 'Scheduled posts', 'public.scheduled_posts r', 'r.actor_id=$2', 'r.id', 'r.id, r.body, r.visibility, r.scheduled_for, r.status, r.media_type, r.created_at, r.updated_at', 'supplied'),
    (6, 'posts', 'Reactions', 'public.reactions r', 'r.actor_id=$2', 'r.post_id', 'r.post_id, r.created_at, r.vote', 'observed'),
    (7, 'posts', 'Following', 'public.follows r', 'r.follower_actor_id=$2', 'r.followed_actor_id', 'r.followed_actor_id, r.created_at', 'observed'),
    (8, 'posts', 'Other authors: post mentions', 'public.posts r', 'r.actor_id<>$2 and exists (select 1 from public.post_mentions m where m.actor_id=$2 and m.post_id=r.id)', 'r.id', 'r.id, r.body, r.created_at, r.updated_at', 'mixed'),
    (9, 'posts', 'Other authors: comment mentions', 'public.comments r', 'r.actor_id<>$2 and exists (select 1 from public.comment_mentions m where m.actor_id=$2 and m.comment_id=r.id)', 'r.id', 'r.id, r.post_id, r.body, r.created_at, r.edited_at', 'mixed'),
    (10, 'messages', 'Conversations', 'public.conversations r', '(r.actor_a=$2 or r.actor_b=$2)', 'r.id', 'r.id, r.created_at', 'mixed'),
    (11, 'messages', 'Sent messages', 'public.direct_messages r join public.conversations c on c.id=r.conversation_id', 'r.sender_actor_id=$2 and (c.actor_a=$2 or c.actor_b=$2)', 'r.id', 'r.id, r.conversation_id, r.body, r.media_type, r.created_at', 'supplied'),
    (12, 'messages', 'Received messages', 'public.direct_messages r join public.conversations c on c.id=r.conversation_id', 'r.sender_actor_id<>$2 and (c.actor_a=$2 or c.actor_b=$2)', 'r.id', 'r.id, r.conversation_id, r.body, r.media_type, r.created_at', 'mixed'),
    (13, 'mesh', 'Mesh memberships and stewardship', 'public.mesh_community_members r', 'r.actor_id=$2', 'r.community_id', 'r.community_id, r.member_role, r.joined_at', 'observed'),
    (14, 'missions', 'Created missions', 'public.missions r', 'r.created_by_actor_id=$2', 'r.id', 'r.id, r.title, r.overview, r.location_text, r.goal, r.roles_summary, r.starts_on, r.ends_on, r.created_at, r.updated_at', 'supplied'),
    (15, 'missions', 'Mission participation', 'public.mission_participations r', 'r.actor_id=$2', 'r.mission_id', 'r.mission_id, r.participation_kind, r.joined_at', 'observed'),
    (16, 'fundraising', 'Created campaigns', 'public.fundraising_campaigns r', 'r.actor_id=$2', 'r.id', 'r.id, r.title, r.story, r.goal_amount, r.currency_code, r.created_at, r.updated_at', 'supplied'),
    (17, 'fundraising', 'Created fundraisers', 'public.fundraisers r', 'r.actor_id=$2', 'r.id', 'r.id, r.title, r.story, r.goal_amount, r.kind, r.created_at, r.updated_at', 'supplied'),
    (18, 'fundraising', 'Fundraiser teams', 'public.fundraiser_team_members r', 'r.actor_id=$2', 'r.fundraiser_id', 'r.fundraiser_id, r.joined_at', 'observed'),
    (19, 'fundraising', 'Donation checkouts', 'public.donation_checkouts r', 'r.donor_user_id=$1', 'r.id', 'r.id, r.campaign_id, r.fundraiser_id, r.amount_minor, r.currency_code, r.frequency, r.donation_kind, r.donor_kind, r.company_name, r.donor_name, r.donor_email, r.anonymous, r.status, r.created_at, r.updated_at', 'financial'),
    (20, 'fundraising', 'Booked donations', 'public.fundraiser_donations r join public.donation_checkouts c on c.id=r.checkout_id', 'c.donor_user_id=$1', 'r.id', 'r.id, r.campaign_id, r.fundraiser_id, r.amount, r.currency_code, r.confirmed_at, r.created_at, r.refunded_amount', 'financial'),
    (21, 'fundraising', 'Donation refunds', 'public.donation_refunds r join public.fundraiser_donations d on d.id=r.donation_id join public.donation_checkouts c on c.id=d.checkout_id', 'c.donor_user_id=$1', 'r.provider_refund_id', 'r.donation_id, r.amount, r.status, r.updated_at', 'financial'),
    (22, 'proofs', 'Contributions', 'public.contributions r', 'r.actor_id=$2', 'r.id', 'r.id, r.title, r.description, r.contribution_type, r.contributed_on, r.quantity, r.quantity_unit, r.created_at', 'supplied'),
    (23, 'proofs', 'Proofs', 'public.proofs r', 'r.actor_id=$2', 'r.id', 'r.id, r.evidence_type, r.evidence_description, r.result_text, r.occurred_on, r.verification_level, r.created_at, r.evidence_redacted_at', 'mixed'),
    (24, 'proofs', 'Proof verification history', 'public.proof_verification_events r join public.proofs p on p.id=r.proof_id', 'p.actor_id=$2', 'r.id', 'r.id, r.proof_id, r.previous_level, r.new_level, r.method, r.reason, r.recorded_at', 'assessment'),
    (25, 'legal', 'Legal acceptances', 'public.aluna_legal_acceptances r', 'r.user_id=$1', 'r.slug,r.version', 'r.slug, r.version, r.accepted_at', 'observed'),
    (26, 'legal', 'Privacy acknowledgements', 'public.aluna_legal_acknowledgements r', 'r.user_id=$1', 'r.slug,r.version', 'r.slug, r.version, r.acknowledged_at', 'observed'),
    (27, 'legal', 'Privacy requests', 'public.aluna_privacy_requests r', 'r.user_id=$1 or r.id=$3', 'r.id', 'r.id, r.request_type, r.details, r.export_scope, r.status, r.verification_status, r.submitted_at, r.deadline_at, r.completed_at', 'mixed'),
    (28, 'legal', 'Privacy responses', 'public.aluna_privacy_responses r join public.aluna_privacy_requests q on q.id=r.request_id', '(q.user_id=$1 or q.id=$3) and r.delivery_status=''delivered''', 'r.id', 'r.id, r.request_id, r.kind, r.body, r.created_at, r.delivered_at', 'assessment'),
    (29, 'moderation', 'Submitted moderation reports', 'public.aluna_community_reports r', 'r.reporter_id=$1', 'r.id', 'r.id, r.target_kind, r.category, r.explanation, r.status, r.created_at', 'mixed'),
    (30, 'moderation', 'Reports concerning the requester', 'public.aluna_community_reports r', 'r.target_profile_id=$1 and r.reporter_id is distinct from $1', 'r.id', 'r.id, r.target_kind, r.category, r.status, r.created_at', 'assessment'),
    (31, 'organizations', 'Organization memberships', 'public.organization_members r', 'r.profile_id=$1', 'r.organization_id', 'r.organization_id, r.member_role, r.created_at', 'observed'),
    (32, 'organizations', 'Organization claims', 'public.organization_claim_requests r', 'r.requester_id=$1', 'r.id', 'r.id, r.organization_id, r.domain, r.status, r.created_at, r.decided_at', 'mixed'),
    (33, 'organizations', 'Redeemed invitations', 'public.organization_invitations r', 'r.redeemed_by=$1', 'r.id', 'r.id, r.organization_id, r.redeemed_at, r.created_at', 'observed'),
    (34, 'organizations', 'Organization access history', 'public.organization_access_audit r', 'r.subject_id=$1 or r.actor_id=$1', 'r.id', 'r.id, r.organization_id, r.action, r.occurred_at', 'assessment'),
    (35, 'security', 'Auth activity', 'auth.users r', 'r.id=$1', 'r.id', 'r.id, r.last_sign_in_at, r.invited_at, r.email_confirmed_at, r.phone_confirmed_at, r.banned_until', 'assessment'),
    (36, 'security', 'Privacy identity events', 'public.aluna_privacy_request_events r join public.aluna_privacy_requests q on q.id=r.request_id', '(q.user_id=$1 or q.id=$3) and r.event_type in (''manual_verified'',''verification_rejected'',''email_verified'',''verification_failed'')', 'r.id', 'r.id, r.request_id, r.event_type, r.occurred_at', 'assessment'),
    (37, 'proofs', 'Contribution attachment index', 'public.pr43_contribution_files r join public.contributions c on c.id=r.contribution_id', 'c.actor_id=$2 and split_part(r.storage_path,''/'',1)=$1::text', 'r.id', 'r.id, r.contribution_id, r.content_type, r.uploaded_at', 'mixed')
$$;
revoke all on function public.aluna_privacy_review_sources() from public, anon, authenticated;

create index aluna_privacy_review_comment_mentions on public.comment_mentions(actor_id, comment_id);
create index aluna_privacy_review_report_subject on public.aluna_community_reports(target_profile_id, id);
create index aluna_privacy_review_refund_donation on public.donation_refunds(donation_id);
create index aluna_privacy_review_claim_subject on public.organization_claim_requests(requester_id, id);
create index aluna_privacy_review_invitation_subject on public.organization_invitations(redeemed_by, id)
  where redeemed_by is not null;
create index aluna_privacy_review_org_audit_subject on public.organization_access_audit(subject_id, id);
create index aluna_privacy_review_org_audit_actor on public.organization_access_audit(actor_id, id);

alter table public.aluna_privacy_requests add column authenticated_origin uuid references auth.users(id) on delete set null;
create function public.aluna_note_authenticated_privacy_origin()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.authenticated_origin := case when new.verification_status='authenticated' then new.user_id end;
  return new;
end
$$;
revoke all on function public.aluna_note_authenticated_privacy_origin() from public,anon,authenticated;
create trigger aluna_note_authenticated_privacy_origin before insert on public.aluna_privacy_requests
  for each row execute function public.aluna_note_authenticated_privacy_origin();

-- Historical association is based on a specific previously authenticated
-- dossier, plus a recorded individual identity decision. Email is never a
-- database matching criterion.
create table public.aluna_privacy_historical_associations (
  request_id uuid primary key references public.aluna_privacy_requests(id) on delete cascade,
  prior_request_id uuid not null references public.aluna_privacy_requests(id) on delete restrict,
  subject_user_id uuid not null references auth.users(id) on delete cascade,
  verification_event_id bigint not null references public.aluna_privacy_request_events(id) on delete cascade,
  administrator_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check (request_id<>prior_request_id)
);
create index aluna_privacy_historical_prior on public.aluna_privacy_historical_associations(prior_request_id);
alter table public.aluna_privacy_historical_associations enable row level security;
revoke all on public.aluna_privacy_historical_associations from public,anon,authenticated;
grant select (request_id,prior_request_id) on public.aluna_privacy_historical_associations to service_role;

create function public.aluna_review_subject(p_request uuid)
returns table (subject_user uuid, identity_state text) language sql stable set search_path = '' as $$
  select
    case when direct.id is not null then direct.id
      when history.subject_user_id is not null then history.subject_user_id end,
    case when direct.id is not null then 'account'
      when history.subject_user_id is not null then 'historical_association'
      when r.user_id is null and r.verification_status='manual_verified' and e.event_type='manual_verified'
        then 'dossier_only'
      else 'association_required' end
  from public.aluna_privacy_requests r
  left join auth.users direct on direct.id=r.user_id and direct.deleted_at is null and not direct.is_anonymous
    and r.verification_status in ('authenticated','manual_verified')
    and (r.authenticated_origin=r.user_id or not exists (select 1 from public.aluna_privacy_request_events m
      where m.request_id=r.id and m.event_type='email_verified'))
  left join lateral (
    select v.id,v.event_type from public.aluna_privacy_request_events v
      where v.request_id=r.id and v.event_type in ('manual_verified','verification_rejected','email_verified')
        and v.actor_id is not null and length(btrim(v.summary))>0
      order by v.id desc limit 1
  ) e on true
  left join public.aluna_privacy_historical_associations history on history.request_id=r.id
    and history.verification_event_id=e.id and e.event_type='manual_verified'
    and r.user_id is null and r.verification_status='manual_verified'
    and exists (select 1 from public.aluna_privacy_requests prior
      where prior.id=history.prior_request_id and prior.user_id=history.subject_user_id
        and (prior.authenticated_origin=prior.user_id or not exists (select 1 from public.aluna_privacy_request_events m
          where m.request_id=prior.id and m.event_type='email_verified')))
  where r.id=p_request and r.request_type in ('access','portability') and r.status<>'denied'
    and r.verification_status in ('authenticated','manual_verified','email_verified');
$$;
revoke all on function public.aluna_review_subject(uuid) from public,anon,authenticated;

create function public.aluna_bind_historical_privacy_identity(p_admin uuid,p_request uuid,p_prior uuid,p_reason text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare subject uuid; event_id bigint;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode='42501';
  end if;
  if p_request=p_prior or length(btrim(coalesce(p_reason,''))) not between 20 and 500 then return false; end if;
  perform 1 from public.aluna_privacy_requests r where r.id=p_request and r.user_id is null
    and r.request_type in ('access','portability') and r.status<>'denied'
    and r.verification_status='manual_verified' for update;
  if not found then return false; end if;
  select r.user_id into subject from public.aluna_privacy_requests r join auth.users u on u.id=r.user_id
    where r.id=p_prior and r.verification_status='authenticated' and not u.is_anonymous
      and (r.authenticated_origin=r.user_id or not exists (select 1 from public.aluna_privacy_request_events e
        where e.request_id=p_prior and e.event_type='email_verified'));
  if subject is null or not exists (
    select 1 from public.aluna_review_subject(p_request) r where r.identity_state in ('dossier_only','historical_association')
  ) then return false; end if;
  insert into public.aluna_privacy_request_events(request_id,actor_id,event_type,summary)
    values(p_request,p_admin,'manual_verified',btrim(p_reason)) returning id into event_id;
  insert into public.aluna_privacy_historical_associations(request_id,prior_request_id,subject_user_id,verification_event_id,administrator_id)
    values(p_request,p_prior,subject,event_id,p_admin)
    on conflict (request_id) do update set prior_request_id=excluded.prior_request_id,
      subject_user_id=excluded.subject_user_id,verification_event_id=excluded.verification_event_id,
      administrator_id=excluded.administrator_id,created_at=now();
  return true;
end
$$;
revoke all on function public.aluna_bind_historical_privacy_identity(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.aluna_bind_historical_privacy_identity(uuid,uuid,uuid,text) to service_role;

create function public.aluna_clear_historical_privacy_identity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id or new.requester_email is distinct from old.requester_email
    or new.requester_name is distinct from old.requester_name or new.verification_status is distinct from old.verification_status
    or new.request_type is distinct from old.request_type or new.status='denied' then
    delete from public.aluna_privacy_historical_associations a where a.request_id=new.id;
  end if;
  return new;
end
$$;
revoke all on function public.aluna_clear_historical_privacy_identity() from public,anon,authenticated;
create trigger aluna_clear_historical_privacy_identity after update on public.aluna_privacy_requests
  for each row execute function public.aluna_clear_historical_privacy_identity();

create function public.aluna_read_personal_data_review(
  p_admin uuid, p_request uuid, p_source integer default null, p_page integer default 1
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  dossier record;
  subject_user uuid;
  subject_actor uuid;
  identity_state text;
  source record;
  total bigint;
  payload jsonb;
  result jsonb := '[]'::jsonb;
begin
  if not public.aluna_super_admin_active(p_admin) then
    raise exception 'Authorized Super Admin required' using errcode = '42501';
  end if;
  if p_page is null or p_page not between 1 and 10000000 or
    (p_source is not null and not exists (
      select 1 from public.aluna_privacy_review_sources() s where s.source_id=p_source
    )) then raise exception 'Invalid review page' using errcode = '22023'; end if;

  select r.id,r.user_id,r.request_type,r.verification_status,r.status,r.xmin::text as version into dossier
    from public.aluna_privacy_requests r where r.id=p_request;
  if not found or dossier.request_type not in ('access','portability') or dossier.status='denied'
    or dossier.verification_status not in ('authenticated','manual_verified','email_verified') then
    return jsonb_build_object('identity','verification_required','sources',result);
  end if;

  select r.subject_user,r.identity_state into subject_user,identity_state
    from public.aluna_review_subject(p_request) r;
  if identity_state='association_required' or identity_state is null then
    return jsonb_build_object('identity','association_required','sources',result);
  end if;
  if subject_user is not null then
    select a.id into subject_actor from public.actors a where a.profile_id=subject_user;
  end if;

  for source in select * from public.aluna_privacy_review_sources() s
      where p_source is null or s.source_id=p_source order by s.source_id loop
    total := null;
    payload := null;
    if subject_user is not null or source.source_id in (27,28,36) then
      begin
        execute format('select count(*) from %s where %s', source.relation_sql, source.filter_sql)
          into total using subject_user,subject_actor,p_request;
        if p_source is not null then
        execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]''::jsonb) from (
            select %s, r.xmin::text as _review_version from %s where %s order by %s limit 25 offset $4
          ) t', source.fields_sql, source.relation_sql, source.filter_sql, source.order_sql)
          into payload using subject_user,subject_actor,p_request,(p_page-1)*25;
        end if;
      exception when undefined_table or undefined_column or insufficient_privilege then
        total := null;
        payload := null;
      end;
    end if;
    result := result || jsonb_build_array(jsonb_build_object('id',source.source_id,
      'category',source.category,'label',source.label,'classification',source.classification,
      'count',total,'records',payload));
  end loop;
  return jsonb_build_object('identity',identity_state,'kind',dossier.request_type,'version',jsonb_build_array(dossier.version,subject_user,identity_state,
      (select h.verification_event_id from public.aluna_privacy_historical_associations h where h.request_id=p_request)),'sources',result);
end
$$;
revoke all on function public.aluna_read_personal_data_review(uuid,uuid,integer,integer)
  from public, anon, authenticated;
grant execute on function public.aluna_read_personal_data_review(uuid,uuid,integer,integer) to service_role;
commit;
