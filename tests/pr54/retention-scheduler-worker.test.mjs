import test from 'node:test';
import assert from 'node:assert/strict';
import { isRetentionWorkerAuthorized, processMediaClaims, retentionModeDecision } from '../../supabase/functions/_shared/retention-worker-core.mjs';

test('scheduler endpoint accepts only the configured bearer credential', () => {
  assert.equal(isRetentionWorkerAuthorized('Bearer staging-secret', 'staging-secret'), true);
  assert.equal(isRetentionWorkerAuthorized('', 'staging-secret'), false);
  assert.equal(isRetentionWorkerAuthorized('Bearer wrong', 'staging-secret'), false);
  assert.equal(isRetentionWorkerAuthorized('bearer staging-secret', 'staging-secret'), false);
  assert.equal(isRetentionWorkerAuthorized('Bearer staging-secret', ''), false);
});

test('dry-run remains available while execute mode is gated and invalid modes fail closed', () => {
  assert.equal(retentionModeDecision('dry-run', false), 'dry-run');
  assert.equal(retentionModeDecision('execute', false), 'inactive');
  assert.equal(retentionModeDecision('execute', true), 'execute');
  assert.equal(retentionModeDecision(undefined, true), 'invalid');
});

test('B04 removal groups by bucket and finalizes each lease after Storage returns', async () => {
  const removedCalls = [];
  const finishCalls = [];
  const claims = [
    { bucket: 'post-media', object_path: 'a/one', lease: 'l1' },
    { bucket: 'post-media', object_path: 'a/two', lease: 'l2' },
    { bucket: 'profile-media', object_path: 'b/avatar', lease: 'l3' },
  ];
  const result = await processMediaClaims(claims, {
    remove: async (bucket, paths) => { removedCalls.push([bucket, paths]); return false; },
    finish: async (lease, storageFailed) => { finishCalls.push([lease, storageFailed]); return { data: 'removed' }; },
  });
  assert.deepEqual(removedCalls, [['post-media', ['a/one', 'a/two']], ['profile-media', ['b/avatar']]]);
  assert.deepEqual(finishCalls, [['l1', false], ['l2', false], ['l3', false]]);
  assert.deepEqual(result, { removed: 3, failed: 0 });
});

test('Storage errors and failed absence reconciliation retain leases for retry', async () => {
  const finishCalls = [];
  const result = await processMediaClaims([
    { bucket: 'post-media', object_path: 'a/retry', lease: 'l1' },
    { bucket: 'post-media', object_path: 'a/still-present', lease: 'l2' },
  ], {
    remove: async () => { throw new Error('simulated Storage outage'); },
    finish: async (lease, storageFailed) => {
      finishCalls.push([lease, storageFailed]);
      return { data: lease === 'l1' ? 'storage_error' : 'storage_object_present' };
    },
  });
  assert.deepEqual(finishCalls, [['l1', true], ['l2', true]]);
  assert.deepEqual(result, { removed: 0, failed: 2 });
});

test('lease finalizer result errors are reported as failed, never successful deletion', async () => {
  const result = await processMediaClaims([{ bucket: 'post-media', object_path: 'x/y', lease: 'l1' }], {
    remove: async () => false,
    finish: async () => ({ error: new Error('lease expired'), data: 'claim_unavailable' }),
  });
  assert.deepEqual(result, { removed: 0, failed: 1 });
});
