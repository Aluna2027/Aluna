import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../../lib/legal-test-fixtures.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiledModule = { exports: {} };
runInNewContext(compiled, { exports: compiledModule.exports, process });
const { legalTestFixtures, legalTestFixturesEnabled } = compiledModule.exports;
const legalSource = readFileSync(new URL('../../lib/legal.ts', import.meta.url), 'utf8');
const legalCompiled = ts.transpileModule(legalSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const legalModule = { exports: {} };
runInNewContext(legalCompiled, { exports: legalModule.exports });
const { isLegalDocumentsTableUnavailable, signupLegalSelectionValid } = legalModule.exports;

test('signup requires current Terms, Guidelines and separate Privacy acknowledgement', () => {
  const documents = [
    { slug: 'terms-of-service', version: 'PR54-TEST-TERMS' },
    { slug: 'community-guidelines', version: 'PR54-TEST-GUIDELINES' },
  ];
  const form = new FormData();
  form.set('terms-of-service', 'PR54-TEST-TERMS');
  form.set('community-guidelines', 'PR54-TEST-GUIDELINES');
  assert.equal(signupLegalSelectionValid(form, documents, 'PR54-TEST-PRIVACY'), false);
  form.set('privacy-policy-acknowledgement', 'PR54-TEST-PRIVACY');
  assert.equal(signupLegalSelectionValid(form, documents, 'PR54-TEST-PRIVACY'), true);
  form.set('privacy-policy-acknowledgement', 'OLDER-PRIVACY');
  assert.equal(signupLegalSelectionValid(form, documents, 'PR54-TEST-PRIVACY'), false);
  form.set('privacy-policy-acknowledgement', 'PR54-TEST-PRIVACY');
  form.set('terms-of-service', 'OLDER-TERMS');
  assert.equal(signupLegalSelectionValid(form, documents, 'PR54-TEST-PRIVACY'), false);
});

test('all legal test documents are clearly temporary and use distinct versions', () => {
  assert.deepEqual(Object.keys(legalTestFixtures).sort(), [
    'community-guidelines', 'privacy-policy', 'terms-of-service',
  ]);
  const versions = Object.values(legalTestFixtures).map(({ version }) => version);
  assert.equal(new Set(versions).size, versions.length);
  for (const { version, body } of Object.values(legalTestFixtures)) {
    assert.match(version, /^PR54-TEST-/);
    assert.match(body, /^TEST-ONLY DOCUMENT — NOT APPROVED LEGAL CONTENT/);
  }
});

test('legal test documents require local development and the explicit draft flag', () => {
  assert.equal(legalTestFixturesEnabled({ NODE_ENV: 'development', ALUNA_ENABLE_LEGAL_DRAFTS: '1' }), true);
  assert.equal(legalTestFixturesEnabled({ NODE_ENV: 'development', ALUNA_ENABLE_LEGAL_DRAFTS: '1', VERCEL: '1' }), false);
  assert.equal(legalTestFixturesEnabled({ NODE_ENV: 'production', ALUNA_ENABLE_LEGAL_DRAFTS: '1' }), false);
  assert.equal(legalTestFixturesEnabled({ NODE_ENV: 'development' }), false);
});

test('public document pages may show the unpublished placeholder only for the missing legal table', () => {
  assert.equal(isLegalDocumentsTableUnavailable({
    code: 'PGRST205', message: "Could not find the table 'public.aluna_legal_documents' in the schema cache",
  }), true);
  assert.equal(isLegalDocumentsTableUnavailable({
    code: '42P01', message: 'relation public.aluna_legal_documents does not exist',
  }), true);
  assert.equal(isLegalDocumentsTableUnavailable({
    code: 'PGRST205', message: "Could not find the table 'public.profiles' in the schema cache",
  }), false);
  assert.equal(isLegalDocumentsTableUnavailable({ code: 'XX000', message: 'connection failed' }), false);
});
