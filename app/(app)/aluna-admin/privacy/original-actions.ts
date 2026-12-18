'use server';

import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { newToken, tokenHash } from '@/lib/org-access';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { privacySiteOrigin, sendPrivacyEmail } from '@/lib/privacy-email';

type Original = { version: string; identity_state: 'account' | 'historical_association'; request_kind: 'access' | 'portability' };
const valid = (id: string, kind: string, record: string) =>
  privacyIdPattern.test(id) && privacyIdPattern.test(record) && ['post','message','contribution'].includes(kind);

export async function previewOriginal(id: string, kind: string, record: string) {
  const { db, user } = await requireAlunaSuperAdmin();
  if (!valid(id,kind,record)) return null;
  const { data, error } = await db.rpc('aluna_preview_privacy_original',{
    p_request:id,p_admin:user.id,p_kind:kind,p_record:record,
  }).maybeSingle<Original>();
  if (error || !data) return null;
  return { version:data.version, identity:data.identity_state, kind:data.request_kind };
}

export async function offerOriginal(id: string, kind: string, record: string, version: string, form: FormData) {
  const { db, user } = await requireAlunaSuperAdmin();
  if (!valid(id,kind,record) || !/^[a-f0-9]{64}$/.test(version) || form.get('confirmed') !== 'on') return 'unavailable';
  if (process.env.ALUNA_RETENTION_BINARY_DISCLOSURE_ENABLED !== 'true') return 'inactive';
  let origin: string;
  try { origin = privacySiteOrigin(); }
  catch { return 'unavailable'; }
  const code = newToken();
  const hash = tokenHash(code);
  const scope = String(form.get('scope') ?? '').trim();
  const review = String(form.get('rights_review') ?? '').trim();
  const basis = String(form.get('basis') ?? '').trim();
  const portabilityBasis = String(form.get('portability_basis') ?? '');
  const { data, error } = await db.rpc('aluna_offer_privacy_original',{
    p_request:id,p_admin:user.id,p_kind:kind,p_record:record,p_version:version,p_hash:hash,
    p_scope:scope,p_review:review,p_basis:basis,p_portability_basis:portabilityBasis,
  }).maybeSingle<{ recipient:string; identity_state:'account' | 'historical_association' }>();
  if (error || !data) return 'unavailable';
  const external = data.identity_state === 'historical_association';
  const instructions = external
    ? 'Enter the request reference and your email. Verify your mailbox using the status-link email before entering the download code.'
    : 'Sign in and confirm your password before entering the download code.';
  const link = new URL(external ? '/privacy/status' : `/privacy/original/${id}`,origin).toString();
  const sent = await sendPrivacyEmail(data.recipient,'Your reviewed Aluna original is available',
    `Request ${id}. ${instructions}\n\n${link}\n\nOne-time code (15 minutes): ${code}\n\nKeep this code private.`,
    `pr54-original-${hash}`);
  if (!sent) await db.rpc('aluna_revoke_privacy_original',{ p_request:id,p_admin:user.id,p_hash:hash });
  await db.from('aluna_privacy_request_events').insert({
    request_id:id,actor_id:user.id,event_type:sent ? 'response_sent' : 'response_failed',
    summary:sent ? 'Original file notification accepted by email provider' : 'Original file notification failed',
  });
  return sent ? 'offered' : 'notification_failed';
}

export async function revokeOriginal(id: string) {
  const { db,user } = await requireAlunaSuperAdmin();
  if (!privacyIdPattern.test(id)) return false;
  const { data,error } = await db.rpc('aluna_revoke_privacy_original',{p_request:id,p_admin:user.id});
  return !error && data === true;
}
