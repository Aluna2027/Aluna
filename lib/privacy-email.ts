import 'server-only';
import { siteOrigin } from '@/lib/payments';

export function privacySiteOrigin() {
  if (process.env.VERCEL_ENV === 'preview')
    return 'https://aluna-global-network-demo-git-codex-pr-54-pha-b2805e-frank-7164.vercel.app';
  return siteOrigin();
}

export async function sendPrivacyEmail(to: string, subject: string, text: string, idempotencyKey?: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
      body: JSON.stringify({
        from: 'Aluna <notifications@notify.aluna.org>',
        reply_to: 'privacy@aluna.org',
        to,
        subject,
        text,
      }),
      cache: 'no-store',
      redirect: 'error',
    });
    return response.ok;
  } catch {
    return false;
  }
}
