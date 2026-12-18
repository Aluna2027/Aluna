import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createHash } from 'node:crypto';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const guidelines = read('../fixtures/pr54-staging-legal/community-guidelines.txt');
const migration = read('../../supabase/migrations/20261218113000_pr54_community_guidelines_v1.sql');
const manifest = JSON.parse(read('../fixtures/pr54-staging-legal/manifest.json'));
const record = manifest.documents.find(document => document.slug === 'community-guidelines');

test('approved Community Guidelines v1.0 are dated, complete, and free of temporary wording', () => {
  assert.match(guidelines, /^ALUNA GLOBAL NETWORK\n\nCommunity Guidelines\n\nVersion 1\.0\n\nPublication date: 18 December 2026\n\nEffective date: 18 December 2026/m);
  assert.doesNotMatch(guidelines, /TEMPORARY TEST|STAGING ONLY|NOT LEGALLY EFFECTIVE|Release candidate|not yet effective|to be assigned|Advertising and paid content/i);
  const sections = [...guidelines.matchAll(/^(\d+)\. (.+)$/gm)];
  assert.deepEqual(sections.map(match => Number(match[1])), Array.from({ length: 15 }, (_, index) => index + 1));
  assert.deepEqual(sections.map(match => match[2]), [
    'Purpose and scope', 'Respect and freedom of expression', 'Violence and exploitation',
    'Fraud, impersonation and spam', 'Privacy and vulnerable communities',
    'Intellectual property and responsibility', 'Fundraising and financial integrity',
    'Impact and Proofs', 'Reporting content and users', 'Blocking and unblocking',
    'Moderation and enforcement', 'Appeals and human review', 'Automated moderation',
    'Cooperation and legal obligations', 'Updates and contact',
  ]);
  for (const phrase of [
    'Report post', 'Report member (Report User)', 'Report comment',
    'Other unlawful content or unlawful activity is also prohibited, even where it is not specifically listed in these Guidelines.',
    'adults aged 18 or older', 'Respectful societal, religious and political discussion',
    'vulnerable people and communities', 'necessary rights, licences, permissions and consents',
    'Fundraising and financial integrity', 'Impact and Proofs', 'Serious violations may require immediate action',
    'Human review is available', 'AI-assisted tools',
  ]) assert.ok(guidelines.includes(phrase), phrase);
});

test('single forward migration publishes exact approved body without changing historical acceptance', () => {
  assert.equal(migration.match(/\$guidelines_body\$([\s\S]*?)\$guidelines_body\$/)[1], guidelines);
  assert.match(migration, /where slug = 'community-guidelines' and is_current/);
  assert.match(migration, /'community-guidelines', '1\.0'.*'2026-12-18T00:00:00Z', true, '2026-12-18T00:00:00Z'/s);
  assert.doesNotMatch(migration, /delete from public\.aluna_legal_acceptances|update public\.aluna_legal_acceptances/i);
  assert.equal(record.version, '1.0');
  assert.equal(record.numbered_sections, 15);
  assert.equal(record.source_sha256, createHash('sha256').update(guidelines).digest('hex'));
  assert.equal(record.body_sha256, record.source_sha256);
});

test('Community acceptance remains versioned and Terms and Privacy publication files remain separate', () => {
  const legal = read('../../supabase/migrations/20261205090000_pr54_legal_documents.sql');
  assert.match(legal, /primary key \(user_id, slug, version\)/);
  assert.match(legal, /where slug = document\.slug and version = document\.version and is_current/);
  assert.match(read('../../components/legal-consent-fields.tsx'), /href=\{`\/legal\/\$\{slug\}\?version=/);
  assert.match(read('../../supabase/migrations/20261218111000_pr54_terms_of_service_v1.sql'), /'terms-of-service', '1\.0'/);
  assert.match(read('../../supabase/migrations/20261218112000_pr54_privacy_acknowledgement_consent.sql'), /aluna_privacy_consents/);
});
