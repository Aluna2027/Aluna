import { notFound } from 'next/navigation';
import { verifyPrivacyEmail } from '@/app/privacy/actions';
import { privacyTokenPattern } from '@/lib/privacy-requests-server';

export default async function VerifyPrivacyEmail({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!privacyTokenPattern.test(token)) notFound();
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <h1 className="text-4xl">Verify your privacy request</h1>
    <p>Confirm that you control the email address used for this request. This link can be used once and expires after 30 minutes.</p>
    <form action={verifyPrivacyEmail}><input type="hidden" name="token" value={token}/>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Verify email</button></form>
  </main>;
}
