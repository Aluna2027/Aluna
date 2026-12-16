import { NextRequest, NextResponse } from 'next/server';
import { adminDb, tokenHash } from '@/lib/org-access';
import { privacyIdPattern, privacyTokenPattern } from '@/lib/privacy-requests-server';
import { privacyStatusCookie, verifyPrivacyStatusProof } from '@/lib/privacy-status-proof';

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function sameBrowserOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  try {
    const url = new URL(origin ?? '');
    const protocolAllowed = url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname));
    return protocolAllowed && url.origin === origin && url.host === request.headers.get('host');
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const deny = () => new NextResponse(
    'Supplement unavailable. Verify your email, check the code or contact privacy@aluna.org.',
    { status: 403, headers: privateHeaders },
  );
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || !privacyIdPattern.test(id) || !sameBrowserOrigin(request) ||
      !verifyPrivacyStatusProof(request.cookies.get(privacyStatusCookie)?.value, id, secret)) return deny();
  const formType = request.headers.get('content-type');
  if (formType !== 'application/x-www-form-urlencoded') return deny();
  const reader = request.body?.getReader();
  if (!reader) return deny();

  let size = 0;
  let input = '';
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 512) {
        await reader.cancel();
        return deny();
      }
      input += decoder.decode(value, { stream: true });
    }
  } catch {
    return deny();
  }
  input += decoder.decode();
  const token = new URLSearchParams(input).get('code')?.trim() ?? '';
  if (!privacyTokenPattern.test(token)) return deny();

  const { data, error } = await adminDb().rpc('aluna_consume_supplementary_disclosure', {
    p_request: id, p_hash: tokenHash(token),
  }).maybeSingle<{ body: string; request_type: 'access' | 'portability' }>();
  if (error || !data) return deny();
  const json = data.request_type === 'portability';
  return new NextResponse(data.body, { headers: {
    ...privateHeaders,
    'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="aluna-${data.request_type}-supplement.${json ? 'json' : 'txt'}"`,
  } });
}
