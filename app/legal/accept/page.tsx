import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LegalConsentFields } from '@/components/legal-consent-fields';
import { safeAuthDestination } from '@/lib/auth-next';
import { outstandingLegalDocuments } from '@/lib/legal-server';
import { createClient } from '@/lib/supabase/server';
import { acceptCurrentLegalDocuments } from './actions';

export default async function AcceptLegal({ searchParams }: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const destination = safeAuthDestination(next ?? '');
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  const documents = await outstandingLegalDocuments(client, user.id);
  if (!documents.length) redirect(destination);

  return <main className="grid min-h-screen place-items-center bg-navy p-5">
    <section className="glass w-full max-w-lg space-y-5 rounded-3xl p-8">
      <h1 className="text-3xl">Review Aluna’s terms and guidelines</h1>
      <p>Review and accept the versions below to continue to Aluna.</p>
      {error && <p role="alert" className="text-amber-300">Review the listed versions and try again.</p>}
      <form className="space-y-4" action={acceptCurrentLegalDocuments}>
        <input type="hidden" name="next" value={destination} />
        <LegalConsentFields documents={documents} />
        <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Accept and continue</button>
      </form>
      <p className="text-sm">You can still <Link href="/privacy/request" className="text-gold">exercise privacy rights</Link>, <Link href="/delete-account" className="text-gold">request deletion</Link> or contact <a className="text-gold" href="mailto:privacy@aluna.org">privacy@aluna.org</a> without accepting.</p>
    </section>
  </main>;
}
