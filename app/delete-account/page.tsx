import Link from 'next/link';
import { accountDeletionDestination } from '@/lib/auth-next';
import { submitPublicPrivacyRequest } from '@/app/privacy/actions';
import { privacyRequestsAvailable } from '@/lib/privacy-requests-server';

export default async function DeleteAccountPage() {
  const next = encodeURIComponent(accountDeletionDestination);
  const available = await privacyRequestsAvailable();
  const input = 'mt-2 w-full rounded-xl border border-line bg-input p-3';
  return <main className="mx-auto max-w-3xl space-y-7 px-5 py-12">
    <header><p className="deck-label">ALUNA · PRIVACY</p><h1 className="mt-2 text-4xl uppercase">Delete your Aluna account</h1><p className="mt-2 text-muted">You can request permanent deletion of your Aluna account here.</p></header>
    <section className="rounded-2xl border border-line p-5"><h2 className="text-2xl">I can access my account</h2><p className="my-3">Use Account Settings for secure self-service deletion. Signed-out users will be directed through login.</p><Link href={`/login?next=${next}`} className="inline-block rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Go to Account Settings</Link></section>
    <section className="rounded-2xl border border-line p-5"><h2 className="text-2xl">I cannot access my account</h2><p className="my-3">Submit a request without signing in or accepting new terms. We will send a single-use link to verify your email. Manual verification may be needed. You do not need to give a reason.</p>
      {!available && <p role="alert" className="text-amber-300">The online form is awaiting the Staging database update. Email privacy@aluna.org to submit a deletion request.</p>}
      {available && <form action={submitPublicPrivacyRequest} className="space-y-4"><input type="hidden" name="type" value="deletion"/><label className="hidden" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
        <label className="block">Email address associated with the account<input type="email" name="email" required maxLength={254} autoComplete="email" className={input}/></label>
        <label className="block">Full name (optional)<input name="name" maxLength={160} autoComplete="name" className={input}/></label>
        <label className="block">Additional information (optional)<textarea name="details" maxLength={4000} rows={4} className={input}/></label>
        <button className="rounded-xl border border-red-700 px-4 py-2 font-semibold text-red-300">Submit deletion request</button>
      </form>}
    </section>
    <section><h2 className="text-2xl">What happens after deletion?</h2><p>Account access is permanently removed. Personal data is deleted or anonymized where appropriate. Legally required financial and other records may be retained. Historical impact information may be anonymized. We verify identity before acting on a request.</p></section>
    <p>Need help? <a href="mailto:privacy@aluna.org" className="text-gold">privacy@aluna.org</a></p>
    <Link href="/legal/privacy-policy" className="text-gold">Privacy Policy</Link>
  </main>;
}
