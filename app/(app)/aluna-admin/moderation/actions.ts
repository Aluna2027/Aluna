'use server';

import { redirect } from 'next/navigation';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { moderationActions, uuidPattern } from '@/lib/community-safety';

export async function reviewCommunityReport(id: string, form: FormData) {
  if (!uuidPattern.test(id)) redirect('/aluna-admin/moderation');
  const { client } = await requireAlunaSuperAdmin();
  const path = `/aluna-admin/moderation/${id}`;
  const action = String(form.get('decision') ?? '');
  const reason = String(form.get('reason') ?? '').trim();
  if (!Object.hasOwn(moderationActions, action) || reason.length < 8 || reason.length > 500) {
    redirect(path + '?error=validation');
  }
  const { error } = await client.rpc('aluna_review_community_report', {
    p_report: id, p_action: action, p_reason: reason,
  });
  redirect(path + (error ? '?error=decision' : '?status=saved'));
}
