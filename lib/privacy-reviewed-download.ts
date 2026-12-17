import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { readPrivacyDisclosureGrant } from '@/lib/privacy-disclosure-download';

export async function downloadReviewedRecords(request: NextRequest, id: string, external: boolean) {
  const headers = {
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'",
  };
  const deny = () => new NextResponse('Reviewed records unavailable. Check your authorization or contact privacy@aluna.org.',
    { status: 403, headers });
  const proof = await readPrivacyDisclosureGrant(request,id,external);
  if (!proof) return deny();
  const { data,error } = await proof.db.rpc('aluna_consume_reviewed_records',proof.grant);
  if (error || !data || !['access','portability'].includes(data.kind) || data.scope !== 'reviewed_selection') return deny();
  return NextResponse.json(data, { headers: {
    ...headers, 'Content-Disposition': `attachment; filename="aluna-${data.kind}-reviewed-records.json"`,
  } });
}
