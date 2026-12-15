import assert from 'node:assert/strict';
import { privacyRights, privacySupport, normalizeExportScope, responseDeadline, validDeadlineExtension, privacyCsv } from '../../lib/privacy.ts';
import { administratorFullName } from '../../lib/administrator-name.ts';

assert.equal(privacyRights.length, 7);
assert.equal(privacyRights.some(([key]) => key === 'portability'), false);
assert.equal(privacySupport.length, 4);
assert.deepEqual(normalizeExportScope(['account','bogus','account','legal']), ['account','legal']);
assert.equal(responseDeadline('2026-01-31T12:00:00Z').toISOString(), '2026-02-28T12:00:00.000Z');
assert.equal(responseDeadline('2026-01-31T12:00:00Z', 2).toISOString(), '2026-04-30T12:00:00.000Z');
assert.equal(validDeadlineExtension('2026-01-31T12:00:00Z', 0, 2, 'Complex request', new Date('2026-02-20T12:00:00Z')), true);
assert.equal(validDeadlineExtension('2026-01-31T12:00:00Z', 0, 2, 'Complex request', new Date('2026-03-01T12:00:00Z')), false);
assert.equal(validDeadlineExtension('2026-01-31T12:00:00Z', 1, 1, 'Complex request', new Date('2026-02-20T12:00:00Z')), false);
assert.match(privacyCsv({ account: [{ bio: '=1+2', name: 'A,"B"' }] }), /"'=1\+2"/);
assert.match(privacyCsv({ account: [{ bio: '=1+2', name: 'A,"B"' }] }), /"A,""B"""/);
assert.equal(administratorFullName({ first_name: 'Ada', last_name: 'Lovelace', display_name: 'Admin' }), 'Ada Lovelace');
assert.equal(administratorFullName({ first_name: null, last_name: null, display_name: 'Admin' }), 'Admin');
console.log('PASS: privacy types, export scope and calendar-month deadlines');
