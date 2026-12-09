import 'server-only';

import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import { acceptanceDocuments } from '@/lib/legal';
import { supabaseConfig } from '@/lib/supabase/config';

export function legalDocumentClient() {
  const { url, key } = supabaseConfig();
  return createSupabaseClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export async function currentAcceptanceDocuments(requiredOnly = false) {
  let query = legalDocumentClient().from('aluna_legal_documents')
    .select('slug, version, required_from').eq('is_current', true).in('slug', acceptanceDocuments);
  if (requiredOnly) query = query.lte('required_from', new Date().toISOString());
  const { data, error } = await query.order('slug');
  if (error) throw new Error('Could not load active legal document versions.');
  return data;
}

export async function currentPrivacyDocumentVersion() {
  const { data, error } = await legalDocumentClient().from('aluna_legal_documents')
    .select('version').eq('slug', 'privacy-policy').eq('is_current', true).maybeSingle();
  if (error) throw new Error('Could not load the current Privacy Policy version.');
  return data?.version ?? null;
}

export async function outstandingLegalDocuments(client: SupabaseClient, userId: string) {
  const required = await currentAcceptanceDocuments(true);
  if (!required.length) return [];
  const { data, error } = await client.from('aluna_legal_acceptances').select('slug, version').eq('user_id', userId);
  if (error) throw new Error('Could not check legal document acceptances.');
  return required.filter(({ slug, version }) => !data.some((row) => row.slug === slug && row.version === version));
}
