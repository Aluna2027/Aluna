export function isRetentionWorkerAuthorized(authorization, secret) {
  if (!secret) return false;
  const encoder = new TextEncoder();
  const actual = encoder.encode(authorization ?? '');
  const expected = encoder.encode(`Bearer ${secret}`);
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < Math.max(actual.length, expected.length); i++) diff |= (actual[i] ?? 0) ^ (expected[i] ?? 0);
  return diff === 0;
}

export function retentionModeDecision(mode, enabled) {
  if (mode === 'dry-run') return 'dry-run';
  if (mode !== 'execute') return 'invalid';
  return enabled ? 'execute' : 'inactive';
}

export async function processMediaClaims(claims, { remove, finish }) {
  const byBucket = new Map();
  for (const claim of claims) byBucket.set(claim.bucket, [...(byBucket.get(claim.bucket) ?? []), claim]);
  let removed = 0;
  let failed = 0;
  for (const [bucket, batch] of byBucket) {
    let storageFailed = false;
    try {
      storageFailed = Boolean(await remove(bucket, batch.map((claim) => claim.object_path)));
    } catch {
      storageFailed = true;
    }
    const results = await Promise.all(batch.map((claim) => finish(claim.lease, storageFailed)));
    for (const result of results) {
      if (result?.error || result?.data !== 'removed') failed++;
      else removed++;
    }
  }
  return { removed, failed };
}
