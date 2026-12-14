import type { Metadata } from 'next';
import Link from 'next/link';
import { confirmSignupEmail } from './actions';
import { resendSignupConfirmation } from '@/app/(auth)/login/actions';
import { isSignupConfirmationToken } from '@/lib/auth/signup-confirmation';

export const metadata: Metadata = { referrer: 'no-referrer' };

export default async function ConfirmSignup({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; type?: string; error?: string }>;
}) {
  const { token_hash: token, type, error } = await searchParams;
  const valid = type === 'email' && isSignupConfirmationToken(token);
  return <main className="grid min-h-screen place-items-center bg-navy p-5">
    <section className="glass w-full max-w-lg space-y-5 rounded-3xl p-8">
      <h1 className="text-3xl">Confirm your Aluna email</h1>
      {valid && !error ? <><p>Press the button to confirm your email address. Opening this page does not consume your single-use link.</p>
        <form action={confirmSignupEmail}><input type="hidden" name="token_hash" value={token}/>
          <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Confirm email</button></form></>
      : <p role="alert">This confirmation link is unavailable or has expired. Request a new email below.</p>}
      <form action={resendSignupConfirmation} className="space-y-3">
        <label className="block text-sm">Registration email<input type="email" name="email" required maxLength={254} autoComplete="email" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
        <button className="rounded-xl border border-gold px-4 py-2 text-gold">Resend confirmation email</button>
      </form>
      <Link href="/login" className="text-gold">Return to login</Link>
    </section>
  </main>;
}
