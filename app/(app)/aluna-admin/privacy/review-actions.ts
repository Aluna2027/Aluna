'use server';

import { createHmac } from 'node:crypto';
import { redirect } from 'next/navigation';
import { dossierHref } from '@/lib/admin-dashboard';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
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
      entries.push({ category: match.category, source: match.label, record: (page - 1) * reviewPageSize + decision.position + 1,
        outcome: decision.outcome, fields, reason, redacted: decision.outcome === 'redact' ? decision.omit : [] });
    }
  }

  return { kind: overview.kind, identity: overview.identity, entries,
    available: overview.sources.reduce((total, source) => total + (source.count ?? 0), 0),
    unavailable: overview.sources.filter(source => source.count === null).map(source => source.label) };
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
