import { AdminReturnLink } from '@/components/admin-dashboard';
import Link from 'next/link';
import { Card } from '@/components/ui';
import { ConfirmSubmitButton } from '@/components/confirm-submit-button';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { administratorFullName } from '@/lib/administrator-name';
import { amsterdamNextDayStart, amsterdamTime } from '@/lib/amsterdam-time';
import { iconColors } from '@/lib/icon-colors';
import { manageRetentionHold } from './actions';

const pageSize = 25;
const input = 'mt-1 w-full rounded-lg border border-line bg-input p-2';
const statuses = new Set(['expired_review','active_hold','unresolved_classification','within_period','individual_review','eligible_for_deletion']);
const actions = new Set(['reassess_hold','hold_active','classify','review_disposition','none','finish_media_cleanup','review_identity_evidence','clear_credentials']);
const reviewedPolicies = new Map([['B03','Unconfirmed signups'],['B04','Pending account media'],['B14','Privacy'],['B15','Moderation'],['B19','Identity verification evidence'],['B22','Expired credentials']]);

export default async function DataRetention({ searchParams }: {
  searchParams: Promise<{ policy?: string; state?: string; hold?: string; action?: string; before?: string; page?: string; status?: string; error?: string }>;
}) {
  const { db } = await requireAlunaSuperAdmin();
  const params = await searchParams;
  const page = Math.max(1, Math.min(100000, Number.parseInt(params.page ?? '1', 10) || 1));
  const policy = reviewedPolicies.has(params.policy ?? '') ? params.policy : undefined;
  const state = statuses.has(params.state ?? '') ? params.state : undefined;
  const holdFilter = ['active','none'].includes(params.hold ?? '') ? params.hold : undefined;
  const actionFilter = actions.has(params.action ?? '') ? params.action : undefined;
  const beforeEnd = params.before ? amsterdamNextDayStart(params.before) : null;
  const before = beforeEnd ? params.before : undefined;
  const now = new Date().toISOString();
  const extendedView = 'aluna_retention_review';
  const baseView = 'aluna_retention_case_review';

  const expiredCounts = (view: string) => db.from(view)
    .select('record_id',{head:true,count:'exact'}).lte('expires_at',now);
  const review = (view: string) => {
    let query = db.from(view)
      .select('policy_code,source_table,record_id,completion_at,expires_at,hold_id,next_review_at,retention_status,required_action',{count:'exact'});
    if (policy) query = query.eq('policy_code',policy);
    if (state) query = query.eq('retention_status',state);
    if (holdFilter === 'active') query = query.not('hold_id','is',null);
    if (holdFilter === 'none') query = query.is('hold_id',null);
    if (actionFilter) query = query.eq('required_action',actionFilter);
    if (beforeEnd) query = query.lt('expires_at',beforeEnd);
    return query.order('expires_at',{ascending:true,nullsFirst:false})
      .order('policy_code').order('source_table').order('record_id').range((page-1)*pageSize,page*pageSize-1);
  };

  const [policiesResult, counts, holdsCount, pendingResult, holdsResult, auditResult, reviewWithNewView] = await Promise.all([
    db.from('aluna_retention_policies').select('code,category,retention_rule,start_event,exception_rule,enforcement,implementation_status,policy_version',{count:'exact'}).order('code'),
    expiredCounts(extendedView),
    db.from('aluna_retention_holds').select('id',{head:true,count:'exact'}).is('released_at',null),
    db.from('aluna_account_deletion_media').select('object_path',{head:true,count:'exact'}),
    db.from('aluna_retention_holds').select('id,policy_code,source_table,record_id,justification,release_condition,responsible_admin,created_at,next_review_at,reviewed_at').is('released_at',null).order('next_review_at').limit(25),
    db.from('aluna_retention_audit').select('id,policy_code,record_id,administrator_id,action,justification,result,occurred_at').order('occurred_at',{ascending:false}).limit(25),
    review(extendedView),
  ]);
  const awaitsMigration = ['42P01','PGRST205'].includes(reviewWithNewView.error?.code ?? '');
  const [expiredResult, reviewResult] = awaitsMigration
    ? await Promise.all([expiredCounts(baseView), review(baseView)])
    : [counts, reviewWithNewView];
  const adminIds = [...new Set([...(holdsResult.data ?? []).map(row => row.responsible_admin),
    ...(auditResult.data ?? []).map(row => row.administrator_id)])];
  const { data: adminProfiles } = adminIds.length
    ? await db.from('profiles').select('id,first_name,last_name,display_name').in('id',adminIds)
    : { data: [] as { id:string;first_name:string|null;last_name:string|null;display_name:string|null }[] };
  const adminName = (id: string) => administratorFullName((adminProfiles ?? []).find(profile => profile.id===id) ??
    {first_name:null,last_name:null,display_name:null});
  const ready = !policiesResult.error && !holdsCount.error && !holdsResult.error;
  const filters = new URLSearchParams(Object.entries(params).filter(([key,value]) => !['page','status','error'].includes(key) && value).map(([key,value]) => [key,value!]));
  const pageHref = (next:number) => `/aluna-admin/data-retention?${new URLSearchParams([...filters.entries(),['page',String(next)]])}`;

  return <div className="space-y-6">
    <header><AdminReturnLink/><h1 className="mt-2 text-4xl">Data Retention &amp; Protection</h1><p className="mt-2 text-muted">Approved policy, case review, holds and minimal audit. Super Admin only.</p></header>
    {params.status && <p role="status" className="rounded-xl border border-gold p-3 text-gold">Hold action completed: {params.status}</p>}
    {params.error && <p role="alert" className="rounded-xl border border-red-700 p-3 text-red-300">Hold action failed ({params.error}); no result was confirmed.</p>}
    {!ready && <p role="alert" className="rounded-xl border border-line p-3">Retention policies or legal holds could not be loaded.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card title="Retention Policies" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{policiesResult.error ? '—' : policiesResult.count ?? '—'}</p></Card>
      <Card title="Expired Records" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{expiredResult.error ? '—' : expiredResult.count ?? '—'}</p><p className="text-xs">Review entries past their applicable limit, including held cases.</p></Card>
      <Card title="Active Legal Holds" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{holdsCount.error ? '—' : holdsCount.count ?? '—'}</p></Card>
      <Card title="Pending Media Cleanup" iconColor={iconColors.profile}><p className="metric-number text-3xl text-gold">{pendingResult.error ? '—' : pendingResult.count ?? '—'}</p><p className="text-xs">Account media objects still in the existing deletion queue.</p></Card>
    </div>
    <Card title="Retention Policies" iconColor={iconColors.profile}><p className="mb-3 text-sm">Versioned B01–B24 metadata. A maximum is a ceiling, not automatic permission to retain.</p><div className="max-h-[36rem] space-y-3 overflow-y-auto">{(policiesResult.data ?? []).map(row => <details key={row.code} className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-gold">{row.code} · {row.category} · {row.implementation_status}</summary><dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2"><div><dt>Rule</dt><dd>{row.retention_rule}</dd></div><div><dt>Starts</dt><dd>{row.start_event}</dd></div><div><dt>Exception</dt><dd>{row.exception_rule}</dd></div><div><dt>Enforcement</dt><dd>{row.enforcement}</dd></div></dl></details>)}</div></Card>
    <Card title="Retention Review" iconColor={iconColors.profile}><p className="mb-3 text-sm">Review entries come from their original records. An expired dossier requires a documented individual decision. A missing completion date requires classification. Automatic deletion is inactive.</p>
      <form className="mb-4 grid gap-3 sm:grid-cols-3"><label>Category<select name="policy" defaultValue={policy ?? ''} className={input}><option value="">All available categories</option>{[...reviewedPolicies].filter(([code]) => !awaitsMigration || code === 'B14' || code === 'B15').map(([code,label]) => <option key={code} value={code}>{code} · {label}</option>)}</select></label><label>Retention status<select name="state" defaultValue={state ?? ''} className={input}><option value="">All</option>{[...statuses].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label><label>Legal hold<select name="hold" defaultValue={holdFilter ?? ''} className={input}><option value="">Either</option><option value="active">Active</option><option value="none">None</option></select></label><label>Required action<select name="action" defaultValue={actionFilter ?? ''} className={input}><option value="">All</option>{[...actions].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label><label>Expiry on or before<input type="date" name="before" defaultValue={before} className={input}/></label><button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Apply filters</button><Link href="/aluna-admin/data-retention" className="rounded-xl border border-line px-4 py-2 text-center">Reset</Link></form>
      {awaitsMigration && <p role="status">Extended review categories are available after the approved migration is installed.</p>}
      {reviewResult.error ? <p role="alert">Could not load retention candidates.</p>
        : !reviewResult.data?.length && <p>No retention records match these filters.</p>}
      <div className="space-y-2">{(reviewResult.data ?? []).map(row => <div key={row.policy_code+row.source_table+row.record_id} className="rounded-lg border border-line p-3 text-sm"><p>{row.policy_code} · {row.retention_status.replaceAll('_',' ')} · {row.record_id}</p><p>Retention start: {row.completion_at ? amsterdamTime(row.completion_at) : 'unclassified'} · Limit: {row.expires_at ? amsterdamTime(row.expires_at) : 'no fixed date'}</p><p>Required action: {row.required_action.replaceAll('_',' ')}</p>{['B14','B15','B19'].includes(row.policy_code) && <Link className="text-gold" href={row.policy_code!=='B15'?`/aluna-admin/privacy/${row.record_id}`:`/aluna-admin/moderation/${row.record_id}`}>Open existing dossier →</Link>}</div>)}</div>
      {!reviewResult.error && <><p className="mt-3 text-sm">{reviewResult.count ?? 0} matching entries · page {page}</p><nav aria-label="Retention pages" className="flex gap-4 text-gold">{page>1&&<Link href={pageHref(page-1)}>Previous</Link>}{reviewResult.count!=null&&page*pageSize<reviewResult.count&&<Link href={pageHref(page+1)}>Next</Link>}</nav></>}
    </Card>
    <Card title="Legal Holds" iconColor={iconColors.profile}><p className="mb-3 text-sm">Case-specific B14/B15 holds protect the referenced dossier from deletion. They do not freeze an entire account. Review each hold by its next review date.</p>
      {ready && <form action={manageRetentionHold} className="mb-5 grid gap-3 sm:grid-cols-2"><input type="hidden" name="action" value="create"/><label>Policy<select name="policy" required className={input}><option value="B14">B14 · Privacy Request</option><option value="B15">B15 · Moderation report</option></select></label><label>Existing record ID<input name="record" required maxLength={36} className={input}/></label><label className="sm:col-span-2">Specific lawful justification<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><label>Release condition<input name="release_condition" required minLength={10} maxLength={500} className={input}/></label><label>Next review date<input type="date" name="next_review_at" required className={input}/></label><button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy sm:col-span-2">Create case-specific hold</button></form>}
      <div className="space-y-3">{(holdsResult.data ?? []).map(row => <div key={row.id} className="rounded-xl border border-line p-3 text-sm"><p>{row.policy_code} · {row.record_id}</p><p>Responsible: {adminName(row.responsible_admin)} · Created {amsterdamTime(row.created_at)} · Review by {amsterdamTime(row.next_review_at)}</p><p>Reason: {row.justification} · Release when: {row.release_condition}</p><div className="mt-2 grid gap-3 md:grid-cols-2"><form action={manageRetentionHold} className="space-y-2"><input type="hidden" name="action" value="review"/><input type="hidden" name="policy" value={row.policy_code}/><input type="hidden" name="record" value={row.record_id}/><input type="hidden" name="hold" value={row.id}/><label>Review rationale<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><label>Next review<input type="date" name="next_review_at" required className={input}/></label><button className="rounded-lg border border-gold px-3 py-2 text-gold">Reassess hold</button></form><form action={manageRetentionHold} className="space-y-2"><input type="hidden" name="action" value="release"/><input type="hidden" name="policy" value={row.policy_code}/><input type="hidden" name="record" value={row.record_id}/><input type="hidden" name="hold" value={row.id}/><label>Release decision<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><ConfirmSubmitButton message="Release this hold? Any case details preserved solely by this hold will be permanently scrubbed." className="rounded-lg border border-red-700 px-3 py-2 text-red-300">Release hold</ConfirmSubmitButton></form></div></div>)}</div>
    </Card>
    <Card title="Anonymization & Deletion" iconColor={iconColors.profile}><p className="text-sm">The existing account deletion and private Storage cleanup remain the execution paths. Review queued media in <Link className="text-gold" href="/aluna-admin/moderation">Community Moderation</Link>. Bulk historical cleanup and new destructive schedules require separate exact authorization. Financial, project, proof and indirect-identifier cases remain individual-review gaps.</p></Card>
    <Card title="Audit Trail" iconColor={iconColors.profile}><ol className="space-y-2">{(auditResult.data ?? []).map(row => <li key={row.id} className="border-b border-line py-2 text-sm">{amsterdamTime(row.occurred_at)} · {adminName(row.administrator_id)} · {row.action.replaceAll('_',' ')} · {row.policy_code} · {row.record_id} · {row.result}<p>{row.justification}</p></li>)}</ol></Card>
  </div>;
}
