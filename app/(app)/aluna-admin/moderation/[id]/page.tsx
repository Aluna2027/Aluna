import { DossierLegalHold } from '@/components/dossier-legal-hold';
import Link from 'next/link';
import { dashboardReturnHref } from '@/lib/admin-dashboard';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { moderationActions, reportCategories, reportStatuses, uuidPattern } from '@/lib/community-safety';
import { reviewCommunityReport, updateModerationDossier } from '../actions';
const input = 'mt-1 w-full rounded-xl border border-line bg-input p-3';
const button = 'rounded-xl border border-gold px-4 py-2 text-gold';
export default async function ModerationCase({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; error?: string; context?: string; hold_status?: string; hold_error?: string }>;
}) {
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  const { user, db } = await requireAlunaSuperAdmin();
  const [reportResult, eventResult, dossierEventResult, responseResult, adminResult, policyResult, extensionResult] = await Promise.all([
    db.from('aluna_community_reports').select('*').eq('id', id).maybeSingle(),
    db.from('aluna_community_moderation_events').select('*').eq('report_id', id).order('id'),
    db.from('aluna_moderation_dossier_events').select('*').eq('report_id', id).order('id'),
    db.from('aluna_moderation_responses').select('*').eq('report_id', id).order('created_at'),
    db.from('aluna_super_admins').select('profile_id'),
    db.from('aluna_moderation_policy').select('treatment_days').eq('singleton', true).maybeSingle(),
    db.from('aluna_moderation_extensions').select('*').eq('report_id',id).order('created_at'),
  ]);
  const holdFeedback = await searchParams;
  const { status, error, context: rawContext } = holdFeedback;
  const context = typeof rawContext === 'string' ? rawContext : undefined;
  const returnHref = dashboardReturnHref('/aluna-admin/moderation', context);
  const updateDossier = updateModerationDossier.bind(null, context);
  if (reportResult.error || eventResult.error) throw new Error('Could not load the moderation case.');
  if (dossierEventResult.error || responseResult.error || policyResult.error || extensionResult.error) return <div className="space-y-6"><Link href={returnHref} prefetch={false} className="text-gold">← Community Moderation</Link><Card title="Moderation dossier unavailable"><p role="alert">The approved Staging dossier migration is still pending. Existing reports remain preserved.</p></Card></div>;
  const report = reportResult.data;
  if (!report) notFound();
  const adminIds = (adminResult.data ?? []).map(row => row.profile_id);
  const relatedIds = [report.reporter_id,report.target_profile_id,...adminIds].filter(Boolean) as string[];
  const { data: profiles } = relatedIds.length ? await db.from('profiles').select('id,display_name,first_name,last_name').in('id',relatedIds) : {data:[] as {id:string;display_name:string|null;first_name:string|null;last_name:string|null}[]};
  const name = (id: string | null) => {const p = profiles?.find(x => x.id === id);return p ? ([p.first_name,p.last_name].filter(Boolean).join(' ') || p.display_name || 'Name unavailable') : 'Deleted or unavailable administrator';};
  const actions = Object.entries(moderationActions).filter(([action]) => action === 'hide' || action === 'restore'
    ? report.target_kind !== 'user' && report.status !== 'dismissed'
    : !['resolved','dismissed'].includes(report.status) && action !== report.status);
  const history = [
    ...(eventResult.data ?? []).map(event => ({id:`decision-${event.id}`,at:event.occurred_at,actor:event.reviewer_id,label:moderationActions[event.action as keyof typeof moderationActions] || event.action,detail:event.reason})),
    ...(dossierEventResult.data ?? []).map(event => ({id:`dossier-${event.id}`,at:event.occurred_at,actor:event.administrator_id,label:event.event_type.replaceAll('_',' '),detail:event.summary})),
  ].sort((a,b) => a.at.localeCompare(b.at));
  return <div className="space-y-6">
    <header><Link href={returnHref} prefetch={false} className="text-gold">← Community Moderation</Link><h1 className="mt-2 text-4xl">Report dossier</h1></header>
    {status && <p role="status" className="text-gold">Saved.</p>}
    {error && <p role="alert" className="text-amber-300">Action was not completed ({error}).</p>}
    <Card title="Request dossier"><dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div><dt>Reference</dt><dd className="break-all">{report.id}</dd></div><div><dt>Category</dt><dd>{reportCategories[report.category as keyof typeof reportCategories]}</dd></div>
      <div><dt>Reporter</dt><dd>{report.reporter_id ? `${name(report.reporter_id)} · ${report.reporter_id}` : 'Account deleted'}</dd></div>
      <div><dt>Target</dt><dd>{report.target_kind} · {report.target_id}</dd></div>
      <div><dt>Reported account</dt><dd>{report.target_profile_id ? name(report.target_profile_id) : 'Unavailable'}</dd></div>
      <div><dt>Submitted</dt><dd>{amsterdamTime(report.created_at)}</dd></div>
      <div><dt>Deadline</dt><dd>{report.deadline_at ? amsterdamTime(report.deadline_at) : 'Policy pending approval'}</dd></div>
      <div><dt>Assigned</dt><dd>{report.assigned_admin ? name(report.assigned_admin) : 'Unassigned'}</dd></div>
      <div><dt>Status and outcome</dt><dd>{reportStatuses[report.status as keyof typeof reportStatuses]}</dd></div>
      <div><dt>Latest response</dt><dd>{report.latest_response || 'None'}</dd></div>
      <div className="sm:col-span-2"><dt>Submitted explanation</dt><dd className="whitespace-pre-wrap">{report.explanation || 'No explanation supplied'}</dd></div>
      <div className="sm:col-span-2"><dt>Evidence</dt><dd className="whitespace-pre-wrap">{report.evidence_text || 'No captured content'}</dd></div>
      {report.target_profile_id && <Link href={`/aluna-admin/users?q=${encodeURIComponent(report.target_profile_id)}`} className="text-gold">Open account moderation</Link>}
    </dl>
    {actions.length > 0 && <form action={reviewCommunityReport.bind(null, id, context)} className="mt-4 space-y-3"><select name="decision" required defaultValue="" className={input}><option value="" disabled>Choose moderation decision</option>{actions.map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select><textarea name="reason" required minLength={8} maxLength={500} className={input} placeholder="Decision reason"/><button className={button}>Save decision</button></form>}
    </Card>
    <DossierLegalHold policy="B15" record={id} context={context} status={holdFeedback.hold_status} error={holdFeedback.hold_error}/>
    <Card title="Assignment"><form action={updateDossier}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="assign"/><select name="assigned_admin" defaultValue={report.assigned_admin || ''} className={input}><option value="">Unassigned</option>{adminIds.map(adminId => <option key={adminId} value={adminId}>{adminId === user.id ? `Assign to me — ${name(adminId)}` : name(adminId)}</option>)}</select><button className={button}>Save assignment</button></form></Card>
    <Card title="Processing status"><form action={updateDossier}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="status"/><select name="processing_status" defaultValue={report.status} className={input}><option value="pending">New</option><option value="under_review">Under review</option><option value="resolved">Completed · resolved</option></select><textarea name="reason" required minLength={8} maxLength={500} className={input} placeholder="Reason for status change"/><button className={button}>Update status</button></form></Card>
    <Card title="Deadline extension"><p>Current deadline: {report.deadline_at ? amsterdamTime(report.deadline_at) : 'Not set'}. Treatment policy: {policyResult.data?.treatment_days ? `${policyResult.data.treatment_days} days` : 'Awaiting owner approval'}.</p><p>Previous reason: {report.extension_reason || 'None'}</p><p>Notification: {report.extension_notified_at ? amsterdamTime(report.extension_notified_at) : 'Not sent'}</p>{policyResult.data?.treatment_days && report.reporter_id && ['pending','under_review'].includes(report.status) && <form action={updateDossier} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="extension"/><label>Additional days<input type="number" name="extra_days" min="1" max={policyResult.data.treatment_days} required className={input}/></label><label>Reason communicated to reporter<textarea name="reason" required minLength={10} maxLength={500} className={input}/></label><button className={button}>Save, notify and extend</button></form>}<ol>{extensionResult.data?.map(extension => <li key={extension.id} className="border-b border-line py-2">{amsterdamTime(extension.created_at)} · {extension.reason} · Proposed {amsterdamTime(extension.proposed_deadline)} · {extension.notified_at ? `Notified ${amsterdamTime(extension.notified_at)}` : 'Delivery pending'}{!extension.notified_at && <form action={updateDossier}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="retry_extension"/><input type="hidden" name="response_id" value={extension.response_id}/><button className={button}>Retry delivery</button></form>}</li>)}</ol></Card>
    <Card title="Internal notes"><form action={updateDossier}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="notes"/><textarea name="internal_notes" defaultValue={report.internal_notes} maxLength={8000} rows={5} className={input}/><button className={button}>Save private notes</button></form></Card>
    <Card title="Response"><form action={updateDossier}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="response"/><textarea name="body" required maxLength={8000} rows={5} className={input}/><button className={button}>Response and notify</button></form><h2 className="mt-5 text-lg">Response History</h2><ol className="space-y-3">{responseResult.data?.filter(response => response.kind === 'response').map(response => <li key={response.id} className="border-b border-line py-3"><p>{amsterdamTime(response.created_at)} · {name(response.administrator_id)} · {response.delivery_status}</p><p className="whitespace-pre-wrap">{response.body}</p><p>{response.message_id ? '✓ Private message delivered' : 'Message pending'} · {response.notification_id ? '✓ Notification created' : 'Notification pending'}</p>{response.delivery_status === 'failed' && <form action={updateDossier}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="retry_response"/><input type="hidden" name="response_id" value={response.id}/><button className={button}>Retry delivery</button></form>}</li>)}</ol></Card>
    <Card title="Audit trail"><ol className="space-y-2">{history.map(event => <li key={event.id} className="border-b border-line py-2 text-sm">{amsterdamTime(event.at)} · {event.label} · {name(event.actor)} · {event.detail}</li>)}</ol></Card>
  </div>;
}
