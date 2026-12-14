'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { currentPrivacyDocumentVersion } from '@/lib/legal-server';

export async function acknowledgeCurrentPrivacy() {
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) redirect('/login');
  const version = await currentPrivacyDocumentVersion();
  if (!version) redirect('/settings?privacy_error=document#legal-documents');
  const { error: rpcError } = await client.rpc('aluna_acknowledge_privacy', { p_version: version });
  redirect(rpcError ? '/settings?privacy_error=acknowledgement#legal-documents' : '/settings?privacy_status=acknowledged#legal-documents');
}
