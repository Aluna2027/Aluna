// Run directly against the existing local Supabase stack. Keep hosted projects out of this script.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { saveContributionEvidence } from '../../lib/contribution-evidence.ts';

const [storageContainer] = JSON.parse(execFileSync('docker', [
  '--host', 'unix:///var/run/docker.sock', 'inspect', 'supabase_storage_aluna-cloud',
], { stdio: ['ignore', 'pipe', 'ignore'] }));
assert.equal(storageContainer.Config.Labels['com.supabase.cli.project'], 'aluna-cloud');
const credential = name => {
  const part = storageContainer.Config.Env.find(value => value.startsWith(name+'='));
  assert.ok(part, 'missing local '+name);
  return part.slice(name.length+1);
};
const origin = 'http://127.0.0.1:54321';
const config = { SERVICE_ROLE_KEY: credential('SERVICE_KEY'), ANON_KEY: credential('ANON_KEY') };
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(origin, config.SERVICE_ROLE_KEY, options);
const anon = createClient(origin, config.ANON_KEY, options);
const fixtureIds = [];
const objectPaths = [];
const run = crypto.randomUUID();
const postId = crypto.randomUUID();
const contributionId = crypto.randomUUID();
let contributionOwner;
const cleanupErrors = [];
function checked(result, operation) {
  assert.ok(!result.error, operation + (result.error?.code ? ' (' + result.error.code + ')' : ''));
  return result.data;
}

async function member(role, storage) {
  const email = 'phase4-' + role + '-' + run + '@example.test';
  const password = crypto.randomUUID();
  const client = createClient(origin, config.ANON_KEY, storage
    ? { auth: { ...options.auth, persistSession: true, storage } }
    : options);
  const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'create synthetic user');
  fixtureIds.push(user.id);
  checked(await client.auth.signInWithPassword({ email, password }), 'synthetic sign-in');
  return { client, id: user.id };
}

try {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const author = await member('author', storage);
  const reader = await member('reader');
  const actor = checked(await admin.from('actors').select('id').eq('profile_id', author.id).single(), 'locate synthetic author actor');
  const restored = createClient(origin, config.ANON_KEY, { auth: { ...options.auth, persistSession: true, storage } });
  assert.equal(checked(await restored.auth.getUser(), 'restored authenticated user').user.id, author.id);
  const before = checked(await restored.auth.getSession(), 'restored session').session.refresh_token;
  const refreshed = checked(await restored.auth.refreshSession(), 'session refresh').session;
  assert.notEqual(refreshed.refresh_token, before);
  console.log('PASS local Auth-issued session restored and refresh token rotated');

  const pdf = new Blob(['%PDF-1.4\n% synthetic fixture\n%%EOF\n'], { type: 'application/pdf' });
  const evidence = author.id + '/' + run + '/fixture.pdf';
  objectPaths.push(['contribution-evidence', evidence]);
  checked(await restored.storage.from('contribution-evidence').upload(evidence, pdf), 'owner evidence upload');
  checked(await restored.storage.from('contribution-evidence').download(evidence), 'owner evidence download');
  assert.ok((await anon.storage.from('contribution-evidence').download(evidence)).error);
  assert.ok((await reader.client.storage.from('contribution-evidence').download(evidence)).error);
  const foreignPath = author.id + '/' + run + '/blocked.pdf';
  objectPaths.push(['contribution-evidence', foreignPath]);
  assert.ok((await reader.client.storage.from('contribution-evidence').upload(foreignPath, pdf)).error);
  console.log('PASS evidence bytes round trip, anon and non-owner reads denied, foreign path upload denied');

  contributionOwner = author.id;
  checked(await admin.from('contributions').insert({
    id: contributionId, actor_id: actor.id, contribution_type: 'data',
    title: 'Synthetic mobile proof test', description: 'Synthetic fixture for duplicate evidence recovery.',
  }), 'create local contribution fixture');
  const document = new File([pdf], 'recovery.pdf', { type: 'application/pdf' });
  assert.equal(await saveContributionEvidence(restored, author.id, contributionId, document), 'saved');
  const sameFile = new File([pdf], document.name, { type: 'application/pdf' });
  assert.equal(await saveContributionEvidence(restored, author.id, contributionId, sameFile), 'saved');
  const attached = checked(await restored.from('pr43_contribution_files').select('storage_path').eq('contribution_id', contributionId), 'read registered evidence');
  assert.equal(attached.length, 1);
  const objects = checked(await restored.storage.from('contribution-evidence').list(author.id + '/' + contributionId), 'read staged evidence objects');
  assert.equal(objects.length, 1);
  assert.ok((await reader.client.storage.from('contribution-evidence').download(attached[0].storage_path)).error);
  console.log('PASS reselected proof uses one real local Storage object and one metadata row, denied to an unrelated member');

  const row = { id: postId, actor_id: actor.id, body: 'Synthetic mobile fixture ' + run, visibility: 'followers' };
  checked(await restored.from('posts').insert(row), 'owner post creation');
  assert.equal((await restored.from('posts').insert(row)).error?.code, '23505');
  assert.deepEqual(checked(await reader.client.from('posts').select('id').eq('id', postId), 'non-follower query'), []);
  assert.ok((await reader.client.from('posts').insert({ ...row, id: crypto.randomUUID() })).error);
  console.log('PASS owner write, primary-key deduplication, non-follower denied, foreign actor denied');

  checked(await restored.auth.signOut({ scope: 'local' }), 'logout');
  assert.equal(checked(await restored.auth.getSession(), 'local session cleared').session, null);
  const revoked = await anon.auth.refreshSession({ refresh_token: refreshed.refresh_token });
  assert.ok(revoked.error);
  checked(await admin.auth.admin.updateUserById(reader.id, { ban_duration: '1h' }), 'suspend synthetic reader');
  const blockedPath = reader.id + '/' + run + '/blocked.pdf';
  objectPaths.push(['contribution-evidence', blockedPath]);
  assert.ok((await reader.client.storage.from('contribution-evidence').upload(blockedPath, pdf)).error);
  console.log('PASS logout cleared local session and revoked refresh, suspended account denied Storage write');
} finally {
  if (contributionOwner) {
    const bucket = admin.storage.from('contribution-evidence');
    const directory = contributionOwner + '/' + contributionId;
    const { data: objects, error } = await bucket.list(directory);
    if (error || objects?.length && (await bucket.remove(objects.map(item => directory + '/' + item.name))).error) {
      cleanupErrors.push('contribution evidence');
    }
    if ((await admin.from('pr43_contribution_files').delete().eq('contribution_id', contributionId)).error) cleanupErrors.push('contribution evidence metadata');
    if ((await admin.from('contributions').delete().eq('id', contributionId)).error) cleanupErrors.push('contribution');
  }
  for (const [bucket, path] of objectPaths) {
    if ((await admin.storage.from(bucket).remove([path])).error) cleanupErrors.push(bucket);
  }
  if ((await admin.from('posts').delete().eq('id', postId)).error) cleanupErrors.push('post');
  for (const id of fixtureIds) {
    if ((await admin.auth.admin.deleteUser(id)).error) cleanupErrors.push('account');
  }
  assert.deepEqual(cleanupErrors, [], 'synthetic fixture cleanup');
}
