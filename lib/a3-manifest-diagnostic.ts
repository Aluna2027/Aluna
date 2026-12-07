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

export function a3FeedManifestMarker(): A3Marker | null {
  if (process.env.VERCEL_ENV !== 'preview') return null;
  let host = '';
  try { host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').hostname; } catch { /* guard marker below */ }
  if (host !== 'djqeobultuhpknunqgyc.supabase.co') return null;
  if (process.env.VERCEL_GIT_COMMIT_REF !== 'phase21/staging-operator-verification') {
    return { state: 'guard_unavailable' };
  }
  try {
    const root = process.cwd();
    const buildId = readFileSync(join(root, '.next/BUILD_ID'), 'utf8').trim();
    const bytes = readFileSync(join(root, '.next/server/app/(app)/feed/page_client-reference-manifest.js'));
    if (bytes.length > 2_000_000) return { state: 'manifest_unavailable' };
    const paths = [...new Set(bytes.toString('utf8').match(/(?:\/_next\/)?static\/(?:immutable\/)?(?:chunks\/|css\/)[A-Za-z0-9._\/-]+\.(?:js|css)/g) || [])];
    if (paths.length > 200) return { state: 'manifest_unavailable' };
    return { state: 'ok', buildId, nextVersion: nextPackage.version,
      manifestSha256: createHash('sha256').update(bytes).digest('hex'), pathCount: paths.length,
      immutable: paths.some(path => path.includes('static/immutable/chunks/')),
      failingId: paths.some(path => path.endsWith('/0cl8d6s6xhuwa.js')) };
  } catch {
    return { state: 'manifest_unavailable' };
  }
}
