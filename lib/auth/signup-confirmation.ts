import { mobileAuthPreviewOrigin } from '../mobile-association.ts';

export const pr54PreviewOrigin = 'https://aluna-global-network-demo-git-codex-pr-54-pha-b2805e-frank-7164.vercel.app';
const pr54Branch = 'codex/pr-54-phase-3-trust-privacy-safety';

export function signupConfirmationOrigin(env: NodeJS.ProcessEnv = process.env) {
  const mobileOrigin = mobileAuthPreviewOrigin(env);
  if (mobileOrigin) return mobileOrigin;
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_GIT_COMMIT_REF === pr54Branch)
    return pr54PreviewOrigin;
  const raw = env.ALUNA_SITE_URL;
  if (!raw) throw new Error('ALUNA_SITE_URL is not configured.');
  const url = new URL(raw);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))
    throw new Error('Signup confirmation origin must be HTTPS.');
  return url.origin;
}

export function signupConfirmationRedirect(env: NodeJS.ProcessEnv = process.env) {
  return `${signupConfirmationOrigin(env)}/auth/confirm`;
}

// GoTrue can issue SHA-224 hashes with a PKCE prefix. Keep the token intact;
// only reject missing, oversized or non-URL-safe input before Auth verifies it.
export function isSignupConfirmationToken(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(value);
}
