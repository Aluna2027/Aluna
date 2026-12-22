import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const compiled = ts.transpileModule(readFileSync(new URL('../../lib/account-deletion.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const account = 'deleted-fixture';

function setup(initialQueue = [
  ['avatars', ['private/avatar.png']],
  ['post-media', ['private/post.png']],
]) {
  const queued = new Map(initialQueue);
  const removeCalls = [];
  const leases = new Map();
  const rpcCalls = [];
  let nextLease = 0;
  let finalizeCalls = 0;
  let storageUnavailable = true;
  let loseQueueAcknowledgement = false;
  const db = {
    from: () => { throw new Error('Legacy media queue access is not expected'); },
    storage: {
      from: (bucket) => ({
        remove: async (paths) => {
          removeCalls.push([bucket, [...paths]]);
          return { error: storageUnavailable && bucket === 'avatars' ? new Error('Storage unavailable') : null };
        },
      }),
    },
    rpc: async (name, args) => {
      rpcCalls.push(name);
      if (name === 'aluna_claim_account_media_cleanup') {
        assert.equal(args.p_account, account);
        assert.equal(args.p_limit, 100);
        assert.equal(args.p_manual, false);
        const claims = [...queued].flatMap(([bucket, paths]) => paths.map((object_path) => ({
          account_id: account, bucket, object_path, lease: `lease-${++nextLease}`,
        }))).slice(0, args.p_limit);
        for (const claim of claims) leases.set(claim.lease, claim);
        return { data: claims, error: null };
      }
      if (name === 'aluna_finish_account_media_cleanup') {
        const claim = leases.get(args.p_lease);
        assert.ok(claim, 'Only a claimed object may be finished');
        assert.equal(typeof args.p_storage_error, 'boolean');
        leases.delete(args.p_lease);
        if (loseQueueAcknowledgement) return { data: null, error: new Error('Queue update unavailable') };
        if (args.p_storage_error) return { data: 'storage_error', error: null };
        const pending = queued.get(claim.bucket);
        assert.ok(pending?.includes(claim.object_path));
        const remaining = pending.filter(path => path !== claim.object_path);
        if (remaining.length) queued.set(claim.bucket, remaining);
        else queued.delete(claim.bucket);
        return { data: 'removed', error: null };
      }
      assert.equal(name, 'aluna_finalize_account_deletion');
      assert.equal(args.p_account, account);
      assert.equal(leases.size, 0, 'Finalization follows every claim acknowledgement');
      if (queued.size) return { data: 'media_pending', error: null };
      finalizeCalls++;
      return { data: 'removed', error: null };
    },
  };
  const compiledModule = { exports: {} };
  runInNewContext(compiled, {
    exports: compiledModule.exports,
    require: (name) => {
      if (name === '@/lib/org-access') return { adminDb: () => db };
      if (['server-only', '@supabase/supabase-js', '@/lib/supabase/config'].includes(name)) return {};
      throw Error('Unexpected dependency ' + name);
    },
  });
  return {
    run: () => compiledModule.exports.cleanDeletedAccountMedia(account),
    recoverStorage: () => { storageUnavailable = false; },
    setQueueUnavailable: (value) => { loseQueueAcknowledgement = value; },
    queued, removeCalls, rpcCalls,
    finalized: () => finalizeCalls,
  };
}

test('Storage outage retains only failed cleanup and retries it before finalization', async () => {
  const task = setup();
  assert.equal(await task.run(), false);
  assert.deepEqual([...task.queued.keys()], ['avatars']);
  assert.equal(task.finalized(), 0);
  assert.deepEqual(task.rpcCalls, [
    'aluna_claim_account_media_cleanup',
    'aluna_finish_account_media_cleanup', 'aluna_finish_account_media_cleanup',
    'aluna_finalize_account_deletion',
  ]);

  task.recoverStorage();
  assert.equal(await task.run(), true);
  assert.deepEqual(task.removeCalls, [
    ['avatars', ['private/avatar.png']], ['post-media', ['private/post.png']], ['avatars', ['private/avatar.png']],
  ]);
  assert.equal(task.finalized(), 1);
  assert.equal(task.rpcCalls.filter(name => name === 'aluna_claim_account_media_cleanup').length, 2);
  assert.equal(task.rpcCalls.filter(name => name === 'aluna_finish_account_media_cleanup').length, 3);
});

test('retry tolerates a lost queue acknowledgement after successful Storage deletion', async () => {
  const task = setup();
  task.recoverStorage();
  task.setQueueUnavailable(true);
  assert.equal(await task.run(), false);
  assert.equal(task.queued.size, 2);
  assert.equal(task.finalized(), 0);
  assert.equal(task.rpcCalls.filter(name => name === 'aluna_finish_account_media_cleanup').length, 2);

  task.setQueueUnavailable(false);
  assert.equal(await task.run(), true);
  assert.equal(task.queued.size, 0);
  assert.equal(task.finalized(), 1);
  assert.deepEqual(task.removeCalls, [
    ['avatars', ['private/avatar.png']], ['post-media', ['private/post.png']],
    ['avatars', ['private/avatar.png']], ['post-media', ['private/post.png']],
  ]);
});

test('a full cleanup batch finalizes immediately when it empties the queue', async () => {
  const paths = Array.from({ length: 100 }, (_, index) => `private/post-${index}.png`);
  const task = setup([['post-media', paths]]);
  assert.equal(await task.run(), true);
  assert.deepEqual(task.removeCalls, [['post-media', paths]]);
  assert.equal(task.finalized(), 1);
  assert.equal(task.rpcCalls.filter(name => name === 'aluna_finish_account_media_cleanup').length, 100);
});

test('a full cleanup batch leaves the account pending while files remain', async () => {
  const paths = Array.from({ length: 101 }, (_, index) => `private/post-${index}.png`);
  const task = setup([['post-media', paths]]);
  assert.equal(await task.run(), false);
  assert.deepEqual(task.queued.get('post-media'), paths.slice(100));
  assert.equal(task.finalized(), 0);
  assert.deepEqual(task.removeCalls, [['post-media', paths.slice(0, 100)]]);
  assert.equal(await task.run(), true);
  assert.equal(task.finalized(), 1);
  assert.deepEqual(task.removeCalls[1], ['post-media', paths.slice(100)]);
  assert.equal(task.rpcCalls.filter(name => name === 'aluna_finish_account_media_cleanup').length, 101);
});
