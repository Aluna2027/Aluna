import { notFound, redirect } from 'next/navigation';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { createClient } from '@/lib/supabase/server';
import { PrivacyDisclosureDownloadForm } from '@/components/privacy-disclosure-download-form';

export default async function AccountReviewedDownload({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!privacyIdPattern.test(id)) notFound();
  const { data:{ user } } = await (await createClient()).auth.getUser();
  if (!user) redirect('/login?next=' + encodeURIComponent(`/privacy/reviewed/${id}`));
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <h1 className="text-4xl">Download reviewed records</h1>
    <p>Enter the one-time code and confirm your password. The code expires after 15 minutes.</p>
    <PrivacyDisclosureDownloadForm action={`/privacy/reviewed/${id}/download`} password reviewedRecords/>
  </main>;
}
