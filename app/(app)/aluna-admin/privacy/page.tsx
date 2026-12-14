import Link from 'next/link';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyRequestLabel } from '@/lib/privacy';

const sections = [
  ['Privacy Requests', ['access','correction','erasure','restriction','objection','portability','consent','human_review']],
  ['Privacy Support', ['support','complaint','question','follow_up']],
  ['Portability Exports', ['portability']],
  ['Account Deletion', ['deletion']],
] as const;

export default async function PrivacyDashboard({ searchParams }: {
  searchParams: Promise<{ type?: string; status?: string; verification?: string; assigned?: string; from?: string; to?: string }>;
}) {
  const { db } = await requireAlunaSuperAdmin();
  const filters = await searchParams;
  const count = async (status: string) => {
    const { count, error } = await db.from('aluna_privacy_requests').select('id', { head: true, count: 'exact' }).eq('status', status);
    return error ? null : count;
  };
  const [newCount, reviewCount, completedCount, overdueCount] = await Promise.all([
    count('new'), count('under_review'), count('completed'),
    db.from('aluna_privacy_requests').select('id', { head: true, count: 'exact' })
      .lt('deadline_at', new Date().toISOString()).not('status', 'in', '(completed,denied)')
      .then(({ count, error }) => error ? null : count),
  ]);
  let query = db.from('aluna_privacy_requests').select('id,request_type,requester_email,status,verification_status,submitted_at,deadline_at,assigned_admin,export_scope,download_expires_at,download_consumed_at,completed_at')
    .order('submitted_at', { ascending: false }).limit(200);
  if (filters.type) query = query.eq('request_type', filters.type);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.verification) query = query.eq('verification_status', filters.verification);
  if (filters.assigned) query = query.eq('assigned_admin', filters.assigned);
  if (filters.from && /^\d{4}-\d{2}-\d{2}$/.test(filters.from)) query = query.gte('submitted_at', filters.from);
  if (filters.to && /^\d{4}-\d{2}-\d{2}$/.test(filters.to)) query = query.lte('submitted_at', `${filters.to}T23:59:59Z`);
  const { data: rows, error } = await query;
  return <div className="space-y-6">
    <header><p className="deck-label">ALUNA · RESTRICTED</p><h1 className="mt-2 text-4xl">Privacy Dashboard</h1><p className="text-muted">Verified privacy requests, support, deadlines and audit.</p></header>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[['New',newCount],['Under review',reviewCount],['Completed',completedCount],['Overdue',overdueCount]].map(([label,value]) => <Card title={String(label)} key={String(label)}><p className="metric-number text-3xl text-gold">{value ?? '—'}</p></Card>)}</div>
    <Card title="Filter requests"><form className="grid gap-3 sm:grid-cols-3">
      <label>Type<input name="type" defaultValue={filters.type} placeholder="Request type" className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
      <label>Status<input name="status" defaultValue={filters.status} placeholder="Status" className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
      <label>Verification<input name="verification" defaultValue={filters.verification} placeholder="Verification" className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
      <label>Assigned admin ID<input name="assigned" defaultValue={filters.assigned} className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
      <label>From<input type="date" name="from" defaultValue={filters.from} className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
      <label>To<input type="date" name="to" defaultValue={filters.to} className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy sm:col-span-3">Apply filters</button>
    </form></Card>
    {error && <p role="alert" className="text-red-300">Could not load privacy requests.</p>}
    {sections.map(([title, types]) => <Card key={title} title={title}>
      <div className="space-y-2">{rows?.filter(row => (types as readonly string[]).includes(row.request_type)).map(row => <Link key={row.id} href={`/aluna-admin/privacy/${row.id}`} className="block rounded-lg border border-line p-3 hover:border-gold">
        <span className="font-semibold">{privacyRequestLabel(row.request_type)}</span> · {row.id.slice(0,8)}<br/>
        <span className="text-sm text-muted">{row.status} · {row.verification_status} · Due {row.deadline_at.slice(0,10)} · {row.requester_email}</span>
      </Link>)}{!rows?.some(row => (types as readonly string[]).includes(row.request_type)) && <p className="text-muted">No matching requests.</p>}</div>
    </Card>)}
    <p className="text-xs text-muted">Showing the latest 200 matching requests. Download and response history is recorded per request.</p>
  </div>;
}
