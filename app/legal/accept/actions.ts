'use server';

import { redirect } from 'next/navigation';
import { safeAuthDestination } from '@/lib/auth-next';
import { outstandingLegalDocuments } from '@/lib/legal-server';
import { createClient } from '@/lib/supabase/server';

export async function acceptCurrentLegalDocuments(form: FormData) {
  const next = safeAuthDestination(String(form.get('next') ?? ''));
  const retry = `/legal/accept?error=acceptance&next=${encodeURIComponent(next)}`;
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');

  const documents = await outstandingLegalDocuments(client, user.id);
  if (!documents.length) redirect(next);
  if (documents.some(({ slug, version }) => form.get(slug === 'privacy-policy' ? 'privacy-policy-consent' : slug) !== version)) redirect(retry);

  const privacy = documents.find(({ slug }) => slug === 'privacy-policy');
  if (privacy) {
    const { error } = await client.rpc('aluna_acknowledge_and_consent_privacy', { p_version: privacy.version });
    if (error) redirect(retry);
  }
  const acceptanceVersions = Object.fromEntries(documents
    .filter(({ slug }) => slug !== 'privacy-policy')
    .map(({ slug, version }) => [slug, version]));
  if (Object.keys(acceptanceVersions).length) {
    const { error } = await client.rpc('aluna_accept_legal_documents', { p_versions: acceptanceVersions });
    if (error) redirect(retry);
  }
  redirect(next);
}
