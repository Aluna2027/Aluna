'use server';

import { redirect } from 'next/navigation';
import { isReportKind, reportCategories, reportPath, uuidPattern } from '@/lib/community-safety';
import { createClient } from '@/lib/supabase/server';

export async function submitCommunityReport(kind: string, id: string, form: FormData) {
  if (!isReportKind(kind) || !uuidPattern.test(id)) redirect('/feed');
  const path = reportPath(kind, id);
  const category = String(form.get('category') ?? '');
  const explanation = String(form.get('explanation') ?? '').trim();
  if (!Object.hasOwn(reportCategories, category) || explanation.length > 1500) {
    redirect(path + '?error=validation');
  }
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');

  const { error } = await client.rpc('aluna_submit_community_report', {
    p_kind: kind, p_target: id, p_category: category, p_explanation: explanation,
  });
  redirect(path + (error ? '?error=submit' : '?submitted=1'));
}
