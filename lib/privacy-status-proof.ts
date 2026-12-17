import { createHmac, timingSafeEqual } from 'node:crypto';

export const privacyStatusCookie = 'aluna_privacy_status';
const context = 'aluna:privacy-status:v1';
const windowSeconds = 15 * 60;

function signature(payload: string, secret: string) {
  return createHmac('sha256', secret).update(context).update(payload).digest('base64url');
}

export function privacyMailboxFingerprint(mailbox: string, secret: string) {
  return createHmac('sha256', secret).update('aluna:privacy-mailbox:v1').update(mailbox.trim().toLowerCase()).digest('hex');
}

export function issuePrivacyStatusProof(requestId: string, secret: string, now = Math.floor(Date.now()/1000), mailboxFingerprint?: string) {
  const payload = Buffer.from(JSON.stringify({ id: requestId, exp: now + windowSeconds, mailbox: mailboxFingerprint })).toString('base64url');
  return `${payload}.${signature(payload, secret)}`;
}

export function verifyPrivacyStatusProof(value: string | undefined, requestId: string, secret: string,
  now = Math.floor(Date.now()/1000), mailboxFingerprint?: string) {
  if (!value || !requestId || !secret || value.length > 1000) return false;
  const [payload, sig, extra] = value.split('.');
  if (!payload || !sig || extra !== undefined) return false;
  try {
    const expected = Buffer.from(signature(payload, secret), 'base64url');
    const actual = Buffer.from(sig, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.id === requestId && (mailboxFingerprint === undefined || data.mailbox === mailboxFingerprint) && Number.isInteger(data.exp) && data.exp > now && data.exp <= now + windowSeconds;
  } catch { return false; }
}
