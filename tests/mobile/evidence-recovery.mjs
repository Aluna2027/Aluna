import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saveContributionEvidence } from '../../lib/contribution-evidence.ts';

const pdf = new File(['%PDF-1.4\nfixture'], 'fixture.pdf', { type: 'application/pdf' });
const user = '11111111-2222-4333-8444-555555555555';
const contribution = '22222222-2222-4333-8444-555555555555';

function fixture() {
  const files = new Map();
  const rows = new Map();
  const faults = { loseUpload: false, loseRegistration: false, hideRegistration: false };
  const client = {
    storage: {
      from(bucket) {
        assert.equal(bucket, 'contribution-evidence');
        return {
          async upload(path, file, options) {
            assert.equal(options.upsert, false);
            if (files.has(path)) return { error: new Error('duplicate') };
            files.set(path, file);
            return { error: faults.loseUpload ? new Error('lost upload response') : null };
          },
          async download(path) { return { data: files.get(path), error: null }; },
        };
      },
    },
    from(table) {
      assert.equal(table, 'pr43_contribution_files');
      return {
        select() {
          const predicates = {};
          return {
            eq(name, value) { predicates[name] = value; return this; },
            async maybeSingle() {
              if (faults.hideRegistration) return { error: new Error('lost lookup') };
              const row = rows.get(predicates.storage_path);
              return { data: row && Object.keys(predicates).every(key => predicates[key] === row[key]) ? { id: 'file' } : null };
            },
          };
        },
        async insert(row) {
          if (rows.has(row.storage_path)) return { error: new Error('duplicate') };
          rows.set(row.storage_path, row);
          return { error: faults.loseRegistration ? new Error('lost registration response') : null };
        },
      };
    },
  };
  return { client, faults, files, rows };
}

test('same evidence recovers after a lost Storage and metadata response with one file and one record', async () => {
  const { client, faults, files, rows } = fixture();
  Object.assign(faults, { loseUpload: true, loseRegistration: true, hideRegistration: true });
  assert.equal(await saveContributionEvidence(client, user, contribution, pdf), 'registration-unconfirmed');
  assert.equal(rows.size, 1);
  assert.equal(files.size, 1);
  faults.hideRegistration = false;
  const reselected = new File([pdf], pdf.name, { type: pdf.type });
  assert.equal(await saveContributionEvidence(client, user, contribution, reselected), 'saved');
  assert.equal(rows.size, 1);
  assert.equal(files.size, 1);
});

test('an existing Storage object with different bytes is never overwritten or reused', async () => {
  const { client, files, rows } = fixture();
  assert.equal(await saveContributionEvidence(client, user, contribution, pdf), 'saved');
  const [path] = files.keys();
  files.set(path, new File(['x'.repeat(pdf.size)], pdf.name, { type: pdf.type }));
  assert.equal(await saveContributionEvidence(client, user, contribution, pdf), 'file-conflict');
  assert.equal(rows.size, 1);
});

test('identical files from different authorized users or contributions have distinct paths', async () => {
  const { client, files, rows } = fixture();
  await Promise.all([
    saveContributionEvidence(client, user, contribution, pdf),
    saveContributionEvidence(client, contribution, contribution, pdf),
    saveContributionEvidence(client, user, user, pdf),
  ]);
  assert.equal(rows.size, 3);
  assert.equal(files.size, 3);
});
