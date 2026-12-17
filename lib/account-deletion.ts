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

async function cleanLegacyAccountMedia(accountId: string) {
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

type CleanupClaim = { account_id: string; bucket: string; object_path: string; lease: string };

export async function processAccountMediaBatch(accountId: string | null, limit: number, manual = false) {
  const db = adminDb();
  const response = await db.rpc('aluna_claim_account_media_cleanup', { p_account: accountId, p_limit: limit, p_manual: manual });
  if (response.error) {
    return { unavailable: response.error.code === 'PGRST202', failed: 1, removed: 0 };
  }

  const claims = response.data as CleanupClaim[];
  const byBucket = new Map<string, CleanupClaim[]>();
  for (const claim of claims) byBucket.set(claim.bucket, [...(byBucket.get(claim.bucket) ?? []), claim]);
  let failed = 0;
  let removed = 0;
  for (const [bucket, batch] of byBucket) {
    const deletion = await db.storage.from(bucket).remove(batch.map(claim => claim.object_path))
      .catch(() => ({ error: true }));
    for (const claim of batch) {
      const completed = await db.rpc('aluna_finish_account_media_cleanup', {
        p_lease: claim.lease, p_storage_error: Boolean(deletion.error),
      });
      if (completed.error || completed.data !== 'removed') failed++;
      else removed++;
    }
  }
  const accounts = new Set(accountId ? [accountId, ...claims.map(claim => claim.account_id)] : claims.map(claim => claim.account_id));
  let mediaPending = false;
  for (const account of accounts) {
    const finalization = await db.rpc('aluna_finalize_account_deletion', { p_account: account });
    if (finalization.error) failed++;
    if (finalization.data === 'media_pending') mediaPending = true;
  }
  return { unavailable: false, failed, removed, mediaPending };
}

export async function cleanDeletedAccountMedia(accountId: string) {
  const result = await processAccountMediaBatch(accountId, 100);
  if (result.unavailable) return cleanLegacyAccountMedia(accountId);
  return result.failed === 0 && result.mediaPending === false;
}
