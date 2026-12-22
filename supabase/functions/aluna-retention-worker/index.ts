import { createClient } from 'npm:@supabase/supabase-js@2';
import { isRetentionWorkerAuthorized, processMediaClaims, retentionModeDecision } from '../_shared/retention-worker-core.mjs';

const BATCH_LIMIT = 25;
const STAGING_SUPABASE_URL = 'https://djqeobultuhpknunqgyc.supabase.co';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const secret = Deno.env.get('ALUNA_RETENTION_CRON_SECRET') ?? '';
  const operator = Deno.env.get('ALUNA_RETENTION_OPERATOR_ID') ?? '';
  const enabled = Deno.env.get('ALUNA_RETENTION_EXECUTION_ENABLED') === 'true';
  if (!isRetentionWorkerAuthorized(request.headers.get('authorization') ?? '', secret)) return json({ error: 'Unauthorized' }, 401);
  if (!uuid.test(operator)) return json({ error: 'Retention operator unavailable' }, 503);
  const body = await request.json().catch(() => ({})) as { mode?: unknown };
  const mode = retentionModeDecision(body.mode, enabled);
  if (mode === 'invalid') return json({ error: 'Invalid retention mode' }, 400);
  if (mode === 'inactive') return json({ error: 'Scheduled execution inactive' }, 409);

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (url !== STAGING_SUPABASE_URL || !key) return json({ error: 'Worker is not configured for the approved Staging project' }, 503);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  if (mode === 'dry-run') {
    const [credentials, signups, originals, reviewed, media, holds] = await Promise.all([
      db.rpc('aluna_dispose_expired_privacy_credentials', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: true }).single(),
      db.rpc('aluna_preview_unconfirmed_cleanup', { p_admin: operator, p_limit: BATCH_LIMIT }),
      db.rpc('aluna_clear_expired_original_grants', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: true }),
      db.rpc('aluna_clear_expired_reviewed_record_grants', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: true }),
      db.from('aluna_account_deletion_media').select('account_id', { count: 'exact', head: true })
        .lt('retry_count', 5).or('failure_category.is.null,failure_category.neq.protected_reference')
        .or(`retry_at.is.null,retry_at.lte.${new Date().toISOString()}`)
        .or(`lease_until.is.null,lease_until.lte.${new Date().toISOString()}`),
      db.from('aluna_retention_holds').select('id', { count: 'exact', head: true }).is('released_at', null)
        .lte('next_review_at', new Date().toISOString()),
    ]);
    if (credentials.error || signups.error || originals.error || reviewed.error || media.error || holds.error) {
      return json({ error: 'Retention preflight failed' }, 503);
    }
    return json({ mode: 'dry-run', limit: BATCH_LIMIT, credentials: credentials.data,
      originalGrantDigests: originals.data, reviewedRecordGrants: reviewed.data,
      b03AdvisoryCandidatesInBatch: (signups.data as unknown[] | null)?.length ?? 0,
      pendingMediaCandidates: media.count ?? 0, dueHolds: holds.count ?? 0 });
  }
  const lease = crypto.randomUUID();
  const started = await db.rpc('aluna_try_start_retention_run', { p_lease: lease });
  if (started.error) return json({ error: 'Retention lock unavailable' }, 503);
  if (started.data !== true) return json({ mode: 'skipped', reason: 'disabled_or_already_running' }, 200);

  try {
    const [credentialsPreview, signups, originalsPreview, reviewedPreview] = await Promise.all([
      db.rpc('aluna_dispose_expired_privacy_credentials', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: true }).single(),
      db.rpc('aluna_preview_unconfirmed_cleanup', { p_admin: operator, p_limit: BATCH_LIMIT }),
      db.rpc('aluna_clear_expired_original_grants', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: true }),
      db.rpc('aluna_clear_expired_reviewed_record_grants', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: true }),
    ]);
    if (credentialsPreview.error || signups.error || originalsPreview.error || reviewedPreview.error) {
      return json({ error: 'Retention preflight failed' }, 503);
    }

    const credentialRun = await db.rpc('aluna_dispose_expired_privacy_credentials', {
      p_admin: operator, p_limit: BATCH_LIMIT, p_preview: false,
    }).single();
    const credentialCounts = credentialRun.data as { verification_tokens?: number; download_digests?: number } | null;
    const originalRun = await db.rpc('aluna_clear_expired_original_grants', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: false });
    const reviewedRun = await db.rpc('aluna_clear_expired_reviewed_record_grants', { p_admin: operator, p_limit: BATCH_LIMIT, p_preview: false });
    const credentialFailed = Number(Boolean(credentialRun.error)) + Number(Boolean(originalRun.error)) + Number(Boolean(reviewedRun.error));
    const credentialCount = (credentialCounts?.verification_tokens ?? 0) + (credentialCounts?.download_digests ?? 0)
      + (typeof originalRun.data === 'number' ? originalRun.data : 0) + (typeof reviewedRun.data === 'number' ? reviewedRun.data : 0);
    const b22 = await db.rpc('aluna_record_retention_batch', { p_policy: 'B22', p_succeeded: credentialCount, p_failed: credentialFailed });

    const claimsResult = await db.rpc('aluna_claim_account_media_cleanup', { p_account: null, p_limit: BATCH_LIMIT, p_manual: false });
    let mediaRemoved = 0;
    let mediaFailures = 0;
    const accounts = new Set<string>();
    if (claimsResult.error) mediaFailures++;
    const claims = (claimsResult.data ?? []) as Array<{ account_id: string; bucket: string; object_path: string; lease: string }>;
    for (const claim of claims) {
      accounts.add(claim.account_id);
    }
    // The finish RPC verifies actual Storage absence before dropping each queue row.
    const mediaResult = await processMediaClaims(claims, {
      remove: async (bucket, paths) => {
        const deletion = await db.storage.from(bucket).remove(paths);
        return Boolean(deletion.error);
      },
      finish: (lease, storageFailed) => Promise.resolve(db.rpc('aluna_finish_account_media_cleanup', {
        p_lease: lease, p_storage_error: storageFailed,
      })) as Promise<{ data?: string; error?: unknown }>,
    });
    mediaRemoved = mediaResult.removed;
    mediaFailures += mediaResult.failed;
    for (const account of accounts) {
      const finalized = await db.rpc('aluna_finalize_account_deletion', { p_account: account });
      if (finalized.error || finalized.data === 'media_pending') mediaFailures++;
    }
    const b04 = await db.rpc('aluna_record_retention_batch', { p_policy: 'B04', p_succeeded: mediaRemoved, p_failed: mediaFailures });
    const notices = await db.rpc('aluna_queue_retention_notices', { p_limit: BATCH_LIMIT });

    return json({ mode: 'execute', limit: BATCH_LIMIT, b03AdvisoryCandidates: (signups.data as unknown[] | null)?.length ?? 0,
      credentials: credentialCounts, originalGrants: originalRun.data, reviewedRecordGrants: reviewedRun.data,
      mediaRemoved, mediaFailures, notices: notices.data,
      partialFailure: Boolean(credentialFailed || b22.error || claimsResult.error || mediaFailures || b04.error || notices.error) },
    credentialFailed || b22.error || claimsResult.error || mediaFailures || b04.error || notices.error ? 500 : 200);
  } catch {
    return json({ error: 'Retention run incomplete' }, 503);
  } finally {
    await Promise.resolve(db.rpc('aluna_finish_retention_run', { p_lease: lease })).catch(() => undefined);
  }
});
