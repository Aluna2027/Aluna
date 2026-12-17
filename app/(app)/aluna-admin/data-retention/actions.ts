'use server';

import { redirect } from 'next/navigation';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { amsterdamDayStart } from '@/lib/amsterdam-time';
import { processAccountMediaBatch } from '@/lib/account-deletion';
import { dossierHref } from '@/lib/admin-dashboard';
import { privacyIdPattern } from '@/lib/privacy-requests-server';

export async function manageRetentionHold(form: FormData) {
  return saveRetentionHold(form);
}

export async function createDossierHold(policy: 'B14' | 'B15', record: string, context: string | undefined, form: FormData) {
  return saveRetentionHold(form, { policy, record, context });
}

async function saveRetentionHold(form: FormData, dossier?: { policy: 'B14' | 'B15'; record: string; context?: string }) {
  const { user, db } = await requireAlunaSuperAdmin();
  const action = dossier ? 'create' : String(form.get('action') ?? '');
  const policy = dossier?.policy ?? String(form.get('policy') ?? '');
  const record = dossier?.record ?? String(form.get('record') ?? '');
  const hold = String(form.get('hold') ?? '');
  const justification = String(form.get('justification') ?? '').trim();
  const condition = String(form.get('release_condition') ?? '').trim();
  const review = String(form.get('next_review_at') ?? '');
  const reviewDate = amsterdamDayStart(review);
  const back = dossier && privacyIdPattern.test(record)
    ? dossierHref(`/aluna-admin/${policy === 'B14' ? 'privacy' : 'moderation'}/${record}`, dossier.context ?? '')
    : '/aluna-admin/data-retention';
  const finish = (key: string, value: string) =>
    redirect(`${back}${back.includes('?') ? '&' : '?'}${dossier ? 'hold_' : ''}${key}=${value}#legal-holds`);
  if (!['create','review','release'].includes(action) || !['B14','B15'].includes(policy) ||
      !privacyIdPattern.test(record) || (action !== 'create' && !privacyIdPattern.test(hold)) ||
      justification.length < 20 || justification.length > 1000 ||
      (action === 'create' && (condition.length < 10 || condition.length > 500)) ||
      (action !== 'release' && !reviewDate)) {
    finish('error', 'invalid');
  }
  const { data, error } = await db.rpc('aluna_manage_retention_hold', {
    p_action: action, p_admin: user.id, p_policy: policy, p_record: record,
    p_justification: justification, p_release_condition: action === 'create' ? condition : null,
    p_next_review_at: action === 'release' ? null : reviewDate,
    p_hold: action === 'create' ? null : hold,
  });
  finish(error || !data ? 'error' : 'status', error || !data ? 'hold' : action);
}

export async function retryAccountMediaCleanup(accountId: string) {
  await requireAlunaSuperAdmin();
  if (!privacyIdPattern.test(accountId)) redirect('/aluna-admin/data-retention#media-cleanup');
  const result = await processAccountMediaBatch(accountId, 100, true).catch(() => null);
  const complete = result?.failed === 0 && result.mediaPending === false;
  redirect(`/aluna-admin/data-retention?cleanup=${complete ? 'complete' : 'pending'}#media-cleanup`);
}

export async function disposeRetentionDossier(policy: 'B14' | 'B15', record: string, form: FormData) {
  const { db, user } = await requireAlunaSuperAdmin();
  const back = '/aluna-admin/data-retention';
  const reason = String(form.get('reason') ?? '').trim();
  if (process.env.ALUNA_RETENTION_MANUAL_DISPOSITION_ENABLED !== 'true' ||
    !['B14', 'B15'].includes(policy) || !privacyIdPattern.test(record) || reason.length < 20 || reason.length > 1000) {
    redirect(back + '?disposition_result=unavailable#review');
  }
  const { data, error } = await db.rpc('aluna_dispose_retention_dossier', {
    p_admin: user.id, p_policy: policy, p_record: record, p_reason: reason, p_preview: false,
  });
  redirect(back + '?disposition_result=' + (!error && data === 'deleted' ? 'deleted' : 'unavailable') + '#review');
}
