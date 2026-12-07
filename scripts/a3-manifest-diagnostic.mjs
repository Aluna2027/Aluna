import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const branch = 'phase21/staging-operator-verification';
const stagingHost = 'djqeobultuhpknunqgyc.supabase.co';
if (process.env.VERCEL_ENV === 'preview' &&
    process.env.VERCEL_GIT_COMMIT_REF === branch &&
    new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://invalid.local').hostname === stagingHost) {
  const root = process.cwd();
  const file = join(root, '.next/server/app/(app)/feed/page_client-reference-manifest.js');
  const buildId = readFileSync(join(root, '.next/BUILD_ID'), 'utf8').trim();
  const bytes = readFileSync(file);
  if (bytes.length > 2_000_000) throw new Error('A3 manifest exceeds diagnostic size limit');
  const source = bytes.toString('utf8');
  const filenames = [...new Set(source.match(/(?:\/_next\/)?static\/(?:immutable\/)?(?:chunks\/|css\/)[A-Za-z0-9._\/-]+\.(?:js|css)/g) || [])].sort();
  if (filenames.length > 200) throw new Error('A3 manifest exceeds diagnostic path limit');
  console.info('A3_MANIFEST_DIAG ' + JSON.stringify({phase:'build', buildId,
    manifestSha256:createHash('sha256').update(bytes).digest('hex'),
    nextVersion:JSON.parse(readFileSync(join(root, 'node_modules/next/package.json'),'utf8')).version,
    pathCount:filenames.length, immutable:filenames.some(x=>x.includes('static/immutable/chunks/')),
    failingId:filenames.some(x=>x.endsWith('/0cl8d6s6xhuwa.js')), filenames}));
}
