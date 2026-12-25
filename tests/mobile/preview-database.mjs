import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyMobilePreviewDatabase } from '../../lib/mobile-preview-database.mjs';

const phase4 = { VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'mobile/phase4' };

test('Phase 4 verifies the existing Staging database before a Preview build', () => {
  assert.doesNotThrow(() => verifyMobilePreviewDatabase({
    ...phase4, NEXT_PUBLIC_SUPABASE_URL: 'https://djqeobultuhpknunqgyc.supabase.co/',
  }));
  for (const url of [undefined, 'https://zujkasvuxrleisbsnrxv.supabase.co', 'https://djqeobultuhpknunqgyc.supabase.co.example.test']) {
    assert.throws(() => verifyMobilePreviewDatabase({ ...phase4, NEXT_PUBLIC_SUPABASE_URL: url }), /must use the approved/);
  }
  assert.throws(() => verifyMobilePreviewDatabase({
    VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app',
  }), /must use the approved/);
});

test('other deployments and local development retain their existing configuration', () => {
  for (const env of [{}, { ...phase4, VERCEL_ENV: 'production' }, { ...phase4, VERCEL_GIT_COMMIT_REF: 'another' }]) {
    assert.doesNotThrow(() => verifyMobilePreviewDatabase(env));
  }
});
