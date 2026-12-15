'use server';

import { redirect } from 'next/navigation';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyIdPattern } from '@/lib/privacy-requests-server';

export async function manageRetentionHold(form: FormData) {
  const { user, db } = await requireAlunaSuperAdmin();
  const action = String(form.get('action') ?? '');
  const policy = String(form.get('policy') ?? '');
  const record = String(form.get('record') ?? '');
  const hold = String(form.get('hold') ?? '');
  const justification = String(form.get('justification') ?? '').trim();
  const condition = String(form.get('release_condition') ?? '').trim();
  const review = String(form.get('next_review_at') ?? '');
  const reviewDate = review ? new Date(review) : null;
  const back = '/aluna-admin/data-retention';
  if (!['create','review','release'].includes(action) || !['B14','B15'].includes(policy) ||
      !privacyIdPattern.test(record) || (action !== 'create' && !privacyIdPattern.test(hold)) ||
      justification.length < 20 || justification.length > 1000 ||
      (action === 'create' && (condition.length < 10 || condition.length > 500)) ||
      (action !== 'release' && (!reviewDate || Number.isNaN(reviewDate.getTime())))) {
    redirect(back + '?error=invalid');
  }
  const { data, error } = await db.rpc('aluna_manage_retention_hold', {
    p_action: action, p_admin: user.id, p_policy: policy, p_record: record,
    p_justification: justification, p_release_condition: action === 'create' ? condition : null,
    p_next_review_at: action === 'release' ? null : reviewDate!.toISOString(),
    p_hold: action === 'create' ? null : hold,
  });
  redirect(back + (error || !data ? '?error=hold' : '?status=' + action));
}
