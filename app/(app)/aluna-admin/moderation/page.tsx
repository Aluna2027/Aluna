import Link from 'next/link';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { retryAccountMediaCleanup } from './media-actions';
import { reportCategories, reportStatuses } from '@/lib/community-safety';

export default async function ModerationQueue({ searchParams }: {
  searchParams: Promise<{ status?: string; page?: string; cleanup?: string }>;
}) {
  const { client, db } = await requireAlunaSuperAdmin();
  const params = await searchParams;
  const status = (params.status && Object.hasOwn(reportStatuses, params.status) ? params.status : 'pending') as keyof typeof reportStatuses;
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? '1', 10) || 1));
  const size = 25;
  const { data, error } = await client.from('aluna_community_reports')
    .select('id, target_kind, category, created_at')
    .eq('status', status).order('created_at', { ascending: false }).order('id')
    .range((page - 1) * size, page * size);
  if (error) throw new Error('Could not load the moderation queue.');
  const cleanup = await db.rpc('aluna_pending_account_media_cleanup');

  return <div className="space-y-6">
    <header>
      <Link href="/aluna-admin" className="text-gold">Aluna Administration</Link>
      <h1 className="mt-2 text-4xl">Community Moderation</h1>
    </header>
    <nav aria-label="Report status" className="flex flex-wrap gap-3">
      {Object.entries(reportStatuses).map(([key, label]) => (
        <Link key={key} href={`?status=${key}`} aria-current={key === status ? 'page' : undefined}
          className={`rounded-lg border px-3 py-2 ${key === status ? 'border-gold text-gold' : 'border-line'}`}>{label}</Link>
      ))}
    </nav>
    {params.cleanup && <p role="status">{params.cleanup === 'complete' ? 'Media cleanup completed.' : 'Media cleanup is still pending.'}</p>}
    {cleanup.error && <p role="alert">Could not load pending account media cleanup.</p>}
    {cleanup.data?.length > 0 && <Card title="Pending account media cleanup">
      <ul className="space-y-3">
        {(cleanup.data as { account_id: string; pending_objects: number }[]).map(({ account_id, pending_objects }) => (
          <li key={account_id} className="flex flex-wrap items-center justify-between gap-3">
            <span className="break-all text-sm">{account_id} · {pending_objects} files</span>
            <form action={retryAccountMediaCleanup.bind(null, account_id)}>
              <button className="rounded-lg border border-line px-3 py-2 text-gold">Retry cleanup</button>
            </form>
          </li>
        ))}
      </ul>
    </Card>}
    <Card title={reportStatuses[status]}>
      <ul className="divide-y divide-line">
        {data.slice(0, size).map((row) => <li key={row.id} className="py-3">
          <Link className="block text-gold" href={`/aluna-admin/moderation/${row.id}`}>
            {reportCategories[row.category as keyof typeof reportCategories]} · {row.target_kind}
          </Link>
          <time className="text-sm text-muted" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString('en-GB', { timeZone: 'UTC' })} UTC</time>
        </li>)}
      </ul>
      {!data.length && <p>No reports on this page.</p>}
      <nav aria-label="Report pages" className="mt-4 flex gap-4 text-gold">
        {page > 1 && <Link href={`?status=${status}&page=${page - 1}`}>Previous</Link>}
        {data.length > size && <Link href={`?status=${status}&page=${page + 1}`}>Next</Link>}
      </nav>
    </Card>
  </div>;
}
