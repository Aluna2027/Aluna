import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { readPrivacyDisclosureGrant } from '@/lib/privacy-disclosure-download';
import { supabaseConfig } from '@/lib/supabase/config';

export const originalFileHeaders = {
  'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
};
export type AuthorizedFile = { bucket: string; path: string; etag: string };

export async function downloadPrivacyOriginal(request: NextRequest, id: string, external: boolean) {
  const deny = () => new NextResponse('Original unavailable. Check your authorization or contact privacy@aluna.org.',
    { status: 403, headers:originalFileHeaders });
  const proof = await readPrivacyDisclosureGrant(request,id,external);
  if (!proof) return deny();
  const { db,grant } = proof;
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
