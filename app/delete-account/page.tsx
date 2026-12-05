import Link from 'next/link';
import { accountDeletionDestination } from '@/lib/auth-next';

export default function DeleteAccountPage() {
  const next = encodeURIComponent(accountDeletionDestination);
  const contact = process.env.ALUNA_PRIVACY_CONTACT_EMAIL;
  const supportAvailable = contact && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);

  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
    <h1 className="text-4xl">Delete your Aluna account</h1>
    <p>Sign in and open Account Settings to start permanent deletion. You will need to confirm your identity and the deletion request.</p>
    <Link href={`/login?next=${next}`} className="inline-block rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Continue to account deletion</Link>
    <h2 className="text-2xl">Can’t sign in?</h2>
    <p>Request a password reset for your account email. The verification link lets you regain access and then submit the deletion request from Account Settings.</p>
    <Link href={`/forgot-password?next=${next}`} className="inline-block text-gold">Request a password reset</Link>
    {supportAvailable && <p>If you can’t access your account email, <a href={`mailto:${contact}`} className="text-gold">contact Aluna to request deletion</a>. Aluna will need to verify your identity before acting on the request. Keep passwords and verification codes private.</p>}
    <h2 className="text-2xl">What happens to your data</h2>
    <p>Deletion closes your account and removes your personal profile and social content. Records needed for payments, verification or audit may be retained.</p>
    <Link href="/legal/privacy-policy" className="inline-block text-gold">Privacy Policy</Link>
  </main>;
}
