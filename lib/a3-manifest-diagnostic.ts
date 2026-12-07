import 'server-only';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import nextPackage from 'next/package.json';

let reported = false;
export function reportA3FeedManifest() {
  if (reported || process.env.VERCEL_ENV !== 'preview' ||
      process.env.VERCEL_GIT_COMMIT_REF !== 'phase21/staging-operator-verification') return;
  let host = '';
  try { host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').hostname; } catch { return; }
  if (host !== 'djqeobultuhpknunqgyc.supabase.co') return;
  reported = true;
  try {
    const root = process.cwd();
    const file = join(root, '.next/server/app/(app)/feed/page_client-reference-manifest.js');
    const buildId = readFileSync(join(root, '.next/BUILD_ID'), 'utf8').trim();
    const bytes = readFileSync(file);
    if (bytes.length > 2_000_000) throw new Error('size_limit');
    const source = bytes.toString('utf8');
    const filenames = [...new Set(source.match(/(?:\/_next\/)?static\/(?:immutable\/)?(?:chunks\/|css\/)[A-Za-z0-9._\/-]+\.(?:js|css)/g) || [])].sort();
    if (filenames.length > 200) throw new Error('path_limit');
    console.info('A3_MANIFEST_DIAG ' + JSON.stringify({phase:'runtime', buildId,
      manifestSha256:createHash('sha256').update(bytes).digest('hex'), nextVersion:nextPackage.version,
      pathCount:filenames.length, immutable:filenames.some(x=>x.includes('static/immutable/chunks/')),
      failingId:filenames.some(x=>x.endsWith('/0cl8d6s6xhuwa.js')), filenames}));
  } catch (error) {
    console.info('A3_MANIFEST_DIAG ' + JSON.stringify({phase:'runtime',status:'unavailable',
      reason:error instanceof Error && ['size_limit','path_limit'].includes(error.message) ? error.message : 'file_unavailable'}));
  }
}
