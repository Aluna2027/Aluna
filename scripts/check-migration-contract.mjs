#!/usr/bin/env node
// CI-only, read-only migration integrity check. Never connects to a database.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const migrationDir = 'supabase/migrations';
const fail = (message) => { console.error('MIGRATION CONTRACT FAIL: ' + message); process.exitCode = 1; };
const run = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const names = readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort();
const versions = new Map();
for (const name of names) {
  const match = /^(\d{12,14})_([a-z0-9][a-z0-9_-]*)\.sql$/.exec(name);
  if (!match) { fail('Invalid migration filename: ' + name); continue; }
  const [, version] = match;
  if (versions.has(version)) fail('Duplicate migration version ' + version + ': ' + versions.get(version) + ' and ' + name);
  versions.set(version, name);
}

const base = process.env.MIGRATION_BASE_REF || 'origin/staging';
let ancestor;
try { ancestor = run('merge-base', 'HEAD', base); }
catch (error) {
  fail('Cannot determine merge base with ' + base + '; fetch full branch history first');
  process.exit(1);
}
const rows = run('diff', '--name-status', '--no-renames', ancestor, 'HEAD', '--', migrationDir)
  .split('\n').filter(Boolean);
const added = [];
for (const row of rows) {
  const [status, ...parts] = row.split('\t');
  const filename = parts.join('\t');
  if (status !== 'A') {
    fail('Existing migration modified or deleted (' + status + '): ' + filename + '. Use a NEW forward-only migration.');
    continue;
  }
  if (!filename.endsWith('.sql')) {
    fail('Unexpected added file in migrations directory: ' + filename);
    continue;
  }
  added.push(filename);
}
const baseNames = run('ls-tree', '-r', '--name-only', ancestor, '--', migrationDir)
  .split('\n').filter((name) => name.endsWith('.sql'));
const previousVersions = new Set(baseNames.map((name) => name.split('/').pop().split('_')[0]));
for (const file of added) {
  const name = file.split('/').pop();
  const version = name.split('_')[0];
  if (previousVersions.has(version)) fail('Added migration reuses a historical version: ' + file);
}
if (!process.exitCode) {
  console.log('MIGRATION CONTRACT PASS: ' + names.length + ' tracked migrations, ' + added.length + ' new; no historical edits or version collisions.');
  if (added.length) console.log('Added migrations:\n' + added.join('\n'));
  console.log('This checks repository history only. Hosted SQL execution, ledger registration, schema equivalence and authorization require separate verification.');
}
