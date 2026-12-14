import assert from 'node:assert/strict';
import { issuePrivacyStatusProof, verifyPrivacyStatusProof } from '../../lib/privacy-status-proof.ts';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const secret = 'local-test-secret-only';
const token = issuePrivacyStatusProof(id, secret, 1000);
assert.equal(verifyPrivacyStatusProof(token, id, secret, 1001), true);
assert.equal(verifyPrivacyStatusProof(token, other, secret, 1001), false);
assert.equal(verifyPrivacyStatusProof(token, id, 'another-secret', 1001), false);
assert.equal(verifyPrivacyStatusProof(token, id, secret, 1900), false);
assert.equal(verifyPrivacyStatusProof(token+'x', id, secret, 1001), false);
console.log('PASS: request status proof is signed, scoped and short lived');
