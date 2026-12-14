'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createPrivacyRequest, sendPrivacyVerification, privacyIdPattern, privacyTokenPattern } from '@/lib/privacy-requests-server';
import { adminDb, tokenHash } from '@/lib/org-access';
import { privacyRequestTypes } from '@/lib/privacy';

const genericConfirmation = '/privacy/request?status=received';

export async function submitPublicPrivacyRequest(form: FormData) {
  if (String(form.get('website') ?? '')) redirect(genericConfirmation);
  const type = String(form.get('type') ?? '');
  if (!privacyRequestTypes.has(type)) redirect('/privacy/request?error=type');
  const email = String(form.get('email') ?? '');
  const name = String(form.get('name') ?? '');
  const details = String(form.get('details') ?? '');
  const id = await createPrivacyRequest({ type, email, name, details });
  if (id) await sendPrivacyVerification(id, email.trim().toLowerCase());
  redirect(genericConfirmation);
}

export async function submitMemberPrivacyRequest(form: FormData) {
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email) redirect('/login');
  const type = String(form.get('type') ?? '');
  if (!privacyRequestTypes.has(type) || type === 'deletion') redirect('/settings?privacy_error=type');
  const details = String(form.get('details') ?? '');
  const scope = form.getAll('scope').map(String);
  const parentId = String(form.get('parent_id') ?? '');
  if (parentId && (!privacyIdPattern.test(parentId) || type !== 'follow_up'))
    redirect('/settings?privacy_error=parent');
  const id = await createPrivacyRequest({ type, email: user.email, userId: user.id,
    details, scope, parentId: parentId || undefined });
  redirect(id ? '/settings?privacy_status=submitted#privacy-support' : '/settings?privacy_error=submit#privacy-support');
}

export async function verifyPrivacyEmail(form: FormData) {
  const token = String(form.get('token') ?? '');
  if (!privacyTokenPattern.test(token)) redirect('/privacy/request?error=verification');
  const { data, error } = await adminDb().rpc('aluna_consume_privacy_verification', { p_hash: tokenHash(token) });
  redirect(data && !error ? '/privacy/request?status=verified' : '/privacy/request?error=verification');
}
