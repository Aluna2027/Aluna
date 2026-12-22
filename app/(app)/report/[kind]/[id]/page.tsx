import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { isReportKind, reportCategories, uuidPattern } from '@/lib/community-safety';
import { createClient } from '@/lib/supabase/server';
import { submitCommunityReport } from '../../actions';

export default async function ReportPage({ params, searchParams }: {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<{ error?: string; submitted?: string }>;
}) {
  const { kind, id } = await params;
  if (!isReportKind(kind) || !uuidPattern.test(id)) notFound();
  const { error, submitted } = await searchParams;
  const client = await createClient();
  const relation = { user: 'public_profiles', post: 'posts', comment: 'comments' }[kind];
  const { data } = await client.from(relation).select('id').eq('id', id).maybeSingle();
  if (!data && !submitted) notFound();

  return <div className="mx-auto max-w-lg">
    <Card title={`Report ${kind === 'user' ? 'member' : kind}`}>
      {submitted ? (
        <p role="status">Your report has been received. Reference: {submitted === '1' ? 'Available in moderation' : submitted}</p>
      ) : (
        <form action={submitCommunityReport.bind(null, kind, id)} className="space-y-4">
          <input type="hidden" name="submission" value={randomUUID()} />
          <p>Aluna’s moderation team can review your report. The reported member cannot see who submitted it.</p>
          {error && <p role="alert" className="text-amber-300">The report could not be submitted. Check your selection and try again later.</p>}
          <label className="block text-sm">Category
            <select name="category" required defaultValue="" className="mt-2 w-full rounded-xl border border-line bg-input p-3">
              <option value="" disabled>Choose a category</option>
              {Object.entries(reportCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="block text-sm">Explanation (optional)
            <textarea name="explanation" maxLength={1500} rows={5} className="mt-2 w-full rounded-xl border border-line bg-input p-3" />
          </label>
          <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Submit report</button>
        </form>
      )}
      <Link href="/feed" className="mt-4 inline-block text-gold">Back to feed</Link>
    </Card>
  </div>;
}
