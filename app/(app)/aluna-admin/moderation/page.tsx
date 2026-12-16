import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Card } from '@/components/ui';
import { AdminReturnLink, DashboardFilterErrors, DashboardResults, DashboardStatusCards } from '@/components/admin-dashboard';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { reportCategories } from '@/lib/community-safety';
import {
  applyDashboardConditions, dashboardHref, dashboardParams, dashboardStatuses, dossierHref, loadDashboard,
  needsDashboardRedirect, type SearchParams,
} from '@/lib/admin-dashboard';
import { moderationDashboardStatuses, moderationFacets, moderationFilterKeys, readModerationDashboard } from '@/lib/moderation-dashboard';
import { retryAccountMediaCleanup } from './media-actions';

const path = '/aluna-admin/moderation';
const input = 'mt-1 block w-full rounded-lg border border-line bg-input p-2';

export default async function ModerationQueue({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { db } = await requireAlunaSuperAdmin();
  const now = new Date().toISOString();
  const params = await searchParams;
  const { filters, errors, conditions } = readModerationDashboard(params);
  const cleanupStatus = params.cleanup === 'complete' || params.cleanup === 'pending' ? params.cleanup : undefined;

  if (!errors.length && needsDashboardRedirect(params, filters, moderationFilterKeys)) {
    redirect(dashboardHref(path, { ...filters, cleanup: cleanupStatus }));
  }

  const page = Number(filters.page ?? 1);
  const context = dashboardParams(filters);
  const [dashboard, cleanup] = await Promise.all([
    errors.length ? null : loadDashboard({
      conditions, status: filters.status, mapping: moderationDashboardStatuses, now, facets: moderationFacets, page,
      count: conditions => applyDashboardConditions(
        db.from('aluna_community_reports').select('id', { head: true, count: 'exact' }), conditions,
      ),
      list: (conditions, start, end) => applyDashboardConditions(
        db.from('aluna_community_reports').select('id,target_kind,category,status,created_at'), conditions,
      ).order('created_at', { ascending: false }).order('id').range(start, end),
    }),
    db.rpc('aluna_pending_account_media_cleanup'),
  ]);

  return <div className="space-y-6">
    <header><AdminReturnLink/><h1 className="mt-2 text-4xl">Community Moderation</h1></header>
    <DashboardStatusCards path={path} filters={filters} counts={dashboard?.statusCounts} disabled={errors.length > 0} compact/>
    <Card title="Filter reports">
      {errors.length > 0 && <DashboardFilterErrors errors={errors}/>}
      <form key={context} action={path} method="get" className="grid items-end gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap">
        <label><span id="moderation-status-label">Processing status</span><select aria-labelledby="moderation-status-label" name="status" defaultValue={filters.status ?? ''} className={input}>
          <option value="">All statuses</option>
          {Object.entries(dashboardStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label><span id="moderation-category-label">Category</span><select aria-labelledby="moderation-category-label" name="category" defaultValue={filters.category ?? ''} className={input}>
          <option value="">All categories</option>
          {Object.entries(reportCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <button className="rounded-lg bg-gold px-4 py-2 text-navy">Apply filters</button>
        <Link prefetch={false} href={path} className="rounded-lg border border-line px-4 py-2 text-center">Reset filters</Link>
      </form>
    </Card>
    {dashboard?.failed && <p role="alert" className="text-red-300">Some reports or counts could not be loaded.</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(reportCategories).map(([key, label]) => !dashboard
        ? <p key={key} className="rounded-lg border border-line p-3">{label} · —</p>
        : <Link key={key} prefetch={false}
        href={dashboardHref(path, { ...filters, category: key, page: undefined }) + '#requests'}
        className="rounded-lg border border-line p-3 hover:border-gold">{label} · {dashboard?.counts.get(key) ?? '—'}</Link>)}
    </div>
    {cleanupStatus && <p role="status">{cleanupStatus === 'complete' ? 'Media cleanup completed.' : 'Media cleanup is still pending.'}</p>}
    {cleanup.error && <p role="alert">Could not load pending account media cleanup.</p>}
    {cleanup.data?.length > 0 && <Card title="Pending account media cleanup"><ul className="space-y-3">
      {(cleanup.data as { account_id: string; pending_objects: number }[]).map(({ account_id, pending_objects }) =>
        <li key={account_id} className="flex flex-wrap items-center justify-between gap-3">
          <span className="break-all text-sm">{account_id} · {pending_objects} files</span>
          <form action={retryAccountMediaCleanup.bind(null, account_id, context)}>
            <button className="rounded-lg border border-line px-3 py-2 text-gold">Retry cleanup</button>
          </form>
        </li>)}
    </ul></Card>}
    <section id="requests" className="space-y-4">
      {dashboard && <Link prefetch={false} href={dashboardHref(path, { ...filters, page: undefined }) + '#requests'} className="text-gold">View all reports →</Link>}
      {dashboard && <Card title="Reports">
        <ul className="divide-y divide-line">{dashboard.rows?.map(row => <li key={row.id} className="py-3">
          <Link className="block text-gold" href={dossierHref(`${path}/${row.id}`, context)} prefetch={false}>
            {reportCategories[row.category as keyof typeof reportCategories]} · {row.target_kind} · {row.id.slice(0, 8)}
          </Link>
          <time className="text-sm text-muted" dateTime={row.created_at}>{amsterdamTime(row.created_at)} · {row.status.replaceAll('_', ' ')}</time>
        </li>)}</ul>
        {dashboard.total === 0 && <p>No reports match these filters.</p>}
        {dashboard.total !== null && dashboard.total > 0 && dashboard.rows?.length === 0 && <p>No reports on this page.</p>}
        <DashboardResults path={path} filters={filters} page={page} total={dashboard.total} noun="reports"/>
      </Card>}
    </section>
  </div>;
}
