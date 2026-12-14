import assert from 'node:assert/strict';
import { privacyRights, privacySupport, normalizeExportScope, responseDeadline, validDeadlineExtension } from '../../lib/privacy.ts';

assert.equal(privacyRights.length, 8);
assert.equal(privacySupport.length, 4);
assert.deepEqual(normalizeExportScope(['account','bogus','account','legal']), ['account','legal']);
assert.equal(responseDeadline('2026-01-31T12:00:00Z').toISOString(), '2026-02-28T12:00:00.000Z');
assert.equal(responseDeadline('2026-01-31T12:00:00Z', 2).toISOString(), '2026-04-30T12:00:00.000Z');
assert.equal(validDeadlineExtension('2026-01-31T12:00:00Z', 0, 2, 'Complex request', new Date('2026-02-20T12:00:00Z')), true);
assert.equal(validDeadlineExtension('2026-01-31T12:00:00Z', 0, 2, 'Complex request', new Date('2026-03-01T12:00:00Z')), false);
assert.equal(validDeadlineExtension('2026-01-31T12:00:00Z', 1, 1, 'Complex request', new Date('2026-02-20T12:00:00Z')), false);
console.log('PASS: privacy types, export scope and calendar-month deadlines');
