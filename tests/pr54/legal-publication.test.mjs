import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const policy = read('../../tests/fixtures/pr54-staging-legal/privacy-policy.txt');
const migration = read('../../supabase/migrations/20261218110000_pr54_privacy_policy_v1.sql');
const source = (path) => read(`../../${path}`);

test('Privacy Policy v1.0 is final, dated and contains the approved DOB clarification', () => {
  assert.match(policy, /^ALUNA GLOBAL NETWORK\n\nPrivacy Policy\n\nVersion 1\.0/m);
  assert.match(policy, /Publication date: 18 December 2026/);
  assert.match(policy, /Effective date: 18 December 2026/);
  assert.match(policy, /date of birth to verify eligibility/i);
  assert.match(policy, /Date of birth may also be used[^.]+Aluna projects, including project-related age or participant requirements/i);
  assert.match(policy, /privacy@aluna\.org/);
  assert.doesNotMatch(policy, /PR #54|Staging|test document|temporary test document|release candidate|not legally effective|development fixture/i);
});

test('single forward migration publishes only Privacy Policy v1.0 and preserves legal history', () => {
  assert.match(migration, /insert into public\.aluna_legal_documents[\s\S]*?'privacy-policy', '1\.0'/);
  assert.match(migration, /\$privacy_body\$([\s\S]*?)\$privacy_body\$/);
  assert.equal(migration.match(/\$privacy_body\$([\s\S]*?)\$privacy_body\$/)[1], policy);
  assert.match(migration, /set is_current = false\s+where slug = 'privacy-policy' and is_current/);
  assert.equal((migration.match(/insert into public\.aluna_legal_documents/g) ?? []).length, 1);
  assert.doesNotMatch(migration, /delete from public\.aluna_legal_documents/i);
  assert.match(migration, /aluna_legal_acknowledgements/);
  assert.match(migration, /aluna_legal_acceptances/);
});

test('first-login legal gate follows email confirmation and keeps acknowledgement separate from acceptance', () => {
  const signup = source('app/(auth)/login/actions.ts');
  const login = source('app/(auth)/login/actions.ts');
  const confirmation = source('app/auth/confirm/actions.ts') + source('app/auth/callback/route.ts');
  const loginPage = source('app/(auth)/login/page.tsx');
  const legalServer = source('lib/legal-server.ts');
  const acceptancePage = source('app/legal/accept/page.tsx');
  const acceptanceAction = source('app/legal/accept/actions.ts');
  assert.match(signup, /client\.auth\.signUp/);
  assert.match(signup, /status=confirmed/);
  assert.match(signup, /status=verify/);
  assert.doesNotMatch(loginPage, /LegalConsentFields/);
  assert.doesNotMatch(confirmation, /aluna_acknowledge_and_consent_privacy/);
  assert.match(login, /outstandingLegalDocuments\(client, user\.id\)/);
  assert.match(legalServer, /aluna_privacy_consents/);
  assert.match(legalServer, /currentAcceptanceDocuments\(true\)/);
  assert.match(acceptancePage, /Open each current version below/);
  assert.match(acceptanceAction, /aluna_acknowledge_and_consent_privacy/);
  assert.match(acceptanceAction, /aluna_accept_legal_documents/);
  assert.match(acceptanceAction, /filter\(\(\{ slug \}\) => slug !== 'privacy-policy'\)/);
});

test('public canonical document route reads current and historical rows with dates', () => {
  const route = source('app/legal/[document]/page.tsx');
  const proxy = source('lib/supabase/proxy.ts');
  assert.match(route, /from\('aluna_legal_documents'\)/);
  assert.match(route, /eq\('is_current', true\)/);
  assert.match(route, /eq\('version', version\)/);
  assert.match(route, /Publication date: <time/);
  assert.match(proxy, /'\/legal\/privacy-policy'.*'\/legal\/community-guidelines'/);
});

test('settings presents only current public legal versions and canonical links', () => {
  const settings = source('app/settings/page.tsx');
  const labels = source('lib/legal.ts');
  assert.match(settings, /row\.slug === slug && row\.is_current/);
  assert.match(settings, /href=\{`\/legal\/\$\{slug\}`\}/);
  assert.match(settings, /publicLegalVersion\(row\.version\)/);
  assert.match(labels, /\^\\d\+\\\.\\d\+/);
  assert.match(labels, /Temporary test version/);
  assert.doesNotMatch(settings, /\{row\.version\}<\/Link>/);
});

test('legal gate separates privacy acknowledgement from contract acceptance', () => {
  const fields = source('components/legal-consent-fields.tsx');
  const page = source('app/legal/accept/page.tsx');
  const action = source('app/legal/accept/actions.ts');
  assert.match(fields, /filter\(\(\{ slug \}\) => slug !== 'privacy-policy'\)/);
  assert.match(fields, /name="privacy-policy-consent"/);
  assert.match(fields, /I acknowledge the/);
  assert.match(fields, /and consent to the processing of my personal data as described in the Privacy Policy/);
  assert.doesNotMatch(fields, /This acknowledgement is not consent to data processing|checked=|defaultChecked/);
  assert.match(page, /Acknowledge the Privacy Policy and consent to the processing of your personal data as described in it/);
  assert.match(fields, /href="\/legal\/privacy-policy"/);
  assert.match(page, /privacyVersion=\{documents\.find/);
  assert.match(action, /slug === 'privacy-policy' \? 'privacy-policy-consent' : slug/);
  assert.match(action, /aluna_acknowledge_and_consent_privacy/);
  assert.match(action, /aluna_accept_legal_documents/);
});

test('Your Record hides temporary Privacy acknowledgements without changing records or acceptance rows', () => {
  const settings = source('app/settings/page.tsx');
  const publicVersion = source('lib/legal.ts');
  const recordStart = settings.indexOf('Your record');
  const record = settings.slice(recordStart, settings.indexOf('acknowledgementResult.error', recordStart));
  assert.match(record, /acknowledgementResult\.data\?\.filter\(row => publicLegalVersion\(row\.version\) !== 'Temporary test version' && !consentResult/);
  assert.match(record, /Acknowledged Privacy Policy \{publicLegalVersion\(row\.version\)\}/);
  assert.match(record, /and consented to data processing/);
  assert.match(record, /!consentResult\.data\?\.some/);
  assert.match(record, /Accepted \{row\.slug === 'terms-of-service'/);
  assert.match(publicVersion, /return \/\^\\d\+\\\.\\d\+.*\? version : 'Temporary test version'/);
  assert.doesNotMatch(record, /delete\(|update\(|rpc\(/);
});

const terms = read('../../tests/fixtures/pr54-staging-legal/terms-of-service.txt');
const termsMigration = read('../../supabase/migrations/20261218111000_pr54_terms_of_service_v1.sql');
test('Terms v1.0 publishes the approved 25 sections with public dates and separate acceptance', () => {
  assert.match(terms, /^ALUNA GLOBAL NETWORK\n\nTerms of Service\n\nVersion 1\.0\n\nPublication date: 18 December 2026\n\nEffective date: 18 December 2026/);
  assert.equal((terms.match(/^\d+\. /gm) ?? []).length, 25);
  assert.doesNotMatch(terms, /PR54|TEST|STAGING|temporary|release candidate|not legally effective/i);
  assert.equal(termsMigration.match(/\$terms_body\$([\s\S]*?)\$terms_body\$/)[1], terms);
  assert.match(termsMigration, /where slug = 'terms-of-service' and is_current/);
  assert.match(termsMigration, /'1\.0'.*'2026-12-18T00:00:00Z', true, '2026-12-18T00:00:00Z'/s);
  const settings = source('app/settings/page.tsx');
  assert.match(settings, /Accepted \{row\.slug === 'terms-of-service' \? 'Terms of Service'/);
  assert.match(settings, /currentTerms\?\.version/);
  assert.match(settings, /row\.slug !== 'terms-of-service'/);
});

const consentMigration = read('../../supabase/migrations/20261218112000_pr54_privacy_acknowledgement_consent.sql');
test('approved Privacy correction and distinct affirmative consent record', () => {
  assert.match(consentMigration, /Where Aluna asks you to acknowledge this Privacy Policy/);
  assert.match(consentMigration, /You may withdraw consent where processing is based on consent/);
  assert.match(consentMigration, /create table public.aluna_privacy_consents/);
  assert.match(consentMigration, /consented_at timestamptz not null default now\(\)/);
  assert.match(consentMigration, /insert into public.aluna_privacy_consents/);
  assert.match(consentMigration, /not exists \(\s*select 1 from public.aluna_privacy_consents/);
  assert.doesNotMatch(consentMigration, /insert into public.aluna_privacy_consents[\s\S]*?select[\s\S]*?from public.aluna_legal_acknowledgements/);
  assert.match(source('app/settings/page.tsx'), /Manage your consent above and submit a request/);
  assert.match(source('lib/privacy-export.ts'), /privacy_consents: await rows/);
});
