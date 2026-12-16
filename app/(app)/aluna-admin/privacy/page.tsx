import { amsterdamTime } from '@/lib/amsterdam-time';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Card } from '@/components/ui';
import { AdminReturnLink, DashboardFilterErrors, DashboardResults, DashboardStatusCards } from '@/components/admin-dashboard';
import { PrivacyFilterScope } from '@/components/privacy-filter-scope';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import {
  applyDashboardConditions, dashboardHref, dashboardParams, dashboardStatuses, dossierHref, loadDashboard,
  needsDashboardRedirect, type SearchParams,
} from '@/lib/admin-dashboard';
import {
  privacyDashboardSections, privacyDashboardStatuses, privacyFacets, privacyFilterKeys, privacyVerificationStates,
  readPrivacyDashboard, withPrivacyCategory, withPrivacyType,
} from '@/lib/privacy-dashboard';
import { administratorFullName } from '@/lib/administrator-name';

const path = '/aluna-admin/privacy';
const input = 'mt-1 w-full min-w-0 rounded-lg border border-line bg-input p-2';

export default async function PrivacyDashboard({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, db } = await requireAlunaSuperAdmin();
  const now = new Date().toISOString();
  const params = await searchParams;
  const adminResult = await db.from('aluna_super_admins').select('profile_id');
  const adminIds = (adminResult.data ?? []).map(row => row.profile_id);
  const { values, filters, errors, conditions } = readPrivacyDashboard(
    params, user.id, adminResult.error ? undefined : new Set(adminIds),
  );

  if (!errors.length && needsDashboardRedirect(params, filters, privacyFilterKeys)) redirect(dashboardHref(path, filters));

  const page = Number(filters.page ?? 1);
  const context = dashboardParams(filters);
  const [dashboard, profiles] = await Promise.all([
    errors.length ? null : loadDashboard({
      conditions, status: filters.status, mapping: privacyDashboardStatuses, now, facets: privacyFacets, page,
      count: conditions => applyDashboardConditions(
        db.from('aluna_privacy_requests').select('id', { head: true, count: 'exact' }), conditions,
      ),
      list: (conditions, start, end) => applyDashboardConditions(
        db.from('aluna_privacy_requests').select('id,request_type,status,deadline_at'), conditions,
      ).order('submitted_at', { ascending: false }).order('id').range(start, end),
    }),
    adminIds.length ? db.from('profiles').select('id,first_name,last_name,display_name').in('id', adminIds) : null,
  ]);

  const rows = dashboard?.rows;
  const admins = profiles?.data ?? [];
  const assignedUnavailable = values.assigned && !['me', 'unassigned'].includes(values.assigned) &&
    !admins.some(admin => admin.id === values.assigned);

  return <div className="space-y-6">
    <header>
      <AdminReturnLink/>
      <h1 className="mt-2 text-4xl">Privacy Dashboard</h1>
      <p className="text-muted">Verified privacy requests, support, deadlines and audit.</p>
    </header>
    <DashboardStatusCards path={path} filters={filters} counts={dashboard?.statusCounts} disabled={errors.length > 0}/>
    <p className="text-sm text-muted">Overdue is a deadline condition and may overlap New or Under review.</p>
    <Card title="Filter requests">
      {(adminResult.error || profiles?.error) && <p role="alert" className="mb-3 text-red-300">Could not load administrator names.</p>}
      {errors.length > 0 && <DashboardFilterErrors errors={errors}/>}
      <form key={JSON.stringify(values)} action={path} method="get" className="grid gap-3 sm:grid-cols-3">
        <label>User ID<input name="user" defaultValue={values.user} className={input}/></label>
        <label>Email address<input name="email" type="email" defaultValue={values.email} className={input}/></label>
        <PrivacyFilterScope category={filters.category} type={filters.type} className={input}/>
        <label><span id="privacy-status-label">Processing status</span><select aria-labelledby="privacy-status-label" name="status" defaultValue={filters.status ?? ''} className={input}>
          <option value="">All statuses</option>
          {Object.entries(dashboardStatuses).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select></label>
        <label><span id="privacy-verification-label">Identity verification</span><select aria-labelledby="privacy-verification-label" name="verification" defaultValue={filters.verification ?? ''} className={input}>
          <option value="">All verification states</option>
          {privacyVerificationStates.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
        </select></label>
        <label><span id="privacy-assigned-label">Assigned administrator</span><select aria-labelledby="privacy-assigned-label" name="assigned" defaultValue={values.assigned ?? ''} className={input}>
          <option value="">All administrators</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
          {admins.map(admin => <option key={admin.id} value={admin.id}>{administratorFullName(admin)}</option>)}
          {assignedUnavailable && <option value={values.assigned}>Unavailable administrator</option>}
        </select></label>
        <label>From date<input type="date" name="from" defaultValue={values.from} className={input}/></label>
        <label>To date<input type="date" name="to" defaultValue={values.to} className={input}/></label>
        <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Apply filters</button>
        <Link prefetch={false} href={path} className="rounded-xl border border-line px-4 py-2 text-center">Reset filters</Link>
      </form>
    </Card>
    {dashboard?.failed && <p role="alert" className="text-red-300">Some privacy requests or counts could not be loaded.</p>}
    <section id="requests" className="space-y-4">
      {dashboard && <Link prefetch={false} href={dashboardHref(path, { ...filters, page: undefined }) + '#requests'} className="text-gold">View all requests →</Link>}
      <div className="grid gap-4 md:grid-cols-2">{privacyDashboardSections.map(({ key, title, types }) => {
        const counts = types.map(([type]) => dashboard?.counts.get(type));
        const total = counts.every(value => typeof value === 'number') ? counts.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null;
        return <Card key={key} title={title}>
          <p className="mb-2 text-sm">{total === null ? 'Matching requests unavailable' : `${total} matching requests`}</p>
          {dashboard && <Link prefetch={false} href={dashboardHref(path, withPrivacyCategory(filters, key)) + '#requests'} className="mb-3 inline-block text-sm text-gold">
            View {title} requests →
          </Link>}
          <div className="space-y-2">{types.map(([type, label], index) => {
            const typeRows = rows?.filter(row => row.request_type === type);
            return <details key={type} className="rounded-lg border border-line p-3" open={filters.type === type ? true : undefined}>
              <summary className="cursor-pointer text-gold">{label} · {counts[index] ?? '—'}</summary>
              <div className="mt-2 space-y-2">
                {typeRows?.map(row => <Link key={row.id} href={dossierHref(`${path}/${row.id}`, context)} prefetch={false}
                  className="block rounded-lg border border-line p-2 hover:border-gold">
                  {row.id.slice(0, 8)} · {row.status} · Due {amsterdamTime(row.deadline_at)}
                </Link>)}
                {dashboard && (rows === null || (dashboard.total === null && !typeRows?.length))
                  ? <p className="text-sm text-muted">Could not load requests.</p>
                  : dashboard && !typeRows?.length && <p className="text-sm text-muted">
                    {counts[index] === 0 ? 'No matching requests.' : 'No requests of this type on this page.'}
                  </p>}
                {dashboard && <Link prefetch={false} href={dashboardHref(path, withPrivacyType(filters, type)) + '#requests'} className="text-sm text-gold">
                  View all {label.toLowerCase()} requests →
                </Link>}
              </div>
            </details>;
          })}</div>
        </Card>;
      })}</div>
      {dashboard && <>
        {dashboard.total === 0 && <p>No requests match these filters.</p>}
        {dashboard.total !== null && dashboard.total > 0 && rows?.length === 0 && <p>No requests on this page.</p>}
        <DashboardResults path={path} filters={filters} page={page} total={dashboard.total} noun="requests"/>
      </>}
    </section>
  </div>;
}
