import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { privacyIdPattern, privacyTokenPattern } from '@/lib/privacy-requests-server';

export default async function ExportDownload({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!privacyIdPattern.test(id) || !token || !privacyTokenPattern.test(token)) notFound();
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <h1 className="text-4xl">Download your data</h1>
    <p>Confirm your password to generate your export. This link expires after 15 minutes and works once. No export file is stored.</p>
    <p className="text-sm">This self-service file is a first pass. Personal data in shared messages, assessments or third-party records may require individual review and redaction. For supplementary access or an accessible alternative, contact privacy@aluna.org with your request ID.</p>
    <form method="post" action={`/api/privacy/export/${id}`} className="space-y-4">
      <input type="hidden" name="token" value={token}/>
      <label className="block">Current password<input type="password" name="password" required maxLength={128} autoComplete="current-password" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label>
      <label className="block">Format<select name="format" className="mt-2 w-full rounded-xl border border-line bg-input p-3"><option value="json">JSON</option><option value="csv">CSV</option></select></label>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Verify and download</button>
    </form>
  </main>;
}
