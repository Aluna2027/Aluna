import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { moderationActions, reportCategories, reportStatuses, uuidPattern } from '@/lib/community-safety';
import { reviewCommunityReport } from '../actions';

export default async function ModerationCase({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; error?: string }>;
}) {
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  const { client } = await requireAlunaSuperAdmin();
  const [reportResult, eventResult] = await Promise.all([
    client.from('aluna_community_reports').select('*').eq('id', id).maybeSingle(),
    client.from('aluna_community_moderation_events').select('*').eq('report_id', id).order('id', { ascending: false }),
  ]);
  if (reportResult.error || eventResult.error) throw new Error('Could not load the moderation case.');
  const report = reportResult.data;
  if (!report) notFound();
  const { status, error } = await searchParams;
  const actions = Object.entries(moderationActions).filter(([action]) =>
    action === 'hide' || action === 'restore'
      ? report.target_kind !== 'user' && report.status !== 'dismissed'
      : !['resolved', 'dismissed'].includes(report.status) && action !== report.status,
  );

  return <div className="space-y-6">
    <header>
      <Link href="/aluna-admin/moderation" className="text-gold">Community Moderation</Link>
      <h1 className="mt-2 text-4xl">Report details</h1>
    </header>
    {status && <p role="status" className="text-gold">Decision saved.</p>}
    {error && <p role="alert" className="text-amber-300">The decision could not be saved. Check the report status and enter a reason between 8 and 500 characters.</p>}
    <Card title={reportStatuses[report.status as keyof typeof reportStatuses]}>
      <div className="space-y-3 break-words">
        <p>Category · {reportCategories[report.category as keyof typeof reportCategories]}</p>
        <p>Target · {report.target_kind} {report.target_id}</p>
        <p>Reporter · {report.reporter_id ?? 'Account deleted'}</p>
        {report.explanation && <p className="whitespace-pre-wrap">{report.explanation}</p>}
        {report.evidence_text && <blockquote className="whitespace-pre-wrap rounded-xl border border-line p-3">{report.evidence_text}</blockquote>}
        {report.target_profile_id && <Link href={`/aluna-admin/users?q=${encodeURIComponent(report.target_profile_id)}`} className="inline-block text-gold">Open account moderation</Link>}
      </div>
    </Card>
    {actions.length > 0 && <Card title="Moderation decision">
      <form action={reviewCommunityReport.bind(null, id)} className="space-y-4">
        <label className="block text-sm">Decision
          <select name="decision" required defaultValue="" className="mt-2 w-full rounded-xl border border-line bg-input p-3">
            <option value="" disabled>Choose a decision</option>
            {actions.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </label>
        <label className="block text-sm">Reason
          <textarea name="reason" required minLength={8} maxLength={500} className="mt-2 w-full rounded-xl border border-line bg-input p-3" />
        </label>
        <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Save decision</button>
      </form>
    </Card>}
    <Card title="Moderation history">
      {eventResult.data.length ? <ul className="space-y-3">
        {eventResult.data.map((event) => <li key={event.id} className="break-words border-b border-line pb-3">
          <p>{moderationActions[event.action as keyof typeof moderationActions]} · <time dateTime={event.occurred_at}>{new Date(event.occurred_at).toISOString()}</time></p>
          <p className="text-muted">{event.reviewer_id}</p>
          <p className="whitespace-pre-wrap">{event.reason}</p>
        </li>)}
      </ul> : <p>No decisions recorded.</p>}
    </Card>
  </div>;
}
