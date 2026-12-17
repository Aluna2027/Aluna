import { AdminReturnLink } from '@/components/admin-dashboard';
import Link from 'next/link';
import { Card } from '@/components/ui';
import { ConfirmSubmitButton } from '@/components/confirm-submit-button';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { administratorFullName } from '@/lib/administrator-name';
import { amsterdamNextDayStart, amsterdamTime } from '@/lib/amsterdam-time';
import { iconColors } from '@/lib/icon-colors';
import { manageRetentionHold } from './actions';
import { RetentionDisposition } from '@/components/retention-disposition';
import { RetentionMediaCleanup, type MediaQueueRow } from '@/components/retention-media-cleanup';
import { privacyIdPattern } from '@/lib/privacy-requests-server';

const pageSize = 25;
const input = 'mt-1 w-full rounded-lg border border-line bg-input p-2';
const statuses = new Set(['expired_review','active_hold','unresolved_classification','within_period','individual_review','eligible_for_deletion']);
const actions = new Set(['reassess_hold','hold_active','classify','review_disposition','none','finish_media_cleanup','review_identity_evidence','clear_credentials']);
const reviewedPolicies = new Map([['B03','Unconfirmed signups'],['B04','Pending account media'],['B14','Privacy'],['B15','Moderation'],['B19','Identity verification evidence'],['B22','Expired credentials']]);

export default async function DataRetention({ searchParams }: {
  searchParams: Promise<{ policy?: string; state?: string; hold?: string; action?: string; before?: string; page?: string;
    status?: string; error?: string; review_only?: string; hold_id?: string; media_page?: string; media_filter?: string; media_account?: string; cleanup?: string;
    operation_page?: string; operation_policy?: string; audit_page?: string; disposition_policy?: string; disposition_record?: string; disposition_result?: string }>;
}) {
  const { db, user } = await requireAlunaSuperAdmin();
  const params = await searchParams;
  const readPage = (value?: string) => Math.max(1, Math.min(100000, Number.parseInt(value ?? '1', 10) || 1));
  const page = readPage(params.page);
  const mediaPage = readPage(params.media_page);
  const operationPage = readPage(params.operation_page);
  const auditPage = readPage(params.audit_page);
  const range = (n: number) => [(n-1)*pageSize,n*pageSize-1] as const;
  const holdId = privacyIdPattern.test(params.hold_id ?? '') ? params.hold_id : undefined;
  const mediaAccount = privacyIdPattern.test(params.media_account ?? '') ? params.media_account : undefined;
  const mediaFilter = ['failed','review'].includes(params.media_filter ?? '') ? params.media_filter : undefined;
  const operationPolicy = ['B04','B22'].includes(params.operation_policy ?? '') ? params.operation_policy : undefined;
  const dispositionRecord = privacyIdPattern.test(params.disposition_record ?? '') ? params.disposition_record : undefined;
  const dispositionPolicy = params.disposition_policy === 'B14' || params.disposition_policy === 'B15' ? params.disposition_policy : undefined;
  const policy = reviewedPolicies.has(params.policy ?? '') ? params.policy : undefined;
  const state = statuses.has(params.state ?? '') ? params.state : undefined;
  const holdFilter = ['active','none'].includes(params.hold ?? '') ? params.hold : undefined;
  const actionFilter = actions.has(params.action ?? '') ? params.action : undefined;
  const beforeEnd = params.before ? amsterdamNextDayStart(params.before) : null;
  const before = beforeEnd ? params.before : undefined;
  const now = new Date().toISOString();
  const upcoming = new Date(Date.parse(now) + 7 * 86400000).toISOString();
  const reviewDayEnd = amsterdamNextDayStart(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' }).format(new Date(now))) ?? now;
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
    if (params.review_only === '1') query = query.in('required_action',['classify','review_disposition','review_identity_evidence','reassess_hold']);
    if (beforeEnd) query = query.lt('expires_at',beforeEnd);
    return query.order('expires_at',{ascending:true,nullsFirst:false})
      .order('policy_code').order('source_table').order('record_id').range((page-1)*pageSize,page*pageSize-1);
  };

  let holds = db.from('aluna_retention_holds').select('id,policy_code,source_table,record_id,justification,release_condition,responsible_admin,created_at,next_review_at,reviewed_at')
    .is('released_at',null);
  if (holdId) holds = holds.eq('id',holdId);
  let media = db.from('aluna_media_cleanup_queue').select('account_id,pending_objects,queued_at,last_attempt_at,retry_count,retry_at,processing,failed_objects,protected_objects,review_objects,failure_category', {count:'exact'});
  if (mediaAccount) media = media.eq('account_id',mediaAccount);
  if (mediaFilter) media = media.gt(mediaFilter === 'failed' ? 'failed_objects' : 'review_objects',0);
  let operations = db.from('aluna_retention_processing_daily').select('run_day,policy_code,succeeded,failed,last_run_at',{count:'exact'});
  if (operationPolicy) operations = operations.eq('policy_code',operationPolicy);

  const [policiesResult, counts, holdsCount, pendingResult, holdsResult, auditResult, reviewWithNewView,
    failedCount, mediaResult, operationResult, upcomingCount, reviewCount] = await Promise.all([
    db.from('aluna_retention_policies').select('code,category,retention_rule,start_event,exception_rule,enforcement,implementation_status,policy_version',{count:'exact'}).order('code'),
    expiredCounts(extendedView),
    db.from('aluna_retention_holds').select('id',{head:true,count:'exact'}).is('released_at',null),
    db.from('aluna_account_deletion_media').select('account_id',{head:true,count:'exact'}),
    holds.order('next_review_at').order('id').limit(25),
    db.from('aluna_retention_audit').select('id,policy_code,record_id,administrator_id,action,justification,result,occurred_at',{count:'exact'})
      .order('occurred_at',{ascending:false}).order('id',{ascending:false}).range(...range(auditPage)),
    review(extendedView),
    db.from('aluna_media_cleanup_queue').select('account_id',{head:true,count:'exact'}).gt('failed_objects',0),
    media.order('queued_at').order('account_id').range(...range(mediaPage)),
    operations.order('run_day',{ascending:false}).order('policy_code').range(...range(operationPage)),
    db.from('aluna_retention_holds').select('id',{head:true,count:'exact'}).is('released_at',null).gte('next_review_at',now).lte('next_review_at',upcoming),
    db.from(extendedView).select('record_id',{head:true,count:'exact'})
      .in('required_action',['classify','review_disposition','review_identity_evidence','reassess_hold']),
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
  const path = '/aluna-admin/data-retention';
  const filters = new URLSearchParams(Object.entries(params).filter(([key,value]) =>
    ['policy','state','hold','action','before','page','review_only','hold_id','media_page','media_filter','media_account','audit_page','operation_page','operation_policy'].includes(key) && value)
    .map(([key,value]) => [key,value!]));
  function href(section: string, changes: Record<string, string> = {}) {
    const next = new URLSearchParams(filters);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key,value);
      else next.delete(key);
    }
    return `${path}${next.size ? '?' + next : ''}#${section}`;
  }
  const pageHref = (next: number) => href('review',{page:String(next)});
  const metric = (result: {count: number | null; error: unknown}) => result.error ? '—' : result.count ?? '—';


  return <div className="space-y-6">
    <header><AdminReturnLink/><h1 className="mt-2 text-4xl">Data Retention &amp; Protection</h1><p className="mt-2 text-muted">Approved policy, case review, holds and minimal audit. Super Admin only.</p></header>
    {params.status && <p role="status" className="rounded-xl border border-gold p-3 text-gold">Hold action completed: {params.status}</p>}
    {params.error && <p role="alert" className="rounded-xl border border-red-700 p-3 text-red-300">Hold action failed ({params.error}); no result was confirmed.</p>}
    {!ready && <p role="alert" className="rounded-xl border border-line p-3">Retention policies or legal holds could not be loaded.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[
        ['Retention Policies', metric(policiesResult), href('policies')],
        ['Requires Review', metric(reviewCount), path + '?review_only=1#review'],
        ['Active Legal Holds', metric(holdsCount), path + '#legal-holds'],
        ['Failed Operations', metric(failedCount), path + '?media_filter=failed#media-cleanup'],
      ].map(([label,count,target]) => <Link key={label} prefetch={false} href={String(target)} className="rounded-xl border border-line p-4 hover:border-gold">
        <h2>{label}</h2><p className="metric-number text-3xl text-gold">{count}</p>
      </Link>)}
    </div>
    <p className="text-sm text-muted">Expired records · {metric(expiredResult)} · Pending media objects · {metric(pendingResult)} · Upcoming hold reviews (7 days) · {metric(upcomingCount)}</p>
    <section id="policies">
    <Card title="Retention Policies" iconColor={iconColors.profile}><p className="mb-3 text-sm">Versioned B01–B24 metadata. A maximum is a ceiling, not automatic permission to retain.</p><div className="max-h-[36rem] space-y-3 overflow-y-auto">{(policiesResult.data ?? []).map(row => <details key={row.code} className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-gold">{row.code} · {row.category} · {row.implementation_status}</summary><dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2"><div><dt>Rule</dt><dd>{row.retention_rule}</dd></div><div><dt>Starts</dt><dd>{row.start_event}</dd></div><div><dt>Exception</dt><dd>{row.exception_rule}</dd></div><div><dt>Enforcement</dt><dd>{row.enforcement}</dd></div></dl></details>)}</div></Card>
    </section>
    <section id="automatic-processing">
      <Card title="Automatic Processing" iconColor={iconColors.profile}>
        <p>Scheduled execution · {process.env.ALUNA_RETENTION_EXECUTION_ENABLED === 'true' ? 'Execution enabled; verify schedule and processing history' : 'Inactive'}</p>
        <p className="mb-3 text-sm">B04 uses bounded media retry. B22 removes expired credentials within policy limits. B03 signups, B14/B15 dossiers and B19 verification evidence require eligibility review.</p>
        <nav aria-label="Processing policy filters" className="flex flex-wrap gap-3 text-gold">
          {['','B04','B22'].map(code => <Link prefetch={false} key={code} aria-current={(operationPolicy ?? '') === code ? 'page' : undefined}
            href={href('automatic-processing',{operation_policy:code,operation_page:''})}>{code || 'All policies'}</Link>)}
        </nav>
        {operationResult.error ? <p role="alert">Processing history is unavailable.</p> : !operationResult.data?.length ? <p>No processing batches recorded on this page.</p> :
          <ul className="space-y-2">{operationResult.data.map(row => <li key={row.run_day+row.policy_code} className="border-b border-line py-2 text-sm">
            {row.policy_code} · {amsterdamTime(row.last_run_at)} · {row.succeeded} completed · {row.failed} failed
          </li>)}</ul>}
        {!operationResult.error && <nav aria-label="Processing pages" className="flex gap-4 text-gold">
          {operationPage>1 && <Link prefetch={false} href={href('automatic-processing',{operation_page:String(operationPage-1)})}>Previous</Link>}
          {operationPage*pageSize<(operationResult.count ?? 0) && <Link prefetch={false} href={href('automatic-processing',{operation_page:String(operationPage+1)})}>Next</Link>}
        </nav>}
      </Card>
    </section>
    {params.disposition_result && <p role="status">{params.disposition_result === 'deleted' ? 'Dossier deleted and audited.' : 'Disposition could not be completed.'}</p>}
    <section id="review">
    <Card title="Requires Administrator Review" iconColor={iconColors.profile}><p className="mb-3 text-sm">Review entries come from their original records. An expired dossier requires a documented individual decision. A missing completion date requires classification. Automatic deletion is inactive.</p>
      <form className="mb-4 grid gap-3 sm:grid-cols-3"><label>Category<select name="policy" defaultValue={policy ?? ''} className={input}><option value="">All available categories</option>{[...reviewedPolicies].filter(([code]) => !awaitsMigration || code === 'B14' || code === 'B15').map(([code,label]) => <option key={code} value={code}>{code} · {label}</option>)}</select></label><label>Retention status<select name="state" defaultValue={state ?? ''} className={input}><option value="">All</option>{[...statuses].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label><label>Legal hold<select name="hold" defaultValue={holdFilter ?? ''} className={input}><option value="">Either</option><option value="active">Active</option><option value="none">None</option></select></label><label>Required action<select name="action" defaultValue={actionFilter ?? ''} className={input}><option value="">All</option>{[...actions].map(value => <option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select></label><label>Expiry on or before<input type="date" name="before" defaultValue={before} className={input}/></label><button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Apply filters</button><Link href="/aluna-admin/data-retention" className="rounded-xl border border-line px-4 py-2 text-center">Reset</Link></form>
      {awaitsMigration && <p role="status">Extended review categories are available after the approved migration is installed.</p>}
      {reviewResult.error ? <p role="alert">Could not load retention candidates.</p>
        : !reviewResult.data?.length && <p>No retention records match these filters.</p>}
      <div className="space-y-2">{(reviewResult.data ?? []).map(row => {
        const rule = policiesResult.data?.find(item => item.code === row.policy_code);
        return <div key={row.policy_code+row.source_table+row.record_id} className="rounded-lg border border-line p-3 text-sm">
          <p className="break-all">{row.policy_code} · {row.retention_status.replaceAll('_',' ')} · {row.record_id}</p>
          <p>Retention start · {row.completion_at ? amsterdamTime(row.completion_at) : 'Unclassified'} · Limit · {row.expires_at ? amsterdamTime(row.expires_at) : rule?.retention_rule ?? 'Unclassified'}</p>
          <p>Required action · {row.required_action.replaceAll('_',' ')} · Hold · {row.hold_id ? 'Active' : 'None recorded'}</p>
          {rule && <p>Exceptions · {rule.exception_rule}</p>}
          <div className="mt-1 flex flex-wrap gap-3 text-gold">
            {['B14','B15','B19'].includes(row.policy_code) && <Link prefetch={false} href={row.policy_code !== 'B15' ? `/aluna-admin/privacy/${row.record_id}` : `/aluna-admin/moderation/${row.record_id}`}>Open dossier →</Link>}
            {['B14','B15'].includes(row.policy_code) && <Link prefetch={false} href={href('disposition',{disposition_policy:row.policy_code,disposition_record:row.record_id})}>Preview disposition →</Link>}
            {row.policy_code === 'B04' && <Link prefetch={false} href={href('media-cleanup',{media_account:row.record_id,media_page:''})}>Open media queue →</Link>}
          </div>
        </div>;
      })}</div>
      {!reviewResult.error && <><p className="mt-3 text-sm">{reviewResult.count ?? 0} matching entries · page {page}</p><nav aria-label="Retention pages" className="flex gap-4 text-gold">{page>1&&<Link href={pageHref(page-1)}>Previous</Link>}{reviewResult.count!=null&&page*pageSize<reviewResult.count&&<Link href={pageHref(page+1)}>Next</Link>}</nav></>}
    </Card>
    {dispositionRecord && dispositionPolicy && <RetentionDisposition admin={user.id} policy={dispositionPolicy} record={dispositionRecord} back={href('review')}/>}
    </section>
    <section id="legal-holds">
    <Card title="Legal Holds" iconColor={iconColors.profile}><p className="mb-3 text-sm">Case-specific B14/B15 holds protect the referenced dossier from deletion. They do not freeze an entire account. Review each hold by its next review date.</p>
      {holdId && <Link prefetch={false} className="text-gold" href={href('legal-holds',{hold_id:''})}>Show all active holds</Link>}
      {!holdsResult.error && !holdsResult.data?.length && <p>No active holds in this view.</p>}
      {ready && <form action={manageRetentionHold} className="mb-5 grid gap-3 sm:grid-cols-2"><input type="hidden" name="action" value="create"/><label>Policy<select name="policy" required className={input}><option value="B14">B14 · Privacy Request</option><option value="B15">B15 · Moderation report</option></select></label><label>Existing record ID<input name="record" required maxLength={36} className={input}/></label><label className="sm:col-span-2">Specific lawful justification<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><label>Release condition<input name="release_condition" required minLength={10} maxLength={500} className={input}/></label><label>Next review date<input type="date" name="next_review_at" required className={input}/></label><button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy sm:col-span-2">Create case-specific hold</button></form>}
      <div className="space-y-3">{(holdsResult.data ?? []).map(row => <div key={row.id} className="rounded-xl border border-line p-3 text-sm"><p className="break-all">{row.policy_code} · {row.record_id} · {row.next_review_at < now ? 'Overdue · Consider release' : row.next_review_at < reviewDayEnd ? 'Due today' : row.next_review_at <= upcoming ? 'Upcoming review' : 'Scheduled review'}</p><p>Responsible: {adminName(row.responsible_admin)} · Created {amsterdamTime(row.created_at)} · Review by {amsterdamTime(row.next_review_at)}</p><Link className="text-gold" href={`/aluna-admin/${row.policy_code === 'B14' ? 'privacy' : 'moderation'}/${row.record_id}`}>Open dossier →</Link><p>Reason: {row.justification} · Release when: {row.release_condition}</p><div className="mt-2 grid gap-3 md:grid-cols-2"><form action={manageRetentionHold} className="space-y-2"><input type="hidden" name="action" value="review"/><input type="hidden" name="policy" value={row.policy_code}/><input type="hidden" name="record" value={row.record_id}/><input type="hidden" name="hold" value={row.id}/><label>Review rationale<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><label>Next review<input type="date" name="next_review_at" required className={input}/></label><button className="rounded-lg border border-gold px-3 py-2 text-gold">Reassess hold</button></form><form action={manageRetentionHold} className="space-y-2"><input type="hidden" name="action" value="release"/><input type="hidden" name="policy" value={row.policy_code}/><input type="hidden" name="record" value={row.record_id}/><input type="hidden" name="hold" value={row.id}/><label>Release decision<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label><ConfirmSubmitButton message="Release this hold? Any case details preserved solely by this hold will be permanently scrubbed." className="rounded-lg border border-red-700 px-3 py-2 text-red-300">Release hold</ConfirmSubmitButton></form></div></div>)}</div>
    </Card>
    </section>
    <RetentionMediaCleanup rows={mediaResult.error ? null : mediaResult.data as MediaQueueRow[]}
      total={mediaResult.count} page={mediaPage} pageSize={pageSize} status={params.cleanup} filter={mediaFilter}
      href={next => href('media-cleanup',{media_page:String(next)})}
      filterHref={filter => href('media-cleanup',{media_page:'',media_account:'',media_filter:filter})}/>
    <section id="audit">
    <Card title="Audit Trail" iconColor={iconColors.profile}><ol className="space-y-2">{(auditResult.data ?? []).map(row => <li key={row.id} className="border-b border-line py-2 text-sm">{amsterdamTime(row.occurred_at)} · {adminName(row.administrator_id)} · {row.action.replaceAll('_',' ')} · {row.policy_code} · {row.record_id} · {row.result}<p>{row.justification}</p></li>)}</ol>
      {auditResult.error ? <p role="alert">Audit history is unavailable.</p> : <nav aria-label="Audit pages" className="flex gap-4 text-gold">
        {auditPage>1 && <Link prefetch={false} href={href('audit',{audit_page:String(auditPage-1)})}>Previous</Link>}
        {auditPage*pageSize<(auditResult.count ?? 0) && <Link prefetch={false} href={href('audit',{audit_page:String(auditPage+1)})}>Next</Link>}
      </nav>}
    </Card>
    </section>
  </div>;
}
