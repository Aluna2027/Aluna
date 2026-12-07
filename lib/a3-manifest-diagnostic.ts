import 'server-only';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import nextPackage from 'next/package.json';

type A3Marker = {
  state: 'ok' | 'guard_unavailable' | 'manifest_unavailable';
  buildId?: string;
  nextVersion?: string;
  manifestSha256?: string;
  pathCount?: number;
  immutable?: boolean;
  failingId?: boolean;
};

export function a3DiagnosticStage(): 'off' | 'enabled' | 'guard_unavailable' {
  if (process.env.VERCEL_ENV !== 'preview') return 'off';
  let host = '';
  try { host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').hostname; } catch { /* bounded guard */ }
  const localFixture = process.env.VERCEL !== '1' && process.env.A3_LOCAL_DIAGNOSTIC_FIXTURE === '1' && host === '127.0.0.1';
  return process.env.VERCEL_GIT_COMMIT_REF === 'phase21/staging-operator-verification' &&
    (host === 'djqeobultuhpknunqgyc.supabase.co' || localFixture) ? 'enabled' : 'guard_unavailable';
}

export function a3FeedManifestMarker(): A3Marker | null {
  const stage = a3DiagnosticStage();
  if (stage === 'off') return null;
  if (stage === 'guard_unavailable') return { state: 'guard_unavailable' };
  try {
    const root = process.cwd();
    const buildId = readFileSync(join(root, '.next/BUILD_ID'), 'utf8').trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(buildId)) return { state: 'manifest_unavailable' };
    const localMissingFixture = process.env.VERCEL !== '1' && process.env.A3_LOCAL_DIAGNOSTIC_FIXTURE === '1' &&
      process.env.A3_LOCAL_DIAGNOSTIC_MISSING_MANIFEST === '1';
    const manifestPath = localMissingFixture ? '.next/a3-local-missing-manifest.js' :
      '.next/server/app/(app)/feed/page_client-reference-manifest.js';
    const bytes = readFileSync(join(root, manifestPath));
    if (bytes.length > 2_000_000) return { state: 'manifest_unavailable' };
    const paths = [...new Set(bytes.toString('utf8').match(/(?:\/_next\/)?static\/(?:immutable\/)?(?:chunks\/|css\/)[A-Za-z0-9._\/-]+\.(?:js|css)/g) || [])];
    if (paths.length > 200) return { state: 'manifest_unavailable' };
    return { state: 'ok', buildId, nextVersion: nextPackage.version.slice(0, 32),
      manifestSha256: createHash('sha256').update(bytes).digest('hex'), pathCount: paths.length,
      immutable: paths.some(path => path.includes('static/immutable/chunks/')),
      failingId: paths.some(path => path.endsWith('/0cl8d6s6xhuwa.js')) };
  } catch {
    return { state: 'manifest_unavailable' };
  }
}
