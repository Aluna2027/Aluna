import { privacyMailboxFingerprint } from '@/lib/privacy-status-proof';
import 'server-only';
import { adminDb, newToken, tokenHash } from '@/lib/org-access';
import { privacyRequestTypes, normalizeExportScope, normalizePrivacyEmail, privacyIdPattern } from '@/lib/privacy';
import { privacySiteOrigin, sendPrivacyEmail } from '@/lib/privacy-email';

export { normalizePrivacyEmail, privacyIdPattern } from '@/lib/privacy';
export const privacyTokenPattern = /^[0-9a-f]{64}$/i;

export type NewPrivacyRequest = {
  type: string;
  email: string;
  name?: string;
  details: string;
  scope?: string[];
  userId?: string;
  parentId?: string;
};

export async function privacyRequestsAvailable() {
  try {
    const { error } = await adminDb().from('aluna_privacy_requests').select('id', { head: true, count: 'exact' });
    return !error;
  } catch { return false; }
}

export async function createPrivacyRequest(input: NewPrivacyRequest) {
  if (!privacyRequestTypes.has(input.type) || input.details.length > 4000 ||
      (input.name?.length ?? 0) > 160) return null;
  const email = normalizePrivacyEmail(input.email);
  if (!email) return null;
  const db = adminDb();
  if (input.parentId) {
    if (!privacyIdPattern.test(input.parentId) || !input.userId) return null;
    const { data: parent, error } = await db.from('aluna_privacy_requests')
      .select('id').eq('id', input.parentId).eq('user_id', input.userId).maybeSingle();
    if (error || !parent) return null;
  }
  const { data, error } = await db.from('aluna_privacy_requests').insert({
    user_id: input.userId ?? null,
    parent_request_id: input.parentId ?? null,
    requester_email: email,
    requester_name: input.name?.trim() || null,
    request_type: input.type,
    details: input.details.trim(),
    export_scope: input.type === 'portability' || input.type === 'access'
      ? normalizeExportScope(input.scope ?? []) : [],
    verification_status: input.userId ? 'authenticated' : 'pending',
    status: input.userId ? 'new' : 'awaiting_verification',
    last_actor_id: input.userId ?? null,
  }).select('id').single();
  if (error || !data?.id) return null;
  return data.id as string;
}

export async function sendPrivacyVerification(requestId: string, email: string) {
  const token = newToken();
  const db = adminDb();
  const values = { token_hash: tokenHash(token), request_id: requestId,
    expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() };
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const result = await db.from('aluna_privacy_verification_tokens').insert({
    ...values, mailbox_fingerprint: secret ? privacyMailboxFingerprint(email, secret) : null,
  });
  if (['PGRST204','42703'].includes(result.error?.code ?? '')) {
    if ((await db.from('aluna_privacy_verification_tokens').insert(values)).error) return false;
  } else if (result.error) return false;
  let link: string;
  try { link = new URL(`/privacy/verify/${token}`, privacySiteOrigin()).toString(); }
  catch { return false; }
  const delivered = await sendPrivacyEmail(email, 'Verify your Aluna privacy request',
    `A privacy request was submitted using this email address. Request ID: ${requestId}. To verify control of the address and check status, open this link within 30 minutes:\n\n${link}\n\nIf you did not make this request, you can ignore this message. Do not share the link.\n\nAluna Privacy Support`);
  await db.from('aluna_privacy_request_events').insert({
    request_id: requestId, event_type: delivered ? 'verification_sent' : 'verification_failed',
  });
  return delivered;
}
