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
  let finalizeCalls = 0;
  let storageUnavailable = true;
  let loseQueueAcknowledgement = false;
  const db = {
    from(table) {
      assert.equal(table, 'aluna_account_deletion_media');
      return {
        select: () => ({
          eq: () => ({ order: () => ({ order: () => ({
            limit: async (count) => ({ data: [...queued].flatMap(([bucket, paths]) =>
              paths.map((object_path) => ({ bucket, object_path }))).slice(0, count), error: null }),
          }) }) }),
        }),
        delete: () => ({
          eq: (_column, owner) => {
            assert.equal(owner, account);
            return {
              eq: (_bucketColumn, bucket) => ({
                in: async (_pathColumn, paths) => {
                  const pending = queued.get(bucket);
                  assert.ok(paths.every((path) => pending.includes(path)));
                  if (loseQueueAcknowledgement) return { error: new Error('Queue update unavailable') };
                  const remaining = pending.filter((path) => !paths.includes(path));
                  if (remaining.length) queued.set(bucket, remaining);
                  else queued.delete(bucket);
                  return { error: null };
                },
              }),
            };
          },
        }),
      };
    },
    storage: {
      from: (bucket) => ({
        remove: async (paths) => {
          removeCalls.push([bucket, [...paths]]);
          return { error: storageUnavailable && bucket === 'avatars' ? new Error('Storage unavailable') : null };
        },
      }),
    },
    rpc: async (name, args) => {
      assert.equal(name, 'aluna_finalize_account_deletion');
      assert.equal(args.p_account, account);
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
    queued, removeCalls,
    finalized: () => finalizeCalls,
  };
}

test('Storage outage retains only failed cleanup and retries it before finalization', async () => {
  const task = setup();
  assert.equal(await task.run(), false);
  assert.deepEqual([...task.queued.keys()], ['avatars']);
  assert.equal(task.finalized(), 0);

  task.recoverStorage();
  assert.equal(await task.run(), true);
  assert.deepEqual(task.removeCalls, [
    ['avatars', ['private/avatar.png']], ['post-media', ['private/post.png']], ['avatars', ['private/avatar.png']],
  ]);
  assert.equal(task.finalized(), 1);
});

test('retry tolerates a lost queue acknowledgement after successful Storage deletion', async () => {
  const task = setup();
  task.recoverStorage();
  task.setQueueUnavailable(true);
  assert.equal(await task.run(), false);
  assert.equal(task.queued.size, 2);
  assert.equal(task.finalized(), 0);

  task.setQueueUnavailable(false);
  assert.equal(await task.run(), true);
  assert.equal(task.queued.size, 0);
  assert.equal(task.finalized(), 1);
});

test('a full cleanup batch finalizes immediately when it empties the queue', async () => {
  const paths = Array.from({ length: 100 }, (_, index) => `private/post-${index}.png`);
  const task = setup([['post-media', paths]]);
  assert.equal(await task.run(), true);
  assert.deepEqual(task.removeCalls, [['post-media', paths]]);
  assert.equal(task.finalized(), 1);
});

test('a full cleanup batch leaves the account pending while files remain', async () => {
  const paths = Array.from({ length: 101 }, (_, index) => `private/post-${index}.png`);
  const task = setup([['post-media', paths]]);
  assert.equal(await task.run(), false);
  assert.deepEqual(task.queued.get('post-media'), paths.slice(100));
  assert.equal(task.finalized(), 0);
  assert.equal(await task.run(), true);
  assert.equal(task.finalized(), 1);
});
