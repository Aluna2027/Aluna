'use server';

import { redirect } from 'next/navigation';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { sendPrivacyEmail } from '@/lib/privacy-email';
import { privacySiteOrigin } from '@/lib/privacy-email';
import { newToken, tokenHash } from '@/lib/org-access';
import { responseDeadline, validDeadlineExtension } from '@/lib/privacy';

const statuses = new Set(['new','under_review','awaiting_verification','prepared','completed','denied']);
const verificationStatuses = new Set(['pending','authenticated','email_verified','manual_pending','manual_verified','failed']);
const verified = new Set(['authenticated','email_verified','manual_verified']);

export async function updatePrivacyRequest(form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  const mode = String(form.get('mode') ?? '');
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy?error=invalid');
  const back = `/aluna-admin/privacy/${id}`;
  const { data: current, error } = await db.from('aluna_privacy_requests').select('*').eq('id', id).single();
  if (error || !current) redirect('/aluna-admin/privacy?error=missing');
  const patch: Record<string, unknown> = { last_actor_id: user.id };
  let event: string | null = null;
  let summary = '';
  if (mode === 'assign') {
    const assigned = String(form.get('assigned_admin') ?? '');
    if (assigned && assigned !== user.id) redirect(back + '?error=assignment');
    patch.assigned_admin = assigned || null;
    event = 'assigned';
  } else if (mode === 'verification') {
    const value = String(form.get('verification_status') ?? '');
    if (!verificationStatuses.has(value)) redirect(back + '?error=verification');
    patch.verification_status = value;
    if (value === 'manual_verified') patch.status = 'new';
    event = value === 'manual_verified' ? 'manual_verified' : 'verification_rejected';
    summary = String(form.get('verification_reason') ?? '').trim().slice(0, 500);
    if (!summary) redirect(back + '?error=reason');
  } else if (mode === 'status') {
    const value = String(form.get('status') ?? '');
    if (!statuses.has(value) || ((value === 'completed' || value === 'prepared') && !verified.has(current.verification_status)))
      redirect(back + '?error=status');
    patch.status = value;
    patch.completed_at = value === 'completed' || value === 'denied' ? new Date().toISOString() : null;
    event = 'status_changed';
  } else if (mode === 'notes') {
    const notes = String(form.get('internal_notes') ?? '');
    if (notes.length > 8000) redirect(back + '?error=notes');
    patch.internal_notes = notes;
    event = 'status_changed';
    summary = 'Internal notes updated';
  } else if (mode === 'extension') {
    const months = Number(form.get('extension_months'));
    const reason = String(form.get('extension_reason') ?? '').trim();
    if (!validDeadlineExtension(current.submitted_at, current.extension_months, months, reason, new Date()))
      redirect(back + '?error=extension');
    const deadline = responseDeadline(current.submitted_at, months).toISOString();
    const notified = await sendPrivacyEmail(current.requester_email, 'Aluna privacy request deadline extension',
      `Request ${id}: we need more time because ${reason}\n\nThe new response deadline is ${deadline.slice(0, 10)}. This notification is sent within the initial response period. Reply to privacy@aluna.org for help.`);
    if (!notified) redirect(back + '?error=notification');
    patch.extension_months = months;
    patch.extension_reason = reason;
    patch.extension_notified_at = new Date().toISOString();
    patch.deadline_at = deadline;
    event = 'extension_notified';
    summary = `Deadline extended by ${months} month(s); reason communicated`;
  } else if (mode === 'response') {
    const response = String(form.get('public_response') ?? '').trim();
    if (!verified.has(current.verification_status) || !current.requester_email || response.length < 1 || response.length > 8000)
      redirect(back + '?error=response');
    patch.public_response = response;
    event = 'response_sent';
  } else if (mode === 'export') {
    if (!current.user_id || !['access','portability'].includes(current.request_type) ||
        !verified.has(current.verification_status)) redirect(back + '?error=export');
    const token = newToken();
    const expiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    patch.download_token_hash = tokenHash(token);
    patch.download_expires_at = expiry;
    patch.download_consumed_at = null;
    patch.status = 'prepared';
    const { error: preparedError } = await db.from('aluna_privacy_requests').update(patch).eq('id', id);
    if (preparedError) redirect(back + '?error=export');
    let url: string;
    try { url = new URL(`/privacy/export/${id}?token=${token}`, privacySiteOrigin()).toString(); }
    catch { redirect(back + '?error=origin'); }
    const delivered = await sendPrivacyEmail(current.requester_email, 'Your Aluna privacy export is ready',
      `Request ${id}: your one-time download link expires in 15 minutes. You must sign in and confirm your password.\n\n${url}\n\nIf you did not request this, contact privacy@aluna.org.`);
    if (!delivered) {
      await db.from('aluna_privacy_requests').update({ download_token_hash: null, download_expires_at: null, status: current.status, last_actor_id: user.id }).eq('id', id);
      await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id, event_type: 'response_failed', summary: 'Export delivery failed' });
      redirect(back + '?error=notification');
    }
    await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id, event_type: 'export_issued', summary: `One-time link expires ${expiry}` });
    redirect(back + '?status=export');
  } else redirect(back + '?error=action');
  const { error: updateError } = await db.from('aluna_privacy_requests').update(patch).eq('id', id);
  if (updateError) redirect(back + '?error=save');
  if (event && mode !== 'response') await db.from('aluna_privacy_request_events').insert({
    request_id: id, actor_id: user.id, event_type: event, summary,
  });
  if (mode === 'response') {
    const body = current.user_id
      ? `There is a response to your Aluna privacy request ${id}. Sign in to Account Settings to read it, or reply to privacy@aluna.org if you cannot sign in. Sensitive personal data is not included in this email.`
      : `Response to verified Aluna privacy request ${id}:\n\n${String(patch.public_response)}\n\nReply to privacy@aluna.org for help.`;
    const delivered = await sendPrivacyEmail(current.requester_email, 'Update on your Aluna privacy request',
      body);
    if (!delivered) {
      await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id, event_type: 'response_failed', summary: 'Email notification failed' });
      redirect(back + '?error=notification');
    }
    await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id, event_type: 'response_sent' });
  }
  redirect(back + '?status=saved');
}
