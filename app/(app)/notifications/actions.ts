'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { privacyIdPattern } from '@/lib/privacy-requests-server';

export async function viewNotification(form: FormData) {
  const id = String(form.get('id') ?? '');
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  if (!privacyIdPattern.test(id)) redirect('/notifications?error=read');

  const { data: item, error: lookupError } = await client.from('notifications').select('kind,target_id')
    .eq('id', id).maybeSingle();
  if (lookupError || !item) redirect('/notifications?error=read');
  let destination = String(form.get('destination') ?? '');
  if (['retention_hold_due','retention_media_review','privacy_delivery_review'].includes(item.kind)) {
    const { data: eligible, error } = await client.rpc('is_aluna_super_admin');
    if (error || eligible !== true || !privacyIdPattern.test(item.target_id ?? '')) redirect('/notifications?error=read');
    if (item.kind === 'privacy_delivery_review') destination = `/aluna-admin/privacy/${item.target_id}`;
    else if (item.kind === 'retention_hold_due') destination = `/aluna-admin/data-retention?hold_id=${item.target_id}#legal-holds`;
    else destination = `/aluna-admin/data-retention?media_account=${item.target_id}#media-cleanup`;
  } else if (!/^\/(?:posts\/[0-9a-f-]{36}|messages\?conversation=[0-9a-f-]{36}|organizations\/[0-9a-f-]{36}(?:\?tab=members&manage=1)?|people\/[0-9a-f-]{36}|profile|notifications)$/i.test(destination)) {
    redirect('/notifications?error=destination');
  }
  const { data, error } = await client.from('notifications').update({ is_read:true }).eq('id',id).select('id').maybeSingle();
  if (error || !data) redirect('/notifications?error=read');
  revalidatePath('/notifications');
  revalidatePath('/', 'layout');
  redirect(destination);
}
