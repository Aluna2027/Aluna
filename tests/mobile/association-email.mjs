import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { signupConfirmationRedirect } from '../../lib/auth/signup-confirmation.ts';
import { mobilePath } from '../../lib/mobile-links.ts';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only' || specifier === 'next/headers') {
      return { shortCircuit: true, url: 'data:text/javascript,export function cookies() {}' };
    }
    if (specifier === './recovery-proof') return next('./recovery-proof.ts', context);
    return next(specifier, context);
  },
});
const { passwordRecoveryRedirectOrigin } = await import('../../lib/auth/password-recovery.ts');
hooks.deregister();

test('a signed Phase 4 Preview sends signup and recovery to the native association host', t => {
  const preview = {
    VERCEL_ENV: 'preview',
    VERCEL_GIT_COMMIT_REF: 'mobile/phase4',
    VERCEL_URL: 'immutable-preview.vercel.app',
    ALUNA_SITE_URL: 'https://branch-preview.vercel.app',
    ALUNA_MOBILE_ASSOCIATION_HOST: 'signed-app.example.test',
  };
  const before = Object.fromEntries(Object.keys(preview).map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, preview);
  const approvedOrigin = 'https://signed-app.example.test';
  const signup = signupConfirmationRedirect() + '?token_hash=fixture&type=email';
  const recovery = passwordRecoveryRedirectOrigin() + '/auth/callback?flow=recovery&code=fixture';
  assert.equal(mobilePath(signup, approvedOrigin), '/auth/confirm?token_hash=fixture&type=email');
  assert.equal(mobilePath(recovery, approvedOrigin), '/auth/callback?flow=recovery&code=fixture');
  process.env.ALUNA_MOBILE_ASSOCIATION_HOST = 'signed-app.example.test@unapproved.example.test';
  assert.throws(() => signupConfirmationRedirect(), /approved HTTPS hostname/);
  assert.throws(() => passwordRecoveryRedirectOrigin(), /approved HTTPS hostname/);
  delete process.env.ALUNA_MOBILE_ASSOCIATION_HOST;
  assert.equal(signupConfirmationRedirect(), preview.ALUNA_SITE_URL + '/auth/confirm');
  const branchOrigin = 'https://aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app';
  assert.equal(passwordRecoveryRedirectOrigin(), branchOrigin);
  process.env.VERCEL_URL = 'next-deployment.vercel.app';
  assert.equal(passwordRecoveryRedirectOrigin(), branchOrigin);
  assert.equal(mobilePath(branchOrigin + '/auth/callback?type=recovery&token_hash=fixture', branchOrigin),
    '/auth/callback?type=recovery&token_hash=fixture');
  process.env.VERCEL_GIT_COMMIT_REF = 'other-preview';
  process.env.VERCEL_URL = preview.VERCEL_URL;
  assert.equal(passwordRecoveryRedirectOrigin(), 'https://' + preview.VERCEL_URL);
  process.env.VERCEL_GIT_COMMIT_REF = preview.VERCEL_GIT_COMMIT_REF;
  process.env.ALUNA_MOBILE_ASSOCIATION_HOST = preview.ALUNA_MOBILE_ASSOCIATION_HOST;
  process.env.VERCEL_ENV = 'production';
  assert.equal(signupConfirmationRedirect(), preview.ALUNA_SITE_URL + '/auth/confirm');
  assert.equal(passwordRecoveryRedirectOrigin(), preview.ALUNA_SITE_URL);
});
