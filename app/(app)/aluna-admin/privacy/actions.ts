'use server';

import { redirect } from 'next/navigation';
import { dossierHref } from '@/lib/admin-dashboard';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { sendPrivacyEmail } from '@/lib/privacy-email';
import { privacySiteOrigin } from '@/lib/privacy-email';
import { newToken, tokenHash } from '@/lib/org-access';
import { responseDeadline, validDeadlineExtension } from '@/lib/privacy';

const statuses = new Set(['new','under_review','awaiting_verification','prepared','completed','denied']);
const verificationStatuses = new Set(['pending','authenticated','email_verified','manual_pending','manual_verified','failed']);
const verified = new Set(['authenticated','email_verified','manual_verified']);

export async function updatePrivacyRequest(context: string | undefined, form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  const mode = String(form.get('mode') ?? '');
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy?error=invalid');
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/privacy/${id}`, context, result));
  const { data: current, error } = await db.from('aluna_privacy_requests').select('*').eq('id', id).single();
  if (error || !current) redirect('/aluna-admin/privacy?error=missing');
  if (mode === 'response' || mode === 'retry_response') {
    let responseId: string;
    let responseBody: string;
    if (mode === 'response') {
      responseBody = String(form.get('public_response') ?? '').trim();
      if (!verified.has(current.verification_status) || !current.requester_email ||
          responseBody.length < 1 || responseBody.length > 8000) finish('error=response');
      const { data, error: recordError } = await db.rpc('aluna_record_privacy_response', {
        p_request: id, p_administrator: user.id, p_body: responseBody,
      });
      if (recordError || !data) return finish('error=save');
      responseId = data as string;
    } else {
      responseId = String(form.get('response_id') ?? '');
      if (!privacyIdPattern.test(responseId)) return finish('error=response');
      const { data, error: lookupError } = await db.from('aluna_privacy_responses')
        .select('body,delivery_status').eq('id', responseId).eq('request_id', id).eq('kind','response').single();
      if (lookupError || !data) return finish('error=response');
      if (data.delivery_status === 'delivered' || data.delivery_status === 'email') return finish('status=saved');
      responseBody = data.body;
    }
    if (current.user_id) {
      const { data: delivered, error: deliveryError } = await db.rpc('aluna_deliver_privacy_response', { p_response: responseId });
      if (!deliveryError && delivered === true) return finish('status=saved');
      await db.from('aluna_privacy_responses').update({ delivery_status: 'failed' }).eq('id', responseId);
      await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id,
        event_type: 'response_failed', summary: 'Private delivery failed; retry available' });
      return finish('error=notification');
    }
    const body = `A response to your verified Aluna privacy request ${id} is available through the secure request-status page. For help, reply to privacy@aluna.org.`;
    const delivered = await sendPrivacyEmail(current.requester_email, 'Update on your Aluna privacy request',
      body, `pr54-privacy-response-${responseId}`);
    await db.from('aluna_privacy_responses').update({
      delivery_status: delivered ? 'email' : 'failed', delivered_at: delivered ? new Date().toISOString() : null,
    }).eq('id', responseId);
    await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id,
      event_type: delivered ? 'response_sent' : 'response_failed',
      summary: delivered ? 'Email delivery accepted' : 'Delivery failed; retry available',
    });
    return finish(delivered ? 'status=saved' : 'error=notification');
  }
  const patch: Record<string, unknown> = { last_actor_id: user.id };
  let event: string | null = null;
  let summary = '';
  if (mode === 'assign') {
    const assigned = String(form.get('assigned_admin') ?? '');
    if (assigned) {
      const { data: eligible } = await db.from('aluna_super_admins').select('profile_id').eq('profile_id', assigned).maybeSingle();
      const { data: active } = await db.from('profiles').select('id').eq('id', assigned).maybeSingle();
      if (!eligible || !active) return finish('error=assignment');
      const { data: account, error: accountError } = await db.auth.admin.getUserById(assigned);
      if (accountError || !account.user || account.user.banned_until && new Date(account.user.banned_until).getTime() > Date.now()) return finish('error=assignment');
    }
    patch.assigned_admin = assigned || null;
    event = 'assigned';
  } else if (mode === 'verification') {
    const value = String(form.get('verification_status') ?? '');
    if (!verificationStatuses.has(value)) return finish('error=verification');
    patch.verification_status = value;
    if (value === 'manual_verified') patch.status = 'new';
    event = value === 'manual_verified' ? 'manual_verified' : 'verification_rejected';
    summary = String(form.get('verification_reason') ?? '').trim().slice(0, 500);
    if (!summary) return finish('error=reason');
  } else if (mode === 'status') {
    const value = String(form.get('status') ?? '');
    if (!statuses.has(value) || ((value === 'completed' || value === 'prepared') && !verified.has(current.verification_status)))
      return finish('error=status');
    patch.status = value;
    patch.completed_at = value === 'completed' || value === 'denied' ? new Date().toISOString() : null;
    event = 'status_changed';
  } else if (mode === 'notes') {
    const notes = String(form.get('internal_notes') ?? '');
    if (notes.length > 8000) return finish('error=notes');
    patch.internal_notes = notes;
    event = 'status_changed';
    summary = 'Internal notes updated';
  } else if (mode === 'extension' || mode === 'retry_extension') {
    let extensionId = String(form.get('extension_id') ?? '');
    let months: number;
    let reason: string;
    let deadline: string;
    if (mode === 'extension') {
      months = Number(form.get('extension_months'));
      reason = String(form.get('extension_reason') ?? '').trim();
      if (!current.user_id && !current.requester_email || !validDeadlineExtension(current.submitted_at,current.extension_months,months,reason,new Date()))
        return finish('error=extension');
      deadline = responseDeadline(current.submitted_at,months).toISOString();
      const { data: saved, error: saveError } = await db.from('aluna_privacy_responses').insert({
        request_id:id,administrator_id:user.id,kind:'extension',extension_months:months,extension_reason:reason,
        extension_deadline:deadline,body:`We need more time to process your privacy request. Reason: ${reason}. New deadline: ${deadline}.`,
      }).select('id').single();
      if (saveError || !saved) return finish('error=save');
      extensionId = saved.id;
    } else {
      if (!privacyIdPattern.test(extensionId)) return finish('error=extension');
      const { data: saved } = await db.from('aluna_privacy_responses').select('extension_months,extension_deadline,extension_reason,delivery_status')
        .eq('id',extensionId).eq('request_id',id).eq('kind','extension').single();
      if (!saved) return finish('error=extension');
      if (saved.delivery_status === 'delivered' || saved.delivery_status === 'email') return finish('status=saved');
      months = saved.extension_months;
      deadline = saved.extension_deadline;
      reason = saved.extension_reason;
    }
    let delivered = false;
    if (current.user_id) {
      const result = await db.rpc('aluna_deliver_privacy_response',{p_response:extensionId});
      delivered = !result.error && result.data === true;
    } else if (current.requester_email) {
      delivered = await sendPrivacyEmail(current.requester_email,'Aluna privacy request deadline extension',
        `A deadline update for request ${id} is available through the secure request-status page. Reason: ${reason}.`,
        `pr54-privacy-extension-${extensionId}`);
      if (delivered) await db.from('aluna_privacy_responses').update({delivery_status:'email',delivered_at:new Date().toISOString()}).eq('id',extensionId);
    }
    if (!delivered) {
      await db.from('aluna_privacy_responses').update({delivery_status:'failed'}).eq('id',extensionId);
      await db.from('aluna_privacy_request_events').insert({request_id:id,actor_id:user.id,event_type:'response_failed',summary:'Deadline communication failed; retry available'});
      return finish('error=notification');
    }
    const { error: updateError } = await db.from('aluna_privacy_requests').update({
      extension_months:months,extension_reason:reason,extension_notified_at:new Date().toISOString(),deadline_at:deadline,last_actor_id:user.id,
    }).eq('id',id).eq('extension_months',current.extension_months).select('id').single();
    if (updateError) return finish('error=save');
    await db.from('aluna_privacy_request_events').insert({request_id:id,actor_id:user.id,event_type:'extension_notified',summary:`Deadline extended to ${deadline}`});
    return finish('status=saved');
  } else if (mode === 'export') {
    if (!current.user_id || !['access','portability'].includes(current.request_type) ||
        !verified.has(current.verification_status)) finish('error=export');
    const token = newToken();
    const expiry = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    patch.download_token_hash = tokenHash(token);
    patch.download_expires_at = expiry;
    patch.download_consumed_at = null;
    patch.status = 'prepared';
    const { error: preparedError } = await db.from('aluna_privacy_requests').update(patch).eq('id', id);
    if (preparedError) return finish('error=export');
    let url: string;
    try { url = new URL(`/privacy/export/${id}?token=${token}`, privacySiteOrigin()).toString(); }
    catch { return finish('error=origin'); }
    const delivered = await sendPrivacyEmail(current.requester_email, 'Your Aluna privacy export is ready',
      `Request ${id}: your one-time download link expires in 15 minutes. You must sign in and confirm your password.\n\n${url}\n\nIf you did not request this, contact privacy@aluna.org.`);
    if (!delivered) {
      await db.from('aluna_privacy_requests').update({ download_token_hash: null, download_expires_at: null, status: current.status, last_actor_id: user.id }).eq('id', id);
      await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id, event_type: 'response_failed', summary: 'Export delivery failed' });
      return finish('error=notification');
    }
    await db.from('aluna_privacy_request_events').insert({ request_id: id, actor_id: user.id, event_type: 'export_issued', summary: `One-time link expires ${expiry}` });
    return finish('status=export');
  } else return finish('error=action');
  const { error: updateError } = await db.from('aluna_privacy_requests').update(patch).eq('id', id);
  if (updateError) return finish('error=save');
  if (event) await db.from('aluna_privacy_request_events').insert({
    request_id: id, actor_id: user.id, event_type: event, summary,
  });
  return finish('status=saved');
}

export async function recordDisclosureDecision(context: string | undefined, form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy?error=invalid');
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/privacy/${id}`, context, result));
  const scope = String(form.get('data_scope') ?? '').trim();
  const redaction = String(form.get('redaction_decision') ?? '').trim();
  const basis = String(form.get('legal_basis_assessment') ?? '').trim();
  const outcome = String(form.get('outcome') ?? '');
  const channel = String(form.get('delivery_channel') ?? '');
  const response = String(form.get('response_id') ?? '');
  if ([scope,redaction,basis].some(value => value.length < 10 || value.length > 1000) ||
      !['reviewed','offered','withheld'].includes(outcome) ||
      !['none','private_message','verified_status','one_time_export'].includes(channel) ||
      (response && !privacyIdPattern.test(response))) finish('error=disclosure');
  const { data, error } = await db.rpc('aluna_record_privacy_disclosure', {
    p_request:id,p_admin:user.id,p_scope:scope,p_redaction:redaction,p_basis:basis,
    p_outcome:outcome,p_channel:channel,p_response:response || null,
  });
  return finish(error || !data ? 'error=disclosure' : 'status=disclosure');
}

export async function manageSupplementaryDisclosure(context: string | undefined, form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy?error=invalid');
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/privacy/${id}`, context, result));
  if (form.get('mode') === 'revoke') {
    const { data, error } = await db.rpc('aluna_revoke_supplementary_disclosure', { p_request: id, p_admin: user.id });
    return finish(error || !data ? 'error=disclosure' : 'status=revoked');
  }

  let verificationUrl: string;
  try { verificationUrl = new URL('/privacy/status', privacySiteOrigin()).toString(); }
  catch { return finish('error=origin'); }

  const existing = String(form.get('existing_response') ?? '');
  if (existing && !privacyIdPattern.test(existing)) return finish('error=disclosure');
  const token = newToken();
  const hash = tokenHash(token);
  const { data: recipient, error } = await db.rpc('aluna_offer_supplementary_disclosure', {
    p_request: id, p_admin: user.id, p_hash: hash,
    p_body: String(form.get('supplement') ?? '').trim(),
    p_scope: String(form.get('data_scope') ?? '').trim(),
    p_redaction: String(form.get('redaction_decision') ?? '').trim(),
    p_basis: String(form.get('legal_basis_assessment') ?? '').trim(),
    p_existing_response: existing || null,
  });
  if (error || typeof recipient !== 'string') return finish('error=disclosure');
  const notified = await sendPrivacyEmail(recipient, 'Your Aluna privacy supplement is available',
    `Request ${id}. Open the status-link form and enter this request ID and your email address. Follow the verification email, then enter the code below within 15 minutes.\n\n${verificationUrl}\n\n${token}\n\nKeep this code private. For help, contact privacy@aluna.org.`,
    `pr54-supplement-${hash}`);
  if (!notified) {
    await db.rpc('aluna_revoke_supplementary_disclosure', { p_request: id, p_admin: user.id, p_expected_hash: hash });
  }
  await db.from('aluna_privacy_request_events').insert({
    request_id: id, actor_id: user.id, event_type: notified ? 'response_sent' : 'response_failed',
    summary: notified ? 'Supplementary code notification accepted by email provider' : 'Supplementary code notification failed',
  });
  return finish(notified ? 'status=supplement' : 'error=notification');
}

export async function recordPrivacyException(context: string | undefined, form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy?error=invalid');
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/privacy/${id}`, context, result));
  const amount = String(form.get('fee_cents') ?? '').trim();
  if (amount && !/^\d{1,9}$/.test(amount)) return finish('error=disclosure');
  const { error } = await db.rpc('aluna_record_privacy_exception', {
    p_request: id, p_admin: user.id, p_kind: String(form.get('decision_kind') ?? ''),
    p_scope: String(form.get('data_scope') ?? '').trim(),
    p_basis: String(form.get('legal_basis_assessment') ?? '').trim(),
    p_cost: amount ? Number(amount) : null,
  });
  return finish(error ? 'error=disclosure' : 'status=disclosure');
}

export async function transferDeletionStewardship(context: string | undefined, form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  if (!privacyIdPattern.test(id)) redirect('/aluna-admin/privacy?error=invalid');
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/privacy/${id}`, context, result));
  const consent = String(form.get('consent') ?? '').trim();
  const project = String(form.get('project') ?? '').trim();
  const successor = String(form.get('successor') ?? '').trim();
  const kind = String(form.get('project_kind') ?? '');
  if (![consent,project,successor].every(value => privacyIdPattern.test(value)) ||
      !['mesh','mission','campaign'].includes(kind)) return finish('error=stewardship');
  const { data, error } = await db.rpc('aluna_transfer_deletion_stewardship', {
    p_admin:user.id,p_deletion:id,p_consent:consent,p_kind:kind,p_project:project,p_successor:successor,
  });
  if (error) return finish('error=stewardship');
  return finish(data === 'transferred' ? 'status=stewardship' : `error=${data}`);
}
