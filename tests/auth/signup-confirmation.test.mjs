import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signupConfirmationRedirect, pr54PreviewOrigin } from '../../lib/auth/signup-confirmation.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('PR54 Preview confirmation uses the protected stable origin and a narrow path', () => {
  assert.equal(signupConfirmationRedirect({ VERCEL_ENV: 'preview', VERCEL_GIT_COMMIT_REF: 'codex/pr-54-phase-3-trust-privacy-safety' }), `${pr54PreviewOrigin}/auth/confirm`);
  assert.equal(signupConfirmationRedirect({ ALUNA_SITE_URL: 'http://localhost:3000' }), 'http://localhost:3000/auth/confirm');
  assert.throws(() => signupConfirmationRedirect({ ALUNA_SITE_URL: 'http://example.test' }), /HTTPS/);
});

test('opening a confirmation link does not consume it', () => {
  const page = read('../../app/auth/confirm/page.tsx');
  const action = read('../../app/auth/confirm/actions.ts');
  const proxy = read('../../lib/supabase/proxy.ts');
  assert.doesNotMatch(page, /verifyOtp|exchangeCodeForSession/);
  assert.match(page, /form action=\{confirmSignupEmail\}/);
  assert.match(action, /client\.auth\.verifyOtp\(\{ token_hash: tokenHash, type: 'email' \}\)/);
  assert.match(action, /redirect\('\/auth\/confirm\?error=expired'\)/);
  assert.match(page, /resendSignupConfirmation/);
  assert.match(proxy, /Referrer-Policy', 'no-referrer'/);
});
