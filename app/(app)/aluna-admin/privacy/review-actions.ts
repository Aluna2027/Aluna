'use server';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { redirect } from 'next/navigation';
import { dossierHref } from '@/lib/admin-dashboard';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { newToken, tokenHash } from '@/lib/org-access';
import { privacySiteOrigin, sendPrivacyEmail } from '@/lib/privacy-email';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { isPortabilityField, reviewDraftLimit, reviewOutcomes, reviewPageSize, type ReviewDecision, type ReviewResult, type ReviewSource } from '@/lib/personal-data-review';

type Admin = Awaited<ReturnType<typeof requireAlunaSuperAdmin>>;
type RawSource = Omit<ReviewSource, 'records'> & { records: Record<string, unknown>[] | null };
type RawReview = Omit<ReviewResult, 'sources'> & { version?: unknown; sources: RawSource[] };
const unavailable: ReviewResult = { identity: 'unavailable', sources: [] };

async function load(admin: Admin, id: string, source: number | null, page: number): Promise<ReviewResult> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !privacyIdPattern.test(id) || !Number.isSafeInteger(page) || page < 1 || page > 10_000_000 ||
    (source !== null && (!Number.isSafeInteger(source) || source < 1))) return unavailable;
  const { data, error } = await admin.db.rpc('aluna_read_personal_data_review', {
    p_admin: admin.user.id, p_request: id, p_source: source, p_page: page,
  });
  if (error || !data) return unavailable;
  const { identity, kind, sources, version } = data as RawReview;
  return { identity, kind, sources: sources.map(s => ({
    ...s,
    records: s.records?.map(({ _review_version: sourceVersion, ...fields }, position) => ({
      fields,
      version: createHmac('sha256', key)
        .update(JSON.stringify(['personal-data-review', admin.user.id, id, version, kind, s.id, page, position, sourceVersion, fields]))
        .digest('hex'),
    })) ?? null,
  })) };
}

export async function retrievePersonalData(id: string, source: number | null = null, page = 1) {
  return load(await requireAlunaSuperAdmin(), id, source, page);
}

export async function prepareReviewedDisclosure(id: string, decisions: ReviewDecision[]) {
  const admin = await requireAlunaSuperAdmin();
  if (!Array.isArray(decisions) || !decisions.length || decisions.length > reviewDraftLimit) return null;
  const groups = new Map<string, ReviewDecision[]>();
  const slots = new Set<string>();
  for (const decision of decisions) {
    if (!decision || !Number.isSafeInteger(decision.source) || decision.source < 1 ||
      !Number.isSafeInteger(decision.page) || decision.page < 1 ||
      !Number.isSafeInteger(decision.position) || decision.position < 0 || decision.position >= reviewPageSize ||
      typeof decision.version !== 'string' || !/^[a-f0-9]{64}$/.test(decision.version) ||
      !Object.hasOwn(reviewOutcomes, decision.outcome) || !Array.isArray(decision.omit) ||
      decision.omit.length > 50 || decision.omit.some(field => typeof field !== 'string' || field.length > 80) ||
      typeof decision.reason !== 'string' || decision.reason.length > 1000) return null;
    const group = `${decision.source}:${decision.page}`;
    const slot = `${group}:${decision.position}`;
    if (slots.has(slot)) return null;
    slots.add(slot);
    groups.set(group, [...(groups.get(group) ?? []), decision]);
  }

  const overview = await load(admin, id, null, 1);
  if (!overview.kind || !['account', 'historical_association', 'dossier_only'].includes(overview.identity)) return null;

  const entries = [];
  const selected: { source: number; page: number; position: number; fields: string[]; basis: string }[] = [];
  for (const group of groups.values()) {
    const { source, page } = group[0];
    const current = await load(admin, id, source, page);
    const match = current.sources[0];
    if (current.kind !== overview.kind || current.identity !== overview.identity || !match?.records) return null;
    for (const decision of group) {
      const row = match.records[decision.position];
      if (!row || row.version !== decision.version) return null;
      const include = decision.outcome === 'include' || decision.outcome === 'redact';
      const reason = decision.reason.trim();
      if ((!include || match.classification !== 'supplied') && reason.length < 10) return null;
      if (include && overview.kind === 'portability' &&
        (!['supplied', 'observed'].includes(match.classification) || !['consent', 'contract'].includes(decision.basis))) return null;
      if (decision.outcome === 'redact' && (!decision.omit.length ||
        decision.omit.some(field => !Object.hasOwn(row.fields, field)))) return null;
      const fields = include ? Object.fromEntries(Object.entries(row.fields)
        .filter(([field]) => decision.outcome !== 'redact' || !decision.omit.includes(field))) : null;
      if (fields && (!Object.keys(fields).length || (overview.kind === 'portability' &&
        Object.keys(fields).some(field => !isPortabilityField(match.id,field))))) return null;
      if (fields) selected.push({ source, page, position:decision.position, fields:Object.keys(fields).sort(),
        basis:overview.kind === 'portability' ? decision.basis : '' });
      entries.push({ category: match.category, source: match.label, record: (page - 1) * reviewPageSize + decision.position + 1,
        outcome: decision.outcome, fields, reason, redacted: decision.outcome === 'redact' ? decision.omit : [] });
    }
  }

  let release: { ticket: string; signature: string } | null = null;
  if (selected.length) {
    const { data,error } = await admin.db.rpc('aluna_preview_reviewed_records',{
      p_request:id,p_admin:admin.user.id,p_selection:selected,
    }).maybeSingle<{
      fingerprint:string;
      payload:{ kind:string; scope:string; records:{ category:string; source:string; record:number; fields:object }[] };
    }>();
    const reviewed = entries.flatMap(({category,source,record,fields}) => fields ? [{category,source,record,fields}] : []);
    type EntryOrder = { category:string; source:string; record:number };
    const order = (a: EntryOrder, b: EntryOrder) =>
      a.category.localeCompare(b.category) || a.source.localeCompare(b.source) || a.record-b.record;
    if (!error && data && data.payload.kind === overview.kind && data.payload.scope === 'reviewed_selection' &&
      isDeepStrictEqual([...data.payload.records].sort(order),reviewed.sort(order))) {
      const ticket = JSON.stringify({ selection:selected,fingerprint:data.fingerprint,expires:Date.now()+30*60_000 });
      const signature = signReviewRelease(id,admin.user.id,ticket);
      if (signature) release = {ticket,signature};
    }
  }

  return { kind: overview.kind, identity: overview.identity, entries, release,
    available: overview.sources.reduce((total, source) => total + (source.count ?? 0), 0),
    unavailable: overview.sources.filter(source => source.count === null).map(source => source.label) };
}

function signReviewRelease(id: string, administrator: string, ticket: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createHmac('sha256',key).update(JSON.stringify(['pr54-reviewed-records',id,administrator,ticket])).digest('hex');
}

export async function offerReviewedRecords(id: string,ticket: string,signature: string,form: FormData) {
  const { db,user } = await requireAlunaSuperAdmin();
  if (process.env.ALUNA_RETENTION_RECORD_DISCLOSURE_ENABLED !== 'true') return 'inactive';
  if (!privacyIdPattern.test(id) || typeof ticket !== 'string' || ticket.length > 200_000 ||
    typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature) || form.get('confirmed') !== 'on') return 'unavailable';
  const expected = signReviewRelease(id,user.id,ticket);
  if (!expected || !timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(expected,'hex'))) return 'unavailable';
  const approved = JSON.parse(ticket);
  if (approved.expires <= Date.now()) return 'unavailable';
  let origin: string;
  try { origin = privacySiteOrigin(); }
  catch { return 'unavailable'; }
  const code = newToken();
  const hash = tokenHash(code);
  const scope = String(form.get('scope') ?? '').trim();
  const rights = String(form.get('rights_review') ?? '').trim();
  const basis = String(form.get('basis') ?? '').trim();
  if ([scope,rights,basis].some(value => value.length < 10 || value.length > 900)) return 'unavailable';
  const portabilityBasis = [...new Set<string>(approved.selection.map((entry: { basis:string }) => entry.basis).filter(Boolean))].join(', ');
  const { data,error } = await db.rpc('aluna_offer_reviewed_records',{
    p_request:id,p_admin:user.id,p_selection:approved.selection,p_fingerprint:approved.fingerprint,p_hash:hash,
    p_scope:`Reviewed selection (${approved.selection.length} records). ${scope}`,
    p_review:rights,p_basis:portabilityBasis ? `Automated processing on ${portabilityBasis}. ${basis}` : basis,
  }).maybeSingle<{recipient:string;identity_state:string}>();
  if (error || !data) return 'unavailable';
  const external = data.identity_state !== 'account';
  const instructions = external
    ? 'Open the status page and verify your mailbox before entering the download code.'
    : 'Sign in and confirm your password before entering the download code.';
  const link = new URL(external ? '/privacy/status' : `/privacy/reviewed/${id}`,origin).toString();
  const sent = await sendPrivacyEmail(data.recipient,'Your reviewed Aluna records are available',
    `Request ${id}. ${instructions}\n\n${link}\n\nOne-time code (15 minutes): ${code}\n\nKeep this code private.`,
    `pr54-reviewed-${hash}`);
  if (!sent) await db.rpc('aluna_revoke_reviewed_records',{p_request:id,p_admin:user.id,p_hash:hash});
  await db.from('aluna_privacy_request_events').insert({
    request_id:id,actor_id:user.id,event_type:sent ? 'response_sent' : 'response_failed',
    summary:sent ? 'Reviewed record notification accepted by email provider' : 'Reviewed record notification failed',
  });
  return sent ? 'offered' : 'notification_failed';
}

export async function revokeReviewedRecords(id: string) {
  const { db,user } = await requireAlunaSuperAdmin();
  if (!privacyIdPattern.test(id)) return false;
  const { data,error } = await db.rpc('aluna_revoke_reviewed_records',{p_request:id,p_admin:user.id});
  return !error && data === true;
}

export async function bindHistoricalPrivacyIdentity(id: string, context: string | undefined, form: FormData) {
  const { db, user } = await requireAlunaSuperAdmin();
  const prior = String(form.get('prior_dossier') ?? '');
  const reason = String(form.get('association_reason') ?? '').trim();
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy');
  const result = privacyIdPattern.test(prior) && prior !== id && reason.length >= 20 && reason.length <= 500
    ? await db.rpc('aluna_bind_historical_privacy_identity', { p_admin: user.id, p_request: id, p_prior: prior, p_reason: reason })
    : null;
  redirect(dossierHref(`/aluna-admin/privacy/${id}`, context, result?.data === true && !result.error
    ? 'association=recorded' : 'association=unavailable') + '#personal-data-review');
}
