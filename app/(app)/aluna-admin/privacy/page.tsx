import { amsterdamTime, amsterdamDayStart, amsterdamNextDayStart } from '@/lib/amsterdam-time';
import Link from 'next/link';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyDashboardSections, privacyDashboardTypes } from '@/lib/privacy-dashboard';
import { administratorFullName } from '@/lib/administrator-name';
import { privacyIdPattern, normalizePrivacyEmail } from '@/lib/privacy-requests-server';

const pageSize = 25;
const categories: Array<[string, string, ReadonlyArray<readonly [string, string]>]> = [
  ['privacy_rights', 'Privacy Rights', privacyDashboardSections[0].types],
  ['privacy_support', 'Privacy Support', privacyDashboardSections[1].types],
  ['portability', 'Data Portability', privacyDashboardSections[2].types],
  ['deletion', 'Account Deletion', privacyDashboardSections[3].types],
];
const input = 'mt-1 w-full rounded-lg border border-line bg-input p-2';

export default async function PrivacyDashboard({ searchParams }: {
  searchParams: Promise<{ user?: string; email?: string; category?: string; type?: string; status?: string; verification?: string; assigned?: string; from?: string; to?: string; page?: string }>;
}) {
  const { user, db } = await requireAlunaSuperAdmin();
  const filters = await searchParams;
  const page = Math.max(1, Number.parseInt(filters.page ?? '1', 10) || 1);
  const selectedCategory = categories.find(([key]) => key === filters.category);
  const allowedTypes = selectedCategory ? selectedCategory[2] : privacyDashboardTypes;
  const selectedType = allowedTypes.some(([key]) => key === filters.type) ? filters.type : undefined;
  const selectedStatus = ['new', 'under_review', 'completed', 'overdue'].includes(filters.status ?? '') ? filters.status : undefined;
  const now = new Date().toISOString();

  const statusQuery = (status: string) => {
    let query = db.from('aluna_privacy_requests').select('id', { head: true, count: 'exact' });
    if (status === 'under_review') query = query.in('status', ['under_review', 'awaiting_verification', 'prepared']);
    else if (status === 'completed') query = query.in('status', ['completed', 'denied']);
    else if (status === 'overdue') query = query.lt('deadline_at', now).not('status', 'in', '(completed,denied)');
    else query = query.eq('status', 'new');
    return query;
  };
  const [newResult, reviewResult, completedResult, overdueResult, ...categoryResults] = await Promise.all([
    statusQuery('new'), statusQuery('under_review'), statusQuery('completed'), statusQuery('overdue'),
    ...privacyDashboardTypes.map(([type]) => db.from('aluna_privacy_requests').select('id', { head: true, count: 'exact' }).eq('request_type', type)),
  ]);
  const statusCards = [
    ['New', 'new', newResult.count], ['Under review', 'under_review', reviewResult.count],
    ['Completed', 'completed', completedResult.count], ['Overdue', 'overdue', overdueResult.count],
  ] as const;
  const typeCounts = new Map(privacyDashboardTypes.map(([type], index) => [type, categoryResults[index].count]));

  const { data: adminRows } = await db.from('aluna_super_admins').select('profile_id');
  const adminIds = (adminRows ?? []).map(row => row.profile_id);
  const { data: adminProfiles } = adminIds.length
    ? await db.from('profiles').select('id,first_name,last_name,display_name').in('id', adminIds)
    : { data: [] as { id: string; first_name: string | null; last_name: string | null; display_name: string | null }[] };

  let query = db.from('aluna_privacy_requests')
    .select('id,user_id,request_type,requester_email,status,verification_status,submitted_at,deadline_at,assigned_admin', { count: 'exact' });
  if (privacyIdPattern.test(filters.user ?? '')) query = query.eq('user_id', filters.user!);
  if (normalizePrivacyEmail(filters.email ?? '')) query = query.eq('requester_email', filters.email!.trim().toLowerCase());
  if (selectedCategory) query = query.in('request_type', selectedCategory[2].map(([key]) => key));
  if (selectedType) query = query.eq('request_type', selectedType);
  if (selectedStatus === 'under_review') query = query.in('status', ['under_review', 'awaiting_verification', 'prepared']);
  else if (selectedStatus === 'completed') query = query.in('status', ['completed', 'denied']);
  else if (selectedStatus === 'overdue') query = query.lt('deadline_at', now).not('status', 'in', '(completed,denied)');
  else if (selectedStatus) query = query.eq('status', selectedStatus);
  if (['pending','authenticated','email_verified','manual_pending','manual_verified','failed'].includes(filters.verification ?? ''))
    query = query.eq('verification_status', filters.verification!);
  if (filters.assigned === 'me') query = query.eq('assigned_admin', user.id);
  else if (filters.assigned === 'unassigned') query = query.is('assigned_admin', null);
  else if (adminIds.includes(filters.assigned ?? '')) query = query.eq('assigned_admin', filters.assigned!);
  if (amsterdamDayStart(filters.from ?? '')) query = query.gte('submitted_at', amsterdamDayStart(filters.from!)!);
  if (amsterdamNextDayStart(filters.to ?? '')) query = query.lt('submitted_at', amsterdamNextDayStart(filters.to!)!);
  const { data: rows, count, error } = await query.order('submitted_at', { ascending: false }).order('id').range((page - 1) * pageSize, page * pageSize - 1);
  const params = new URLSearchParams(Object.entries(filters).filter(([key, value]) => key !== 'page' && value).map(([key, value]) => [key, value!]));
  const pageHref = (next: number) => `/aluna-admin/privacy?${new URLSearchParams([...params.entries(), ['page', String(next)]])}`;
  return <div className="space-y-6">
    <header><p className="deck-label">ALUNA · RESTRICTED</p><h1 className="mt-2 text-4xl">Privacy Dashboard</h1><p className="text-muted">Verified privacy requests, support, deadlines and audit.</p></header>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{statusCards.map(([label, key, value]) =>
      <Link key={key} href={`/aluna-admin/privacy?status=${key}`}><Card title={label}><p className="metric-number text-3xl text-gold">{value ?? '—'}</p></Card></Link>)}</div>
    <p className="text-sm text-muted">Overdue is a deadline condition and may overlap New or Under review.</p>
    <Card title="Filter requests"><form className="grid gap-3 sm:grid-cols-3">
      <label>User ID<input name="user" defaultValue={filters.user} className={input}/></label>
      <label>Email address<input name="email" type="email" defaultValue={filters.email} className={input}/></label>
      <label>Category<select name="category" defaultValue={selectedCategory?.[0] ?? ''} className={input}><option value="">All categories</option>{categories.map(([key,title]) => <option key={key} value={key}>{title}</option>)}</select></label>
      <label>Request type<select name="type" defaultValue={selectedType ?? ''} className={input}><option value="">All request types</option>{allowedTypes.map(([key,title]) => <option key={key} value={key}>{title}</option>)}</select></label>
      <label>Processing status<select name="status" defaultValue={selectedStatus ?? ''} className={input}><option value="">All statuses</option>{statusCards.map(([title,key]) => <option key={key} value={key}>{title}</option>)}</select></label>
      <label>Identity verification<select name="verification" defaultValue={filters.verification ?? ''} className={input}><option value="">All verification states</option>{['pending','authenticated','email_verified','manual_pending','manual_verified','failed'].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label>
      <label>Assigned administrator<select name="assigned" defaultValue={filters.assigned ?? ''} className={input}><option value="">All administrators</option><option value="me">Assigned to me</option><option value="unassigned">Unassigned</option>{(adminProfiles ?? []).map(admin => <option key={admin.id} value={admin.id}>{administratorFullName(admin)}</option>)}</select></label>
      <label>From date<input type="date" name="from" defaultValue={filters.from} className={input}/></label>
      <label>To date<input type="date" name="to" defaultValue={filters.to} className={input}/></label>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Apply filters</button><Link href="/aluna-admin/privacy" className="rounded-xl border border-line px-4 py-2 text-center">Reset filters</Link>
    </form></Card>
    {error && <p role="alert" className="text-red-300">Could not load privacy requests.</p>}
    <div className="grid gap-4 md:grid-cols-2">{categories.map(([category, title, types]) => <Card key={category} title={title}>
      <div className="space-y-2">{types.map(([type, label]) => <details key={type} className="rounded-lg border border-line p-3"><summary className="cursor-pointer text-gold">{label} · {typeCounts.get(type) ?? '—'}</summary>
        <div className="mt-2 space-y-2">{rows?.filter(row => row.request_type === type).map(row => <Link key={row.id} href={`/aluna-admin/privacy/${row.id}`} className="block rounded-lg border border-line p-2 hover:border-gold">{row.id.slice(0,8)} · {row.status} · Due {amsterdamTime(row.deadline_at)}</Link>)}
        {!rows?.some(row => row.request_type === type) && <p className="text-sm text-muted">No requests on this page.</p>}
        <Link href={`/aluna-admin/privacy?type=${type}`} className="text-sm text-gold">View all {label.toLowerCase()} requests →</Link></div></details>)}</div>
    </Card>)}</div>
    <p className="text-sm">{count ?? 0} matching requests · page {page}</p>
    <nav aria-label="Request pages" className="flex gap-4 text-gold">{page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}{count != null && page * pageSize < count && <Link href={pageHref(page + 1)}>Next</Link>}</nav>
  </div>;
}
