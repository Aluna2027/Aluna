'use server';

import { redirect } from 'next/navigation';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { cleanDeletedAccountMedia } from '@/lib/account-deletion';
import { uuidPattern } from '@/lib/community-safety';

export async function retryAccountMediaCleanup(accountId: string) {
  await requireAlunaSuperAdmin();
  if (!uuidPattern.test(accountId)) redirect('/aluna-admin/moderation');
  const complete = await cleanDeletedAccountMedia(accountId).catch(() => false);
  redirect('/aluna-admin/moderation?cleanup=' + (complete ? 'complete' : 'pending'));
}
