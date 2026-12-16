'use server';

import { redirect } from 'next/navigation';
import { dossierHref } from '@/lib/admin-dashboard';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { moderationActions, uuidPattern } from '@/lib/community-safety';

export async function reviewCommunityReport(id: string, context: string | undefined, form: FormData) {
  if (!uuidPattern.test(id)) redirect('/aluna-admin/moderation');
  const { client } = await requireAlunaSuperAdmin();
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/moderation/${id}`, context, result));
  const action = String(form.get('decision') ?? '');
  const reason = String(form.get('reason') ?? '').trim();
  if (!Object.hasOwn(moderationActions, action) || reason.length < 8 || reason.length > 500) {
    return finish('error=validation');
  }
  const { error } = await client.rpc('aluna_review_community_report', {
    p_report: id, p_action: action, p_reason: reason,
  });
  return finish(error ? 'error=decision' : 'status=saved');
}

export async function updateModerationDossier(context: string | undefined, form: FormData) {
  const { user, db, client } = await requireAlunaSuperAdmin();
  const id = String(form.get('id') ?? '');
  const mode = String(form.get('mode') ?? '');
  if (!uuidPattern.test(id)) redirect('/aluna-admin/moderation');
  const finish = (result: string) => redirect(dossierHref(`/aluna-admin/moderation/${id}`, context, result));
  const { data: report } = await db.from('aluna_community_reports').select('*').eq('id', id).maybeSingle();
  if (!report) return finish('error=missing');
  if (mode === 'assign') {
    const assigned = String(form.get('assigned_admin') ?? '');
    if (assigned) {
      if (!uuidPattern.test(assigned)) return finish('error=assignment');
      const { data: eligible } = await db.from('aluna_super_admins').select('profile_id').eq('profile_id', assigned).maybeSingle();
      if (!eligible) return finish('error=assignment');
      const { data: account, error: accountError } = await db.auth.admin.getUserById(assigned);
      if (accountError || !account.user || account.user.banned_until && new Date(account.user.banned_until).getTime() > Date.now()) return finish('error=assignment');
    }
    const { error } = await db.from('aluna_community_reports').update({ assigned_admin: assigned || null }).eq('id', id);
    if (error) return finish('error=save');
    await db.from('aluna_moderation_dossier_events').insert({ report_id:id,administrator_id:user.id,event_type:'assigned',summary:assigned ? 'Assigned administrator' : 'Assignment removed' });
  } else if (mode === 'notes') {
    const notes = String(form.get('internal_notes') ?? '');
    if (notes.length > 8000) return finish('error=notes');
    const { error } = await db.from('aluna_community_reports').update({ internal_notes:notes }).eq('id',id);
    if (error) return finish('error=save');
    await db.from('aluna_moderation_dossier_events').insert({ report_id:id,administrator_id:user.id,event_type:'notes',summary:'Private notes updated' });
  } else if (mode === 'status') {
    const status = String(form.get('processing_status') ?? '');
    const reason = String(form.get('reason') ?? '').trim();
    if (!['pending','under_review','resolved'].includes(status) || reason.length < 8 || reason.length > 500) return finish('error=status');
    if (status === 'pending') {
      const { error } = await db.from('aluna_community_reports').update({status:'pending'}).eq('id',id);
      if (error) return finish('error=status');
    } else {
      const { error } = await client.rpc('aluna_review_community_report',{ p_report:id,p_action:status,p_reason:reason });
      if (error) return finish('error=status');
    }
    await db.from('aluna_moderation_dossier_events').insert({ report_id:id,administrator_id:user.id,event_type:'status',summary:`Status changed to ${status}` });
  } else if (mode === 'extension' || mode === 'retry_extension') {
    let responseId = String(form.get('response_id') ?? '');
    if (mode === 'extension') {
      const days = Number(form.get('extra_days'));
      const reason = String(form.get('reason') ?? '').trim();
      if (!Number.isInteger(days) || days < 1 || days > 365 || reason.length < 10 || reason.length > 500) return finish('error=extension');
      const { data, error } = await db.rpc('aluna_record_moderation_extension',{
        p_report:id,p_administrator:user.id,p_extra_days:days,p_reason:reason,
      });
      if (error || !data) return finish('error=extension');
      responseId = data as string;
    } else if (!uuidPattern.test(responseId)) return finish('error=extension');
    const delivery = await db.rpc('aluna_deliver_moderation_response',{p_response:responseId});
    if (delivery.error || delivery.data !== true) {
      await db.from('aluna_moderation_dossier_events').insert({report_id:id,administrator_id:user.id,event_type:'extension_failed',summary:'Extension delivery failed; retry available'});
      return finish('error=delivery');
    }
    const finalized = await db.rpc('aluna_finalize_moderation_extension',{p_response:responseId});
    if (finalized.error || finalized.data !== true) return finish('error=extension');
  } else if (mode === 'response' || mode === 'retry_response') {
    let responseId = String(form.get('response_id') ?? '');
    if (mode === 'response') {
      const body = String(form.get('body') ?? '').trim();
      if (!report.reporter_id || body.length < 1 || body.length > 8000) return finish('error=response');
      const { data, error } = await db.rpc('aluna_record_moderation_response',{p_report:id,p_administrator:user.id,p_body:body});
      if (error || !data) return finish('error=save');
      responseId = data as string;
    } else if (!uuidPattern.test(responseId)) return finish('error=response');
    const { data, error } = await db.rpc('aluna_deliver_moderation_response',{p_response:responseId});
    if (error || data !== true) {
      await db.from('aluna_moderation_responses').update({delivery_status:'failed'}).eq('id',responseId).eq('report_id',id);
      await db.from('aluna_moderation_dossier_events').insert({report_id:id,administrator_id:user.id,event_type:'response_failed',summary:'Delivery failed; retry available'});
      return finish('error=delivery');
    }
  } else return finish('error=action');
  return finish('status=saved');
}
