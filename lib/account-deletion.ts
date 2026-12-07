import 'server-only';

import { createClient } from '@supabase/supabase-js';
import { adminDb } from '@/lib/org-access';
import { supabaseConfig } from '@/lib/supabase/config';

export function passwordVerificationClient() {
  const { url, key } = supabaseConfig();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function cleanDeletedAccountMedia(accountId: string) {
  const db = adminDb();
  const { data: objects, error } = await db.from('aluna_account_deletion_media').select('bucket, object_path')
    .eq('account_id', accountId).order('bucket').order('object_path').limit(100);
  if (error) return false;

  let batchSucceeded = true;
  const buckets = new Map<string, string[]>();
  for (const { bucket, object_path } of objects) {
    const paths = buckets.get(bucket) ?? [];
    paths.push(object_path);
    buckets.set(bucket, paths);
  }
  for (const [bucket, paths] of buckets) {
    const deletion = await db.storage.from(bucket).remove(paths);
    if (deletion.error) {
      batchSucceeded = false;
      continue;
    }
    const result = await db.from('aluna_account_deletion_media').delete()
      .eq('account_id', accountId).eq('bucket', bucket).in('object_path', paths);
    if (result.error) batchSucceeded = false;
  }
  if (!batchSucceeded) return false;
  // The finalizer checks the remaining queue, including after a full batch.
  const finalization = await db.rpc('aluna_finalize_account_deletion', { p_account: accountId });
  return !finalization.error && finalization.data !== 'media_pending';
}
