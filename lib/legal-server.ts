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
  const [acceptanceResult, privacyVersion] = await Promise.all([
    required.length
      ? client.from('aluna_legal_acceptances').select('slug, version').eq('user_id', userId)
      : Promise.resolve({ data: [], error: null }),
    currentPrivacyDocumentVersion(),
  ]);
  const { data, error } = acceptanceResult;
  if (error) throw new Error('Could not check legal document acceptances.');
  const missingAcceptance = required.filter(({ slug, version }) => !data.some((row) => row.slug === slug && row.version === version));
  if (!privacyVersion) return missingAcceptance;
  const { data: acknowledgements, error: acknowledgementError } = await client
    .from('aluna_legal_acknowledgements').select('version').eq('user_id', userId).eq('slug', 'privacy-policy');
  if (acknowledgementError) throw new Error('Could not check Privacy Policy acknowledgement.');
  return acknowledgements.some((row) => row.version === privacyVersion)
    ? missingAcceptance
    : [{ slug: 'privacy-policy', version: privacyVersion }, ...missingAcceptance];
}
