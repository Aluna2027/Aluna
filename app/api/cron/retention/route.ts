import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/org-access';
import { processAccountMediaBatch } from '@/lib/account-deletion';
import { privacyIdPattern } from '@/lib/privacy-requests-server';

const batchSize = 25;
const response = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: NextRequest) {
  const secret = process.env.ALUNA_RETENTION_CRON_SECRET;
  const authorization = request.headers.get('authorization') ?? '';
  const expected = Buffer.from(`Bearer ${secret ?? ''}`);
  const supplied = Buffer.from(authorization);
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return response({ error: 'Unauthorized' }, 401);
  }

  const operator = process.env.ALUNA_RETENTION_OPERATOR_ID ?? '';
  if (!privacyIdPattern.test(operator)) return response({ error: 'Retention operator unavailable' }, 503);
  const execute = request.nextUrl.searchParams.get('mode') === 'execute';
  if (execute && process.env.ALUNA_RETENTION_EXECUTION_ENABLED !== 'true') {
    return response({ error: 'Scheduled execution inactive' }, 409);
  }

  try {
    const db = adminDb();
    const [credentials, signups, originals, reviewed] = await Promise.all([
      db.rpc('aluna_dispose_expired_privacy_credentials', { p_admin: operator, p_limit: batchSize, p_preview: true }).single(),
      db.rpc('aluna_preview_unconfirmed_cleanup', { p_admin: operator, p_limit: batchSize }),
      db.rpc('aluna_clear_expired_original_grants', { p_admin: operator, p_limit: batchSize, p_preview: true }),
      db.rpc('aluna_clear_expired_reviewed_record_grants', { p_admin: operator, p_limit: batchSize, p_preview: true }),
    ]);
    if (credentials.error || signups.error || originals.error || reviewed.error) return response({ error: 'Retention preflight failed' }, 503);

    if (!execute) {
      const [media, holds] = await Promise.all([
        db.from('aluna_account_deletion_media').select('account_id', { count: 'exact', head: true })
          .lt('retry_count', 5).or('failure_category.is.null,failure_category.neq.protected_reference')
          .or(`retry_at.is.null,retry_at.lte.${new Date().toISOString()}`)
          .or(`lease_until.is.null,lease_until.lte.${new Date().toISOString()}`),
        db.from('aluna_retention_holds').select('id', { count: 'exact', head: true }).is('released_at', null)
          .lte('next_review_at', new Date().toISOString()),
      ]);
      if (media.error || holds.error) return response({ error: 'Retention counts unavailable' }, 503);
      return response({ mode: 'dry-run', limit: batchSize, credentials: credentials.data,
        originalGrantDigests: originals.data, reviewedRecordGrants: reviewed.data, signupCandidatesInBatch: signups.data.length, pendingMediaCandidates: media.count, dueHolds: holds.count });
    }

    const credentialRun = await db.rpc('aluna_dispose_expired_privacy_credentials', {
      p_admin: operator, p_limit: batchSize, p_preview: false,
    }).single<{ verification_tokens: number; download_digests: number }>();
    const originalRun = await db.rpc('aluna_clear_expired_original_grants', { p_admin: operator, p_limit: batchSize, p_preview: false });
    const reviewRun = await db.rpc('aluna_clear_expired_reviewed_record_grants', { p_admin: operator, p_limit: batchSize, p_preview: false });
    const credentialLog = await db.rpc('aluna_record_retention_batch', { p_policy: 'B22',
      p_succeeded: (credentialRun.data?.verification_tokens ?? 0) + (credentialRun.data?.download_digests ?? 0) + (originalRun.data ?? 0) + (reviewRun.data ?? 0),
      p_failed: Number(Boolean(credentialRun.error)) + Number(Boolean(originalRun.error)) + Number(Boolean(reviewRun.error)) });
    const media = await processAccountMediaBatch(null, batchSize);
    const mediaLog = await db.rpc('aluna_record_retention_batch', { p_policy: 'B04', p_succeeded: media.removed, p_failed: media.failed });
    const notices = await db.rpc('aluna_queue_retention_notices', { p_limit: batchSize });
    const failed = Boolean(credentialRun.error || originalRun.error || reviewRun.error || credentialLog.error || media.failed || mediaLog.error || notices.error);
    return response({ mode: 'execute', credentials: credentialRun.data, mediaRemoved: media.removed,
      mediaFailures: media.failed, notices: notices.data, partialFailure: failed }, failed ? 500 : 200);
  } catch {
    return response({ error: 'Retention run incomplete' }, 503);
  }
}
