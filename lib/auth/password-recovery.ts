import 'server-only';
import { cookies } from 'next/headers';
import { verifyRecoveryProof } from './recovery-proof';
import { mobileAuthPreviewOrigin } from '../mobile-association.ts';

export const RECOVERY_COOKIE_NAME = 'aluna-password-recovery';
const phase4PreviewOrigin = 'https://aluna-global-network-demo-git-mobile-phase4-frank-7164.vercel.app';
function signingSecret() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error('Password recovery signing key is not configured.');
  return serviceKey;
}

export async function hasRecoveryProof(userId: string) {
  const store = await cookies();
  let secret: string;
  try { secret=signingSecret(); } catch { return false; }
  return verifyRecoveryProof(store.get(RECOVERY_COOKIE_NAME)?.value, userId, secret);
}

export async function clearRecoveryProofCookie() {
  const store = await cookies();
  store.set(RECOVERY_COOKIE_NAME, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/reset-password', maxAge: 0 });
}

export function passwordRecoveryRedirectOrigin() {
  const mobileOrigin = mobileAuthPreviewOrigin();
  if (mobileOrigin) return mobileOrigin;
  // Use one allowlist entry across deploys and the same origin the debug apps load.
  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'mobile/phase4') {
    return phase4PreviewOrigin;
  }
  if (process.env.VERCEL_ENV === 'preview') {
    const host = process.env.VERCEL_URL;
    if (!host || !/^[a-z0-9.-]+\.vercel\.app$/i.test(host)) {
      throw new Error('A valid Vercel Preview host is required for password recovery.');
    }
    return `https://${host}`;
  }

  const raw = process.env.ALUNA_SITE_URL;
  if (!raw) throw new Error('ALUNA_SITE_URL is not configured.');
  const origin = new URL(raw);
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) {
    throw new Error('ALUNA_SITE_URL must be HTTPS.');
  }
  return origin.origin;
}

