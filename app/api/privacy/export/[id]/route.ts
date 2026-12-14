import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { passwordVerificationClient } from '@/lib/account-deletion';
import { adminDb, tokenHash } from '@/lib/org-access';
import { privacyIdPattern, privacyTokenPattern } from '@/lib/privacy-requests-server';
import { buildPrivacyExport } from '@/lib/privacy-export';
import { privacyCsv } from '@/lib/privacy';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const deny = () => new NextResponse('Export unavailable. Request a new link or contact privacy@aluna.org.', { status: 403, headers: { 'Cache-Control': 'no-store' } });
  if (!privacyIdPattern.test(id) || request.headers.get('origin') !== request.nextUrl.origin) return deny();
  const form = await request.formData();
  const token = String(form.get('token') ?? '');
  const password = String(form.get('password') ?? '');
  const format = String(form.get('format') ?? 'json');
  if (!privacyTokenPattern.test(token) || !password || password.length > 128 || !['json','csv'].includes(format)) return deny();
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user?.email) return deny();
  const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2')) return deny();
  const verifier = passwordVerificationClient();
  try {
    const proof = await verifier.auth.signInWithPassword({ email: user.email, password });
    if (proof.error || !proof.data.session || proof.data.user.id !== user.id) return deny();
    const db = adminDb();
    const { data: entry, error } = await db.from('aluna_privacy_requests')
      .select('id,user_id,request_type,export_scope,status,verification_status,download_token_hash,download_expires_at,download_consumed_at')
      .eq('id', id).eq('user_id', user.id).single();
    if (error || !entry || !['access','portability'].includes(entry.request_type) || entry.status !== 'prepared' ||
        !['authenticated','email_verified','manual_verified'].includes(entry.verification_status) ||
        entry.download_token_hash !== tokenHash(token) || entry.download_consumed_at ||
        !entry.download_expires_at || new Date(entry.download_expires_at).getTime() <= Date.now()) return deny();
    let payload: Record<string, unknown>;
    try { payload = await buildPrivacyExport(user, entry.request_type as 'access' | 'portability', entry.export_scope); }
    catch { return new NextResponse('Export needs supervised review. Contact privacy@aluna.org.', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
    const content = format === 'csv' ? privacyCsv(payload) : JSON.stringify(payload);
    const { data: consumed, error: consumeError } = await db.rpc('aluna_consume_privacy_download', {
      p_request: id, p_hash: tokenHash(token), p_user: user.id,
    });
    if (consumeError || consumed !== true) return deny();
    return new NextResponse(content, { status: 200, headers: {
      'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="aluna-${entry.request_type}-${id}.${format}"`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  } finally { await verifier.auth.signOut({ scope: 'local' }); }
}
