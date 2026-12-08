#!/usr/bin/env node
// Forward-only migration change guard for PR #54 and subsequent PRs.
// This is a repository-change check, not an authorization to deploy SQL.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const dir = 'supabase/migrations';
const base = process.env.MIGRATION_BASE_REF || 'origin/staging';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const errors = [];
const files = readdirSync(dir).filter((x) => x.endsWith('.sql'));
const versions = new Map();

for (const name of files) {
  const match = /^(\\d{14})_[a-z0-9][a-z0-9_]*\\.sql$/.exec(name);
  if (!match) {
    // Pre-PR54 history is intentionally preserved, including old 12-digit versions.
    continue;
  }
  const names = versions.get(match[1]) || [];
  names.push(name);
  versions.set(match[1], names);
}
for (const [version, names] of versions) {
  if (names.length > 1) errors.push('Duplicate migration version ' + version + ': ' + names.join(', '));
}

let changes = [];
try {
  const mergeBase = git('merge-base', base, 'HEAD');
  const raw = git('diff', '--name-status', '--no-ext-diff', mergeBase, 'HEAD', '--', dir);
  changes = raw ? raw.split('\\n') : [];
} catch (error) {
  console.error('Migration guard cannot resolve its base: ' + base);
  process.exit(2);
}

for (const line of changes) {
  const parts = line.split('\\t');
  const status = parts[0];
  const filename = parts[parts.length - 1];
  if (!filename.endsWith('.sql')) continue;
  if (status !== 'A') {
    errors.push('Existing migration changed, removed, copied, or renamed: ' + line);
    continue;
  }
  const name = filename.slice(dir.length + 1);
  if (!/^(\\d{14})_[a-z0-9][a-z0-9_]*\\.sql$/.test(name)) {
    errors.push('New migration requires a unique 14-digit timestamp and snake_case name: ' + name);
  }
  if (name.slice(0,14) < '20261205090000') {
    errors.push('New migration version predates PR #54 forward-only boundary: ' + name);
  }
}

if (errors.length) {
  console.error('MIGRATION POLICY FAIL\\n' + errors.map(x => '- ' + x).join('\\n'));
  process.exit(1);
}
console.log('MIGRATION POLICY PASS: only append-only new migrations, valid names and unique 14-digit versions.');
console.log('This check does NOT establish hosted ledger alignment or approve any remote SQL execution.');
