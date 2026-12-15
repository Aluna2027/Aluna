import Link from 'next/link';
import { Card } from '@/components/ui';
import { ConfirmSubmitButton } from '@/components/confirm-submit-button';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { administratorFullName } from '@/lib/administrator-name';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { iconColors } from '@/lib/icon-colors';
import { manageRetentionHold } from './actions';

const pageSize = 25;
const input = 'mt-1 w-full rounded-lg border border-line bg-input p-2';
const statuses = new Set(['expired_review','active_hold','unresolved_classification','within_period']);
const actions = new Set(['reassess_hold','hold_active','classify','review_disposition','none']);

export default async function DataRetention({ searchParams }: {
  searchParams: Promise<{ policy?: string; state?: string; hold?: string; action?: string; before?: string; page?: string; status?: string; error?: string }>;
}) {
  const { db } = await requireAlunaSuperAdmin();
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? '1', 10) || 1));
  const policy = ['B14','B15'].includes(params.policy ?? '') ? params.policy : undefined;
  const state = statuses.has(params.state ?? '') ? params.state : undefined;
  const holdFilter = ['active','none'].includes(params.hold ?? '') ? params.hold : undefined;
  const actionFilter = actions.has(params.action ?? '') ? params.action : undefined;
  const before = /^\d{4}-\d{2}-\d{2}$/.test(params.before ?? '') && !Number.isNaN(Date.parse(`${params.before}T00:00:00Z`)) ? params.before : undefined;

  const [policiesResult, expiredResult, holdsCount, pendingResult, holdsResult, auditResult] = await Promise.all([
    db.from('aluna_retention_policies').select('code,category,retention_rule,start_event,exception_rule,enforcement,implementation_status,policy_version',{count:'exact'}).order('code'),
    db.from('aluna_retention_case_review').select('record_id',{head:true,count:'exact'}).lte('expires_at',new Date().toISOString()),
    db.from('aluna_retention_holds').select('id',{head:true,count:'exact'}).is('released_at',null),
    db.from('aluna_account_deletion_media').select('object_path',{head:true,count:'exact'}),
    db.from('aluna_retention_holds').select('id,policy_code,source_table,record_id,justification,release_condition,responsible_admin,created_at,next_review_at,reviewed_at').is('released_at',null).order('next_review_at').limit(25),
    db.from('aluna_retention_audit').select('id,policy_code,record_id,administrator_id,action,justification,result,occurred_at').order('occurred_at',{ascending:false}).limit(25),
  ]);
  let reviewQuery = db.from('aluna_retention_case_review')
    .select('policy_code,source_table,record_id,completion_at,expires_at,hold_id,next_review_at,retention_status,required_action',{count:'exact'});
  if (policy) reviewQuery = reviewQuery.eq('policy_code',policy);
  if (state) reviewQuery = reviewQuery.eq('retention_status',state);
  if (holdFilter === 'active') reviewQuery = reviewQuery.not('hold_id','is',null);
  if (holdFilter === 'none') reviewQuery = reviewQuery.is('hold_id',null);
  if (actionFilter) reviewQuery = reviewQuery.eq('required_action',actionFilter);
  if (before) reviewQuery = reviewQuery.lte('expires_at',`${before}T23:59:59Z`);
  const reviewResult = await reviewQuery.order('expires_at',{ascending:true,nullsFirst:false})
    .order('record_id').range((page-1)*pageSize,page*pageSize-1);
  const adminIds = [...new Set([...(holdsResult.data ?? []).map(row => row.responsible_admin),
    ...(auditResult.data ?? []).map(row => row.administrator_id)])];
  const { data: adminProfiles } = adminIds.length
    ? await db.from('profiles').select('id,first_name,last_name,display_name').in('id',adminIds)
    : { data: [] as { id:string;first_name:string|null;last_name:string|null;display_name:string|null }[] };
  const adminName = (id: string) => administratorFullName((adminProfiles ?? []).find(profile => profile.id===id) ??
    {first_name:null,last_name:null,display_name:null});
  const ready = !policiesResult.error && !expiredResult.error && !holdsCount.error && !reviewResult.error;
  const filters = new URLSearchParams(Object.entries(params).filter(([key,value]) => !['page','status','error'].includes(key) && value).map(([key,value]) => [key,value!]));
  const pageHref = (next:number) => `/aluna-admin/data-retention?${new URLSearchParams([...filters.entries(),['page',String(next)]])}`;

  return <div className="space-y-6">
    <header><p className="deck-label">ALUNA · RESTRICTED</p><Link className="text-sm text-gold" href="/aluna-admin">← Aluna Administration</Link><h1 className="mt-2 text-4xl">Data Retention &amp; Protection</h1><p className="mt-2 text-muted">Approved policy, case review, holds and minimal audit. Super Admin only.</p></header>
    {params.status && <p role="status" className="rounded-xl border border-gold p-3 text-gold">Hold action completed: {params.status}</p>}
    {params.error && <p role="alert" className="rounded-xl border border-red-700 p-3 text-red-300">Hold action failed ({params.error}); no result was confirmed.</p>}
    {!ready && <p role="alert" className="rounded-xl border border-line p-3">Retention management awaits its separately approved Staging migration. No review or hold action is available yet.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card title="Retention Policies" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{policiesResult.error ? '—' : policiesResult.count ?? '—'}</p></Card>
      <Card title="Expired Records" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{expiredResult.error ? '—' : expiredResult.count ?? '—'}</p><p className="text-xs">Completed B14/B15 cases past their ordinary maximum, including held cases; review before action.</p></Card>
      <Card title="Active Legal Holds" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{holdsCount.error ? '—' : holdsCount.count ?? '—'}</p></Card>
      <Card title="Pending Anonymization" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{pendingResult.error ? '—' : pendingResult.count ?? '—'}</p><p className="text-xs">Account media objects still in the existing deletion queue.</p></Card>
    </div>
    <Card title="Retention Policies" iconColor={iconColors.profile}><p className="mb-3 text-sm">Versioned B01–B24 metadata. A maximum is a ceiling, not automatic permission to retain.</p><div className="max-h-[36rem] space-y-3 overflow-y-auto">{(policiesResult.data ?? []).map(row => <details key={row.code} className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-gold">{row.code} · {row.category} · {row.implementation_status}</summary><dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2"><div><dt>Rule</dt><dd>{row.retention_rule}</dd></div><div><dt>Starts</dt><dd>{row.start_event}</dd></div><div><dt>Exception</dt><dd>{row.exception_rule}</dd></div><div><dt>Enforcement</dt><dd>{row.enforcement}</dd></div></dl></details>)}</div></Card>
    <Card title="Retention Review" iconColor={iconColors.profile}><p className="mb-3 text-sm">These case candidates are queried from the original Privacy and Moderation tables. Expiry is calculated from completion; a missing completion event is classified for review, not assumed expired. No automatic deletion is active.</p>
      <form className="mb-4 grid gap-3 sm:grid-cols-3"><label>Category<select name="policy" defaultValue={policy ?? ''} className={input}><option value="">B14 and B15</option><option value="B14">B14 · Privacy</option><option value="B15">B15 · Moderation</option></select></label><label>Retention status<select name="state" defaultValue={state ?? ''} className={input}><option value="">All</option>{[...statuses].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label><label>Legal hold<select name="hold" defaultValue={holdFilter ?? ''} className={input}><option value="">Either</option><option value="active">Active</option><option value="none">None</option></select></label><label>Required action<select name="action" defaultValue={actionFilter ?? ''} className={input}><option value="">All</option>{[...actions].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label><label>Expiry on or before<input type="date" name="before" defaultValue={before} className={input}/></label><button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Apply filters</button><Link href="/aluna-admin/data-retention" className="rounded-xl border border-line px-4 py-2 text-center">Reset</Link></form>
      {reviewResult.error && ready && <p role="alert">Could not load retention candidates.</p>}
      <div className="space-y-2">{(reviewResult.data ?? []).map(row => <div key={row.source_table+row.record_id} className="rounded-lg border border-line p-3 text-sm"><p>{row.policy_code} · {row.retention_status.replaceAll('_',' ')} · {row.record_id}</p><p>Completed: {row.completion_at ? amsterdamTime(row.completion_at) : 'unclassified'} · Limit: {row.expires_at ? amsterdamTime(row.expires_at) : 'review required'}</p><p>Required action: {row.required_action.replaceAll('_',' ')}</p><Link className="text-gold" href={row.policy_code==='B14'?`/aluna-admin/privacy/${row.record_id}`:`/aluna-admin/moderation/${row.record_id}`}>Open existing dossier →</Link></div>)}</div>
      <p className="mt-3 text-sm">{reviewResult.count ?? 0} matching cases · page {page}</p><nav aria-label="Retention pages" className="flex gap-4 text-gold">{page>1&&<Link href={pageHref(page-1)}>Previous</Link>}{reviewResult.count!=null&&page*pageSize<reviewResult.count&&<Link href={pageHref(page+1)}>Next</Link>}</nav>
    </Card>
    <Card title="Legal Holds" iconColor={iconColors.profile}><p className="mb-3 text-sm">Case-specific B14/B15 holds protect the referenced dossier from deletion. They do not freeze an entire account. Review each hold by its next review date.</p>
      {ready && <form action={manageRetentionHold} className="mb-5 grid gap-3 sm:grid-cols-2"><input type="hidden" name="action" value="create"/><label>Policy<select name="policy" required className={input}><option value="B14">B14 · Privacy Request</option><option value="B15">B15 · Moderation report</option></select></label><label>Existing record ID<input name="record" required maxLength={36} className={input}/></label><label className="sm:col-span-2">Specific lawful justification<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><label>Release condition<input name="release_condition" required minLength={10} maxLength={500} className={input}/></label><label>Next review date<input type="date" name="next_review_at" required className={input}/></label><button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy sm:col-span-2">Create case-specific hold</button></form>}
      <div className="space-y-3">{(holdsResult.data ?? []).map(row => <div key={row.id} className="rounded-xl border border-line p-3 text-sm"><p>{row.policy_code} · {row.record_id}</p><p>Responsible: {adminName(row.responsible_admin)} · Created {amsterdamTime(row.created_at)} · Review by {amsterdamTime(row.next_review_at)}</p><p>Reason: {row.justification} · Release when: {row.release_condition}</p><div className="mt-2 grid gap-3 md:grid-cols-2"><form action={manageRetentionHold} className="space-y-2"><input type="hidden" name="action" value="review"/><input type="hidden" name="policy" value={row.policy_code}/><input type="hidden" name="record" value={row.record_id}/><input type="hidden" name="hold" value={row.id}/><label>Review rationale<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><label>Next review<input type="date" name="next_review_at" required className={input}/></label><button className="rounded-lg border border-gold px-3 py-2 text-gold">Reassess hold</button></form><form action={manageRetentionHold} className="space-y-2"><input type="hidden" name="action" value="release"/><input type="hidden" name="policy" value={row.policy_code}/><input type="hidden" name="record" value={row.record_id}/><input type="hidden" name="hold" value={row.id}/><label>Release decision<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><ConfirmSubmitButton message="Release this hold? Any case details preserved solely by this hold will be permanently scrubbed." className="rounded-lg border border-red-700 px-3 py-2 text-red-300">Release hold</ConfirmSubmitButton></form></div></div>)}</div>
    </Card>
    <Card title="Anonymization & Deletion" iconColor={iconColors.profile}><p className="text-sm">The existing account deletion and private Storage cleanup remain the execution paths. Review queued media in <Link className="text-gold" href="/aluna-admin/moderation">Community Moderation</Link>. Bulk historical cleanup and new destructive schedules require separate exact authorization. Financial, project, proof and indirect-identifier cases remain individual-review gaps.</p></Card>
    <Card title="Audit Trail" iconColor={iconColors.profile}><ol className="space-y-2">{(auditResult.data ?? []).map(row => <li key={row.id} className="border-b border-line py-2 text-sm">{amsterdamTime(row.occurred_at)} · {adminName(row.administrator_id)} · {row.action.replaceAll('_',' ')} · {row.policy_code} · {row.record_id} · {row.result}<p>{row.justification}</p></li>)}</ol></Card>
  </div>;
}
