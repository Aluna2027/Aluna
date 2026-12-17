import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { adminDb, tokenHash } from '@/lib/org-access';
import { createClient } from '@/lib/supabase/server';
import { passwordVerificationClient } from '@/lib/account-deletion';
import { privacyIdPattern, privacyTokenPattern } from '@/lib/privacy-requests-server';
import { privacyMailboxFingerprint, privacyStatusCookie, verifyPrivacyStatusProof } from '@/lib/privacy-status-proof';
import { samePrivacyDownloadOrigin } from '@/lib/privacy-download-origin';
import { supabaseConfig } from '@/lib/supabase/config';

export const originalFileHeaders = {
  'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
};
export type AuthorizedFile = { bucket: string; path: string; etag: string };

export async function downloadPrivacyOriginal(request: NextRequest, id: string, external: boolean) {
  const deny = () => new NextResponse('Original unavailable. Check your authorization or contact privacy@aluna.org.',
    { status: 403, headers:originalFileHeaders });
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !privacyIdPattern.test(id) || !samePrivacyDownloadOrigin(request) ||
    request.headers.get('content-type') !== 'application/x-www-form-urlencoded') return deny();

  let form: URLSearchParams;
  try {
    const reader = request.body?.getReader();
    if (!reader) return deny();
    const decoder = new TextDecoder();
    let input = '';
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        return deny();
      }
      input += decoder.decode(value, { stream: true });
    }
    form = new URLSearchParams(input + decoder.decode());
  } catch { return deny(); }
  const code = form.get('code')?.trim() ?? '';
  if (!privacyTokenPattern.test(code)) return deny();
  const db = adminDb();
  let mailbox: string | null = null;
  let account: string | null = null;
  if (external) {
    const cookie = request.cookies.get(privacyStatusCookie)?.value;
    if (!verifyPrivacyStatusProof(cookie,id,secret)) return deny();
    const { data, error } = await db.from('aluna_privacy_requests').select('requester_email').eq('id',id).maybeSingle();
    if (error || !data?.requester_email || !verifyPrivacyStatusProof(cookie,id,secret,undefined,
      privacyMailboxFingerprint(data.requester_email,secret))) return deny();
    mailbox = data.requester_email;
  } else {
    const password = form.get('password');
    if (!password || password.length > 128) return deny();
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user?.email) return deny();
    const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error || (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2')) return deny();
    const verifier = passwordVerificationClient();
    try {
      const verified = await verifier.auth.signInWithPassword({ email:user.email,password });
      if (verified.error || !verified.data.session || verified.data.user.id !== user.id) return deny();
      account = user.id;
    } finally { await verifier.auth.signOut({ scope:'local' }); }
  }

  const grant = { p_request:id, p_hash:tokenHash(code), p_user:account, p_mailbox:mailbox };
  const authorized = await db.rpc('aluna_authorize_original_download',{ ...grant, p_consume:false }).maybeSingle<AuthorizedFile>();
  if (authorized.error || !authorized.data) return deny();
  const { bucket,path,etag } = authorized.data;
  const upstream = await openPinnedOriginal(request,authorized.data);
  if (!upstream?.body) return deny();
  const consumed = await db.rpc('aluna_authorize_original_download',{ ...grant, p_consume:true }).maybeSingle<AuthorizedFile>();
  if (consumed.error || !consumed.data || consumed.data.etag !== etag ||
    consumed.data.path !== path || consumed.data.bucket !== bucket) {
    await upstream.body.cancel();
    return deny();
  }
  const logged = await db.from('aluna_privacy_request_events').insert({
    request_id:id, event_type:'export_downloaded', summary:'Reviewed original stream released by server to the authorized session',
  });
  if (logged.error) {
    await upstream.body.cancel();
    return deny();
  }
  return originalFileResponse(upstream,path);
}

export async function openPinnedOriginal(request: NextRequest, file: AuthorizedFile) {
  const { bucket,path,etag } = file;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  const parts = path.split('/');
  if (!['post-media','message-media','contribution-evidence'].includes(bucket) || parts.length !== 3 ||
    parts.some(part => !part || part === '.' || part === '..')) return null;
  const { url } = supabaseConfig();
  const upstream = await fetch(`${url}/storage/v1/object/${bucket}/${parts.map(encodeURIComponent).join('/')}`, {
    headers: { apikey:secret, authorization:`Bearer ${secret}`, 'If-Match':`"${etag}"` },
    cache:'no-store', redirect:'error', signal:request.signal,
  }).catch(() => null);
  if (!upstream?.ok || !upstream.body || upstream.headers.get('etag')?.replace(/^"|"$/g,'') !== etag) {
    await upstream?.body?.cancel();
    return null;
  }
  return upstream;
}

export function originalFileResponse(upstream: Response,path: string) {
  const extension = path.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toLowerCase() ?? 'bin';
  return new NextResponse(upstream.body, { headers: {
    ...originalFileHeaders, 'Content-Type':'application/octet-stream',
    'Content-Disposition':`attachment; filename="aluna-original.${extension}"`,
  } });
}
