import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { classifyRecoveryAuthError, passwordRecoveryMessage } from '../../lib/auth/recovery-errors.ts';

const fixture = {
  client: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'recovery-user' } }, error: fixture.lookupError }),
      updateUser: async () => {
        fixture.calls.push('update');
        if (fixture.throwOnUpdate) throw new Error('private transport details');
        return { error: fixture.updateError };
      },
      signOut: async () => fixture.calls.push('sign-out'),
    },
  }),
  hasProof: async () => fixture.hasRecoveryProof,
  clearProof: async () => fixture.calls.push('clear-proof'),
};
globalThis.recoveryActionFixture = fixture;
const mocks = {
  'next/navigation': 'export function redirect(location) { throw Object.assign(new Error("redirect"), { location }); }',
  '@/lib/supabase/server': 'export const createClient = (...args) => globalThis.recoveryActionFixture.client(...args);',
  '@/lib/legal-server': 'export const outstandingLegalDocuments = async () => [];',
  '@/lib/auth-next': 'export const accountDeletionDestination = "/deletion"; export const safeAuthDestination = () => "/feed";',
  '@/lib/auth/signup-confirmation': 'export const signupConfirmationRedirect = () => "/auth/confirm";',
  '@/lib/onboarding': 'export const isOnboardingComplete = () => true; export const readOnboardingProfile = async () => ({});',
  '@/lib/auth/password-recovery': 'export const hasRecoveryProof = (...args) => globalThis.recoveryActionFixture.hasProof(...args); export const clearRecoveryProofCookie = () => globalThis.recoveryActionFixture.clearProof(); export const passwordRecoveryRedirectOrigin = () => "https://example.test";',
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(mocks, specifier)) {
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(mocks[specifier]) };
    }
    if (specifier.startsWith('@/')) {
      return { shortCircuit: true, url: new URL('../../' + specifier.slice(2) + '.ts', import.meta.url).href };
    }
    return next(specifier, context);
  },
});
const { resetPassword } = await import('../../app/(auth)/login/actions.ts');
hooks.deregister();

const valid = 'a-long-test-password';
const checks = [
  ['same-password', 'Your new password must be different from your current password.', { updateError: { code: 'same_password', message: 'private' } }, valid, valid, ['update']],
  ['mismatch', 'Passwords do not match. Please enter the same password in both fields.', {}, valid, 'another-long-value', []],
  ['validation', 'Your password must contain between 12 and 128 characters.', {}, 'short', 'short', []],
  ['validation', 'Your password must contain between 12 and 128 characters.', {}, 'x'.repeat(129), 'x'.repeat(129), []],
  ['invalid', 'This password reset link is invalid or has expired. Please request a new link.', { hasRecoveryProof: false }, valid, valid, ['clear-proof']],
  ['invalid', 'This password reset link is invalid or has expired. Please request a new link.', { updateError: { code: 'session_expired' } }, valid, valid, ['update', 'clear-proof']],
  ['save', "We couldn't update your password right now. Please try again.", { throwOnUpdate: true }, valid, valid, ['update']],
  ['save', "We couldn't update your password right now. Please try again.", { lookupError: { code: 'unexpected_failure' } }, valid, valid, []],
  ['success', null, {}, valid, valid, ['update', 'sign-out', 'clear-proof']],
];
for (const [error, message, overrides, password, confirmation, calls] of checks) {
  test(`reset routes ${error} and preserves recovery state until success or expiry (${calls.join(', ') || 'local validation'}, ${password.length} characters)`, async () => {
    Object.assign(fixture, { hasRecoveryProof: true, lookupError: null, updateError: null, throwOnUpdate: false, calls: [] }, overrides);
    const form = new FormData();
    form.set('password', password);
    form.set('confirm_password', confirmation);
    await assert.rejects(resetPassword(form), e => e.location === (error === 'success' ? '/login?status=password-updated' : '/reset-password?error=' + error));
    assert.deepEqual(fixture.calls, calls);
    assert.equal(passwordRecoveryMessage(error, error !== 'invalid'), message);
  });
}

test('recognizes Supabase reasons without exposing unknown query values or backend details', () => {
  assert.equal(classifyRecoveryAuthError({ code: 'weak_password', reasons: ['length'] }), 'validation');
  assert.equal(classifyRecoveryAuthError({ code: 'weak_password', reasons: ['pwned'] }), 'weak-password');
  assert.equal(classifyRecoveryAuthError({ name: 'AuthSessionMissingError' }), 'invalid');
  assert.equal(passwordRecoveryMessage('save', false, true), "We couldn't update your password right now. Please try again.");
  assert.equal(passwordRecoveryMessage('mismatch', false), 'This password reset link is invalid or has expired. Please request a new link.');
  assert.equal(passwordRecoveryMessage('private details', true), null);
  assert.equal(passwordRecoveryMessage('constructor', true), null);
});
