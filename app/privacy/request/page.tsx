import Link from 'next/link';
import { submitPublicPrivacyRequest } from '@/app/privacy/actions';
import { privacyRights, privacySupport } from '@/lib/privacy';
import { privacyRequestsAvailable } from '@/lib/privacy-requests-server';

export default async function PublicPrivacyRequest({ searchParams }: {
  searchParams: Promise<{ status?: string; error?: string; type?: string; request?: string }>;
}) {
  const { status, error, type, request } = await searchParams;
  const available = await privacyRequestsAvailable();
  return <main className="mx-auto max-w-2xl space-y-6 px-5 py-12">
    <Link href="/legal/privacy-policy" className="text-gold">Privacy Policy</Link>
    <h1 className="text-4xl">Privacy request</h1>
    <p>You can exercise your privacy rights without accepting new terms or signing in. We verify identity before disclosing or deleting personal data. Requests are free by default.</p>
    {status === 'received' && <p role="status" className="rounded-xl border border-gold p-4">Your request was recorded. Reference: {request}. If the address can receive email, a verification link will arrive shortly. This does not disclose whether an Aluna account exists.</p>}
    {status === 'delivery-pending' && <p role="alert" className="rounded-xl border border-amber-500 p-4">Your request was recorded as {request}, but its verification email could not be confirmed as sent. Contact privacy@aluna.org with this reference.</p>}
    <Link href="/privacy/status" className="text-gold">Check an existing request’s status</Link>
    {status === 'verified' && <p role="status" className="rounded-xl border border-gold p-4">Email verified. Our privacy team will review your request and contact you.</p>}
    {error && <p role="alert" className="text-amber-300">{error === 'submit' ? 'Your request was not recorded. Please try again or email privacy@aluna.org.' : 'That request could not be verified. Please try again or email privacy@aluna.org.'}</p>}
    {!available && <p role="alert" className="rounded-xl border border-amber-500 p-4">The online form is awaiting the Staging database update. Email privacy@aluna.org to submit a request.</p>}
    {available && <form action={submitPublicPrivacyRequest} className="space-y-4 rounded-2xl border border-line p-5">
      <label className="hidden" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label>
      <label className="block">Request type<select name="type" required defaultValue={type || ''} className="mt-2 w-full rounded-xl border border-line bg-input p-3">
        <option value="" disabled>Select a request</option>
        {[...privacyRights, ...privacySupport, ['portability', 'Request data export'], ['deletion', 'Delete my account']].map(([value,label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <label className="block">Email address<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
      <label className="block">Full name (optional)<input name="name" maxLength={160} autoComplete="name" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
      <label className="block">Additional information (optional)<textarea name="details" maxLength={4000} rows={4} className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Submit request</button>
    </form>}
    <p className="text-sm">We usually respond within one calendar month. You may complain to the Dutch <a className="text-gold" href="https://autoriteitpersoonsgegevens.nl/">Autoriteit Persoonsgegevens</a> or your competent data protection authority.</p>
  </main>;
}
