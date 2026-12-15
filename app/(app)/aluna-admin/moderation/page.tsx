import Link from 'next/link';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { retryAccountMediaCleanup } from './media-actions';
import { reportCategories } from '@/lib/community-safety';
const states = { new:'New',under_review:'Under review',completed:'Completed',overdue:'Overdue' } as const;
export default async function ModerationQueue({ searchParams }: {
  searchParams: Promise<{ status?: string; category?: string; page?: string; cleanup?: string }>;
}) {
  const { db } = await requireAlunaSuperAdmin();
  const params = await searchParams;
  const status = (params.status && Object.hasOwn(states, params.status) ? params.status : 'new') as keyof typeof states;
  const category = params.category && Object.hasOwn(reportCategories, params.category) ? params.category : '';
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);
  const size = 25;
  const now = new Date().toISOString();
  // The Supabase builder preserves its select/count shape across these filters.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const applyStatus = (query: any, state: keyof typeof states) => state === 'new' ? query.eq('status','pending') : state === 'under_review' ? query.eq('status','under_review') : state === 'completed' ? query.in('status',['resolved','dismissed']) : query.in('status',['pending','under_review']).lt('deadline_at',now);
  let query = applyStatus(db.from('aluna_community_reports').select('id,target_kind,category,status,created_at,deadline_at', { count:'exact' }),status);
  if (category) query = query.eq('category',category);
  const [{ data, count, error }, statusCounts, categoryCounts, cleanup] = await Promise.all([
    query.order('created_at',{ascending:false}).order('id').range((page-1)*size,page*size-1),
    Promise.all(Object.keys(states).map(key => applyStatus(db.from('aluna_community_reports').select('id',{head:true,count:'exact'}),key as keyof typeof states))),
    Promise.all(Object.keys(reportCategories).map(key => applyStatus(db.from('aluna_community_reports').select('id',{head:true,count:'exact'}).eq('category',key),status))),
    db.rpc('aluna_pending_account_media_cleanup'),
  ]);
  if (error) return <Card title="Community Moderation unavailable"><p role="alert">The Staging moderation dossier migration is still pending. Existing reports remain preserved.</p></Card>;
  const filtered = new URLSearchParams({status,...(category ? {category} : {})});
  return <div className="space-y-6">
    <header><Link href="/aluna-admin" className="text-gold">Aluna Administration</Link><h1 className="mt-2 text-4xl">Community Moderation</h1></header>
    <nav aria-label="Report status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(states).map(([key,label],index) => <Link key={key} href={`?status=${key}`} aria-current={key===status?'page':undefined} className={`rounded-lg border p-3 ${key===status?'border-gold text-gold':'border-line'}`}>{label} · {statusCounts[index].count ?? '—'}</Link>)}</nav>
    <Card title="Filter reports"><form className="flex flex-wrap items-end gap-3"><label>Status<select name="status" defaultValue={status} className="mt-1 block rounded-lg border border-line bg-input p-2">{Object.entries(states).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>Category<select name="category" defaultValue={category} className="mt-1 block rounded-lg border border-line bg-input p-2"><option value="">All categories</option>{Object.entries(reportCategories).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label><button className="rounded-lg bg-gold px-4 py-2 text-navy">Apply filters</button><Link href="/aluna-admin/moderation" className="rounded-lg border border-line px-4 py-2">Reset filters</Link></form></Card>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(reportCategories).map(([key,label],index) => <Link key={key} href={`?status=${status}&category=${key}`} className="rounded-lg border border-line p-3 hover:border-gold">{label} · {categoryCounts[index].count ?? '—'}</Link>)}</div>
    {params.cleanup && <p role="status">{params.cleanup==='complete'?'Media cleanup completed.':'Media cleanup is still pending.'}</p>}
    {cleanup.error && <p role="alert">Could not load pending account media cleanup.</p>}
    {cleanup.data?.length > 0 && <Card title="Pending account media cleanup"><ul className="space-y-3">{(cleanup.data as {account_id:string;pending_objects:number}[]).map(({account_id,pending_objects}) => <li key={account_id} className="flex flex-wrap items-center justify-between gap-3"><span className="break-all text-sm">{account_id} · {pending_objects} files</span><form action={retryAccountMediaCleanup.bind(null,account_id)}><button className="rounded-lg border border-line px-3 py-2 text-gold">Retry cleanup</button></form></li>)}</ul></Card>}
    <Card title={states[status]}><ul className="divide-y divide-line">{data?.map((row: {id:string;category:string;target_kind:string;created_at:string;status:string}) => <li key={row.id} className="py-3"><Link className="block text-gold" href={`/aluna-admin/moderation/${row.id}`}>{reportCategories[row.category as keyof typeof reportCategories]} · {row.target_kind} · {row.id.slice(0,8)}</Link><time className="text-sm text-muted" dateTime={row.created_at}>{amsterdamTime(row.created_at)} · {row.status.replaceAll('_',' ')}</time></li>)}</ul>{!data?.length && <p>No reports match these filters.</p>}<p className="mt-3 text-sm">{count ?? 0} matching reports · page {page}</p><nav aria-label="Report pages" className="mt-4 flex gap-4 text-gold">{page>1 && <Link href={`?${filtered}&page=${page-1}`}>Previous</Link>}{count != null && page*size<count && <Link href={`?${filtered}&page=${page+1}`}>Next</Link>}</nav></Card>
  </div>;
}
