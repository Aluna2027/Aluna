import 'server-only';

import { NextRequest } from 'next/server';
import { adminDb, tokenHash } from '@/lib/org-access';
import { createClient } from '@/lib/supabase/server';
import { passwordVerificationClient } from '@/lib/account-deletion';
import { privacyIdPattern, privacyTokenPattern } from '@/lib/privacy-requests-server';
import { privacyMailboxFingerprint, privacyStatusCookie, verifyPrivacyStatusProof } from '@/lib/privacy-status-proof';
import { samePrivacyDownloadOrigin } from '@/lib/privacy-download-origin';

export async function readPrivacyDisclosureGrant(request: NextRequest, id: string, external: boolean) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !privacyIdPattern.test(id) || !samePrivacyDownloadOrigin(request) ||
    request.headers.get('content-type') !== 'application/x-www-form-urlencoded') return null;

  let form: URLSearchParams;
  try {
    const reader = request.body?.getReader();
    if (!reader) return null;
    const decoder = new TextDecoder();
    let input = '';
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        return null;
      }
      input += decoder.decode(value, { stream: true });
    }
    form = new URLSearchParams(input + decoder.decode());
  } catch { return null; }
  const code = form.get('code')?.trim() ?? '';
  if (!privacyTokenPattern.test(code)) return null;
  const db = adminDb();
  let mailbox: string | null = null;
  let account: string | null = null;
  if (external) {
    const cookie = request.cookies.get(privacyStatusCookie)?.value;
    if (!verifyPrivacyStatusProof(cookie,id,secret)) return null;
    const { data, error } = await db.from('aluna_privacy_requests').select('requester_email').eq('id',id).maybeSingle();
    if (error || !data?.requester_email || !verifyPrivacyStatusProof(cookie,id,secret,undefined,
      privacyMailboxFingerprint(data.requester_email,secret))) return null;
    mailbox = data.requester_email;
  } else {
    const password = form.get('password');
    if (!password || password.length > 128) return null;
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user?.email) return null;
    const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error || (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2')) return null;
    const verifier = passwordVerificationClient();
    try {
      const verified = await verifier.auth.signInWithPassword({ email:user.email,password });
      if (verified.error || !verified.data.session || verified.data.user.id !== user.id) return null;
      account = user.id;
    } finally { await verifier.auth.signOut({ scope:'local' }); }
  }

  return { db, grant: { p_request:id, p_hash:tokenHash(code), p_user:account, p_mailbox:mailbox } };
}
