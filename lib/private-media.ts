import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { supabaseConfig } from '@/lib/supabase/config';

const attachmentTypes = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'video/mp4', 'video/webm', 'video/quicktime',
  'application/pdf', 'application/msword', 'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export async function streamPrivateMedia(request: NextRequest, bucket: 'post-media' | 'message-media', path: string, parentId: string) {
  const parts = path.split('/');
  if (parts.length !== 3 || parts[1] !== parentId || parts.some((part) => !part || part === '.' || part === '..')) {
    return new NextResponse('Not found', { status: 404 });
  }

  // Privileged access occurs only AFTER the authenticated, RLS-filtered lookup.
  // Never return a bearer URL or credential to the caller.
  const { url } = supabaseConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    console.error('[PR54 private media] service credential unavailable');
    return new NextResponse('Media unavailable', { status: 500 });
  }
  const objectUrl = `${url}/storage/v1/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
  const headers = new Headers({ apikey: key, authorization: `Bearer ${key}` });
  const range = request.headers.get('range');
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return new NextResponse('Invalid range', { status: 416 });
  if (range) headers.set('range', range);
  const upstream = await fetch(objectUrl, { headers, cache: 'no-store', redirect: 'error', signal: request.signal });
  if (!upstream.ok || !upstream.body) {
    console.error('[PR54 private media] Storage response', { status: upstream.status, hasBody: Boolean(upstream.body) });
    const body = await upstream.text();
    let code = '';
    try { code = String(JSON.parse(body).error ?? JSON.parse(body).code ?? ''); } catch {}
    const safe = /^[a-z0-9_ -]{1,60}$/i.test(code) ? code : 'unknown';
    return new NextResponse('Media unavailable', {
      status: upstream.status || 404,
      headers: { 'x-aluna-storage-error': safe, 'x-aluna-storage-server': upstream.headers.get('server') ?? 'unknown' },
    });
  }

  const contentType = upstream.headers.get('content-type')?.split(';', 1)[0].toLowerCase();
  if (!contentType || !attachmentTypes.has(contentType)) {
    await upstream.body.cancel();
    return new NextResponse('Unsupported media type', { status: 415 });
  }
  const responseHeaders = new Headers({
    'content-security-policy': "sandbox; default-src 'none'",
    'cache-control': 'private, no-store',
    'content-type': contentType,
    'x-content-type-options': 'nosniff',
    'accept-ranges': 'bytes',
  });
  for (const name of ['content-length', 'content-range']) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
}
