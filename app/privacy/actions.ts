'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createPrivacyRequest, sendPrivacyVerification, privacyIdPattern, privacyTokenPattern, normalizePrivacyEmail } from '@/lib/privacy-requests-server';
import { adminDb, tokenHash } from '@/lib/org-access';
import { privacyRequestTypes } from '@/lib/privacy';
import { issuePrivacyStatusProof, privacyMailboxFingerprint, privacyStatusCookie } from '@/lib/privacy-status-proof';

const genericConfirmation = '/privacy/request?status=received';

export async function submitPublicPrivacyRequest(form: FormData) {
  if (String(form.get('website') ?? '')) redirect(genericConfirmation);
  const type = String(form.get('type') ?? '');
  if (!privacyRequestTypes.has(type)) redirect('/privacy/request?error=type');
  const email = String(form.get('email') ?? '');
  const name = String(form.get('name') ?? '');
  const details = String(form.get('details') ?? '');
  const id = await createPrivacyRequest({ type, email, name, details });
  if (!id) redirect('/privacy/request?error=submit');
  const delivered = await sendPrivacyVerification(id, email.trim().toLowerCase());
  redirect(`/privacy/request?status=${delivered ? 'received' : 'delivery-pending'}&request=${encodeURIComponent(id)}`);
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
  if (type === 'follow_up' && !privacyIdPattern.test(parentId))
    redirect('/settings?privacy_error=parent#privacy-support');
  if (parentId && (!privacyIdPattern.test(parentId) || type !== 'follow_up'))
    redirect('/settings?privacy_error=parent');
  const id = await createPrivacyRequest({ type, email: user.email, userId: user.id,
    details, scope, parentId: parentId || undefined });
  redirect(id ? `/settings?privacy_status=submitted&request=${encodeURIComponent(id)}#privacy-support` : '/settings?privacy_error=submit#privacy-support');
}

export async function verifyPrivacyEmail(form: FormData) {
  const token = String(form.get('token') ?? '');
  if (!privacyTokenPattern.test(token)) redirect('/privacy/request?error=verification');
  const db = adminDb();
  const hash = tokenHash(token);
  const { data: proof } = await db.from('aluna_privacy_verification_tokens').select('mailbox_fingerprint')
    .eq('token_hash',hash).maybeSingle();
  const { data, error } = await db.rpc('aluna_consume_privacy_verification', { p_hash: hash });
  if (data && !error && privacyIdPattern.test(data)) {
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const { data: dossier } = proof?.mailbox_fingerprint && secret
      ? await db.from('aluna_privacy_requests').select('requester_email').eq('id',data).maybeSingle() : { data: null };
    const mailbox = dossier?.requester_email && secret ? privacyMailboxFingerprint(dossier.requester_email,secret) : undefined;
    if (secret) (await cookies()).set(privacyStatusCookie, issuePrivacyStatusProof(data, secret, undefined,
      mailbox === proof?.mailbox_fingerprint ? mailbox : undefined), {
      httpOnly: true, secure: process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'production',
      sameSite: 'lax', path: '/privacy/status', maxAge: 15 * 60,
    });
    redirect(`/privacy/status/${data}`);
  }
  redirect('/privacy/request?error=verification');
}

export async function requestPrivacyStatusLink(form: FormData) {
  const id = String(form.get('id') ?? '');
  const email = normalizePrivacyEmail(String(form.get('email') ?? ''));
  if (privacyIdPattern.test(id) && email) {
    const db = adminDb();
    const { data: request } = await db.from('aluna_privacy_requests').select('id,requester_email').eq('id', id).maybeSingle();
    if (request?.requester_email?.toLowerCase() === email) {
      const { count } = await db.from('aluna_privacy_verification_tokens').select('token_hash', { count: 'exact', head: true })
        .eq('request_id', id).gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString());
      if (count != null && count < 3) await sendPrivacyVerification(id, email);
    }
  }
  redirect('/privacy/status?status=sent');
}

export async function submitProjectContinuityRequest(form: FormData) {
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user?.email) redirect('/login');

  const accepting = form.get('mode') === 'accept';
  const kind = String(form.get('project_kind') ?? '');
  const project = String(form.get('project_id') ?? '').trim().toLowerCase();
  const successor = String(form.get('successor_actor_id') ?? '').trim().toLowerCase();
  const hasProject = Boolean(kind || project || successor);
  const validProject = ['mesh','mission','campaign'].includes(kind)
    && privacyIdPattern.test(project) && privacyIdPattern.test(successor);
  if (form.get('confirmed') !== 'yes' || ((accepting || hasProject) && !validProject))
    redirect('/settings?privacy_error=stewardship#delete-account');

  const authorization = validProject ? `Stewardship authorization v1: ${kind} ${project} ${successor}` : '';
  const notes = String(form.get('details') ?? '').trim().slice(0, 3600);
  const details = accepting ? authorization : [authorization, notes].filter(Boolean).join('\n');
  const id = await createPrivacyRequest({
    type: accepting ? 'support' : 'deletion', email: user.email, userId: user.id, details,
  });
  redirect(id
    ? `/settings?privacy_status=submitted&request=${id}#delete-account`
    : '/settings?privacy_error=submit#delete-account');
}
