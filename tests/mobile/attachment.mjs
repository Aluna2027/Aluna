import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postAttachmentAttempt } from '../../lib/post-attachment-attempt.ts';

test('retry a committed upload whose response was lost', async () => {
  let uploaded = false;
  let inserts = 0;
  const publish = postAttachmentAttempt(async () => {
    if (uploaded) return { error: { statusCode: 'Duplicate' } };
    uploaded = true;
    throw Error('lost response');
  }, async () => { inserts++; return { error: null }; }, async () => false);
  await assert.rejects(publish);
  assert.equal(inserts, 0);
  assert.equal(await publish(), 'published');
  assert.equal(inserts, 1);
});

test('retry a committed post whose response was lost', async () => {
  let inserts = 0;
  const publish = postAttachmentAttempt(
    async () => ({ error: null }),
    async () => { inserts++; throw Error('lost response'); },
    async () => inserts > 0,
  );
  await assert.rejects(publish);
  assert.equal(await publish(), 'published');
  assert.equal(inserts, 1);
});

test('do not publish after an upload authorization failure', async () => {
  const publish = postAttachmentAttempt(
    async () => ({ error: { status: 403 } }),
    async () => assert.fail('insert after upload denial'),
    async () => false,
  );
  assert.equal(await publish(), 'upload-error');
});
