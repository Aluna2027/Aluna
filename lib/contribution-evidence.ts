import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export async function saveContributionEvidence(client: SupabaseClient, userId: string, contributionId: string, file: File) {
  const filename = file.name.slice(0, 200);
  const contentType = file.type;
  const scope = JSON.stringify([userId, contributionId, filename, contentType]);
  const evidenceHash = async (blob: Blob) => createHash('sha256').update(scope).update(Buffer.from(await blob.arrayBuffer())).digest('hex');
  const hash = await evidenceHash(file);
  const path = userId + '/' + contributionId + '/' + hash;
  const bucket = client.storage.from('contribution-evidence');
  const record = { contribution_id: contributionId, storage_path: path, filename, content_type: contentType };
  const registered = async () => {
    const { data, error } = await client.from('pr43_contribution_files')
      .select('id').eq('contribution_id', contributionId).eq('storage_path', path)
      .eq('filename', filename).eq('content_type', contentType).maybeSingle();
    return !error && Boolean(data);
  };

  const upload = await bucket.upload(path, file, { contentType, upsert: false });
  if (upload.error) {
    // An interrupted response may leave the original object in Storage.
    // Confirm its bytes before reusing it. The current user's Storage RLS applies.
    const { data: original, error: readError } = await bucket.download(path);
    if (readError || !original) return 'upload-unconfirmed';
    if (original.size !== file.size || await evidenceHash(original) !== hash) return 'file-conflict';
    if (await registered()) return 'saved';
  }

  const { error } = await client.from('pr43_contribution_files').insert(record);
  if (!error || await registered()) return 'saved';
  // The insert may still have committed. Keep the immutable object for reconciliation.
  return 'registration-unconfirmed';
}
