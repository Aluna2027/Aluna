import Link from 'next/link';
import { requestPrivacyStatusLink } from '@/app/privacy/actions';
import { privacyRequestsAvailable } from '@/lib/privacy-requests-server';

export default async function PrivacyStatusRequest({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const available = await privacyRequestsAvailable();
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <Link href="/privacy/request" className="text-gold">Privacy requests</Link>
    <h1 className="text-4xl">Check request status</h1>
    <p>Enter your request ID and the email address you used. If they match, we will send a one-time verification link. No account information is disclosed here.</p>
    {status === 'sent' && <p role="status" className="rounded-xl border border-gold p-4">If the request and email match, a verification link will arrive shortly.</p>}
    {!available && <p role="alert">Online status checks await the Staging database update. Email privacy@aluna.org.</p>}
    {available && <form action={requestPrivacyStatusLink} className="space-y-4">
      <label className="block">Request ID<input name="id" required maxLength={36} className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
      <label className="block">Email address<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Send verification link</button>
    </form>}
    <p>For help, email <a href="mailto:privacy@aluna.org" className="text-gold">privacy@aluna.org</a>.</p>
  </main>;
}
