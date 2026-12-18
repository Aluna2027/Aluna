import { ReviewedOriginalDisclosure } from '@/components/reviewed-original-disclosure';
import { bindHistoricalPrivacyIdentity } from '../review-actions';
import { PersonalDataReview } from '@/components/personal-data-review';
import { DossierLegalHold } from '@/components/dossier-legal-hold';
import { dashboardReturnHref } from '@/lib/admin-dashboard';
import { amsterdamTime } from '@/lib/amsterdam-time';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { privacyRequestLabel, responseDeadline } from '@/lib/privacy';
import { administratorFullName } from '@/lib/administrator-name';
import { manageSupplementaryDisclosure, recordDisclosureDecision, recordPrivacyException, transferDeletionStewardship, updatePrivacyRequest } from '../actions';

const input = 'mt-1 w-full rounded-xl border border-line bg-input p-3';
const button = 'rounded-xl border border-gold px-4 py-2 text-gold';
export default async function PrivacyDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; error?: string; context?: string; hold_status?: string; hold_error?: string; association?: string }>;
}) {
  const { id } = await params;
  if (!privacyIdPattern.test(id)) notFound();
  const { user, db } = await requireAlunaSuperAdmin();
  async function allEvents() {
    const events: { id: number; actor_id: string | null; event_type: string; occurred_at: string; summary: string }[] = [];
    for (let offset = 0;; offset += 1000) {
      const { data, error } = await db.from('aluna_privacy_request_events')
        .select('id,actor_id,event_type,occurred_at,summary').eq('request_id', id)
        .order('occurred_at').order('id').range(offset, offset + 999);
      if (error || !data) throw new Error('Could not load the complete request history.');
      events.push(...data);
      if (data.length < 1000) return events;
    }
  }
  async function allResponses() {
    const responses: { id: string; body: string; created_at: string; delivery_status: string; delivered_at: string | null; kind: string; extension_reason: string | null; extension_deadline: string | null; message_id: string | null; notification_id: string | null; administrator_id: string | null }[] = [];
    for (let offset = 0;; offset += 1000) {
      const { data, error } = await db.from('aluna_privacy_responses')
        .select('id,body,created_at,delivery_status,delivered_at,kind,extension_reason,extension_deadline,message_id,notification_id,administrator_id').eq('request_id', id)
        .order('created_at').order('id').range(offset, offset + 999);
      if (error?.code === 'PGRST205' || error?.code === '42P01') return null;
      if (error || !data) throw new Error('Could not load the complete response history.');
      responses.push(...data);
      if (data.length < 1000) return responses;
    }
  }
  async function disclosureHistory() {
    const fields = 'id,administrator_id,data_scope,redaction_decision,legal_basis_assessment,outcome,delivery_channel,response_id,recorded_at';
    const query = () => db.from('aluna_privacy_disclosure_decisions');
    const extended = await query().select(`${fields},decision_kind,fee_cents`).eq('request_id',id).order('recorded_at',{ascending:false}).limit(100);
    if (extended.error?.code !== '42703') return extended;
    const original = await query().select(fields).eq('request_id',id).order('recorded_at',{ascending:false}).limit(100);
    return { ...original, data: original.data?.map(row => ({ ...row, decision_kind: 'disclosure', fee_cents: null })) };
  }
  const [{ data: request, error }, events, responses, feedback, disclosureResult] = await Promise.all([
    db.from('aluna_privacy_requests').select('*').eq('id', id).single(),
    allEvents(),
    allResponses(),
    searchParams,
    disclosureHistory(),
  ]);
  if (error || !request) notFound();
  const { data: adminRows } = await db.from('aluna_super_admins').select('profile_id');
  const adminIds = [...new Set([...(adminRows ?? []).map(row => row.profile_id),
    ...(disclosureResult.data ?? []).map(row => row.administrator_id).filter((value):value is string => !!value)])];
  const { data: admins } = adminIds.length ? await db.from('profiles').select('id,first_name,last_name,display_name').in('id', adminIds) : { data: [] as {id:string;first_name:string|null;last_name:string|null;display_name:string|null}[] };
  const adminName = (id: string | null) => {
    if (!id) return 'System or unavailable administrator';
    const admin = admins?.find(a => a.id === id);
    return admin ? administratorFullName(admin) : 'Unavailable administrator';
  };
  const context = typeof feedback.context === 'string' ? feedback.context : undefined;
  const updateRequest = updatePrivacyRequest.bind(null, context);
  const saveDisclosure = recordDisclosureDecision.bind(null, context);
  const manageSupplement = manageSupplementaryDisclosure.bind(null, context);
  const transferStewardship = transferDeletionStewardship.bind(null, context);
  const saveException = recordPrivacyException.bind(null, context);
  const extendedDisclosureReady = Object.hasOwn(request, 'supplementary_response_id');
  const supplements = responses?.filter(response => response.kind === 'supplement') ?? [];
  const reissuableSupplement = supplements.find(response => response.id === request.supplementary_response_id);
  const canOfferSupplement = extendedDisclosureReady && !request.user_id && request.requester_email
    && request.verification_status === 'manual_verified' && request.status !== 'denied';
  const decisionLabels: Record<string, string> = {
    article12_refusal: 'Article 12(5) refusal',
    article12_fee: 'Article 12(5) fee decision',
    article15_copy_fee: 'Article 15(3) further-copy fee decision',
  };
  return <div className="space-y-6">
    <Link href={dashboardReturnHref('/aluna-admin/privacy', context)} prefetch={false} className="text-gold">← Privacy Dashboard</Link>
    <header><p className="deck-label">ALUNA · RESTRICTED</p><h1 className="mt-2 text-4xl">{privacyRequestLabel(request.request_type)}</h1><p className="break-all text-sm text-muted">{id}</p></header>
    {feedback.status && <p role="status" className="text-gold">Saved.</p>}
    {feedback.error && <p role="alert" className="text-red-300">Action was not completed ({feedback.error}).</p>}
    {!['authenticated','email_verified','manual_verified'].includes(request.verification_status) && <p role="alert" className="text-amber-300">Sensitive responses are blocked until identity is verified. {request.verification_status === 'failed' ? 'The previous verification failed; review the evidence and record a justified new verification before responding.' : 'Complete identity verification before responding.'}</p>}
    <Card title="Request dossier"><dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div><dt>Reference</dt><dd className="break-all">{request.id}</dd></div><div><dt>Type</dt><dd>{privacyRequestLabel(request.request_type)}</dd></div>
      <div><dt>User ID</dt><dd className="break-all">{request.user_id || 'No account linked'}</dd></div>
      <div><dt>Requester</dt><dd>{request.requester_name || 'Name not supplied'} · {request.requester_email || 'Email removed'}</dd></div>
      <div><dt>Submitted</dt><dd>{amsterdamTime(request.submitted_at)}</dd></div><div><dt>Deadline</dt><dd>{amsterdamTime(request.deadline_at)}</dd></div>
      <div><dt>Assigned administrator</dt><dd>{request.assigned_admin ? adminName(request.assigned_admin) : 'Unassigned'}</dd></div>
      <div><dt>Verification method and status</dt><dd>{request.verification_status === 'authenticated' ? 'Signed-in account' : request.verification_status === 'email_verified' ? 'Email proof' : request.verification_status.startsWith('manual') ? 'Manual review' : 'Not verified'} · {request.verification_status}</dd></div>
      <div><dt>Processing status</dt><dd>{request.status}</dd></div><div><dt>Related request</dt><dd>{request.parent_request_id || 'None'}</dd></div>
      <div><dt>Export scope</dt><dd>{(request.export_scope || []).join(', ') || 'Not applicable'}</dd></div>
      <div><dt>Deadline extension</dt><dd>{request.extension_months || 0} months · {request.extension_reason || 'No extension'} · {request.extension_notified_at || 'Not notified'}</dd></div>
      <div className="sm:col-span-2"><dt>Submitted information</dt><dd className="whitespace-pre-wrap break-words">{request.details || 'No further information supplied.'}</dd></div>
      <div className="sm:col-span-2"><dt>Latest response</dt><dd className="whitespace-pre-wrap break-words">{request.public_response || 'No response yet.'}</dd></div>
    </dl></Card>
    <div className="grid gap-5 md:grid-cols-2">
      <Card title="Assignment"><form action={updateRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="assign"/><select name="assigned_admin" defaultValue={request.assigned_admin || ''} className={input}><option value="">Unassigned</option>{(admins ?? []).map(admin => <option value={admin.id} key={admin.id}>{admin.id === user.id ? `Assign to me — ${administratorFullName(admin)}` : administratorFullName(admin)}</option>)}</select><button className={button}>Save assignment</button></form></Card>
      <Card title="Identity verification"><form action={updateRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="verification"/><select name="verification_status" defaultValue={request.verification_status} className={input}>{['pending','authenticated','email_verified','manual_pending','manual_verified','failed'].map(value => <option value={value} key={value}>{value.replaceAll('_',' ')}</option>)}</select><label className="block">Verification rationale<input name="verification_reason" required maxLength={500} className={input}/></label><p className="text-xs">Request only proportionate information. Do not enter identity documents or secrets.</p><button className={button}>Record verification</button></form></Card>
      {['access','portability'].includes(request.request_type) && !request.user_id && request.verification_status === 'manual_verified' &&
        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-gold">Associate a verified historical dossier</summary>
          {feedback.association === 'recorded' && <p role="status">Historical association recorded.</p>}
          {feedback.association === 'unavailable' && <p role="alert">Association could not be verified and recorded.</p>}
          <p className="mb-2 text-sm">Use an earlier authenticated request only when individual evidence establishes that both dossiers concern the same person.</p>
          <form action={bindHistoricalPrivacyIdentity.bind(null,id,context)} className="space-y-2">
            <label className="block">Earlier authenticated dossier reference<input name="prior_dossier" required maxLength={36} className={input}/></label>
            <label className="block">Document the evidence for the association<textarea name="association_reason" required minLength={20} maxLength={500} className={input}/></label>
            <button className={button}>Record verified association</button>
          </form>
        </details>}
      {['access','portability'].includes(request.request_type) && <PersonalDataReview key={id} id={id} releaseEnabled={process.env.ALUNA_RETENTION_RECORD_DISCLOSURE_ENABLED === 'true'}/>}
      <Card title="Processing status"><form action={updateRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="status"/><select name="status" defaultValue={request.status} className={input}>{['new','under_review','awaiting_verification','prepared','completed','denied'].map(value => <option value={value} key={value}>{value.replaceAll('_',' ')}</option>)}</select><button className={button}>Update status</button></form></Card>
      <Card title="Deadline extension"><p>Initial deadline: {amsterdamTime(responseDeadline(request.submitted_at))}. Current deadline: {amsterdamTime(request.deadline_at)}. Up to two additional calendar months, notified within the initial period.</p><p>Saved reason: {request.extension_reason || 'None'}</p><ol>{responses?.filter(response => response.kind === 'extension').map(response => <li key={response.id} className="border-b border-line py-2">{amsterdamTime(response.created_at)} · {response.extension_reason} · {response.extension_deadline ? amsterdamTime(response.extension_deadline) : 'No deadline'} · {response.delivery_status}{response.delivery_status === 'failed' && <form action={updateRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="retry_extension"/><input type="hidden" name="extension_id" value={response.id}/><button className={button}>Retry delivery</button></form>}</li>)}</ol><form action={updateRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="extension"/><select name="extension_months" defaultValue="1" className={input}><option value="1">One additional month</option><option value="2">Two additional months</option></select><label className="block">Reason communicated to requester<textarea name="extension_reason" required minLength={10} maxLength={500} className={input}/></label><button className={button}>Save, notify and extend</button></form></Card>
      <Card title="Internal notes"><form action={updateRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="notes"/><textarea name="internal_notes" defaultValue={request.internal_notes} maxLength={8000} rows={5} className={input}/><button className={button}>Save private notes</button></form></Card>
      <Card title="Response"><form action={updateRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="response"/><textarea name="public_response" defaultValue="" required maxLength={8000} rows={5} className={input}/><p className="text-xs">Visible to the authenticated requester; email contains a notification only. Verify identity before sensitive disclosures.</p><button className={button}>Response and notify</button></form></Card>
      {request.user_id && (request.request_type === 'access' || request.request_type === 'portability') && <Card title="On-demand export"><p className="mb-3 text-sm">Prepare a one-time link for a verified, authenticated account. The download requires fresh password verification and expires after 15 minutes. No export file is stored.</p><p className="mb-3 text-sm">This file is a first pass. For access requests, separately review received messages, moderation material, inferred assessments and linked financial or project records. For portability, check Article 20 eligibility and lawful basis. Redact protected third-party and confidential details rather than excluding a whole mixed record. Record the decision and any secure supplementary disclosure in the response history; offer a verified alternative if the requester has no active account. Identity clarification does not pause the deadline automatically.</p><p className="text-sm">Last link: {request.download_expires_at || 'none'} · Downloaded: {request.download_consumed_at || 'no'}</p><form action={updateRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="export"/><button className={button}>Issue secure download</button></form></Card>}
    </div>
    <DossierLegalHold policy="B14" record={id} context={context} status={feedback.hold_status} error={feedback.hold_error}/>
    {['access','portability'].includes(request.request_type) &&
      <ReviewedOriginalDisclosure id={id} enabled={process.env.ALUNA_RETENTION_BINARY_DISCLOSURE_ENABLED === 'true'}/>}
    {(request.request_type === 'access' || request.request_type === 'portability') && <Card title="Supplementary disclosure review"><p className="mb-3 text-sm">Document the data scope, Article 15 or Article 20 assessment, and specific redactions. Use categories and record references; do not copy source personal data into this audit. Record an offered delivery only after the referenced existing channel is actually available. A withheld decision still needs a reasoned response to the requester.</p>
      {disclosureResult.error ? <p role="alert">Disclosure history awaits its separately approved Staging migration.</p> : <form action={saveDisclosure} className="grid gap-3 md:grid-cols-2"><input type="hidden" name="id" value={id}/><label>Data Scope<textarea name="data_scope" required minLength={10} maxLength={1000} className={input}/></label><label>Data Redaction<textarea name="redaction_decision" required minLength={10} maxLength={1000} className={input}/></label><label className="md:col-span-2">Article 15 or Article 20 basis and eligibility<textarea name="legal_basis_assessment" required minLength={10} maxLength={1000} className={input}/></label><label>Decision<select name="outcome" className={input}><option value="reviewed">Reviewed; delivery pending</option><option value="offered">Offered through verified channel</option><option value="withheld">Withheld with individual reason</option></select></label><label>Secure Delivery<select name="delivery_channel" className={input}><option value="none">None yet</option><option value="private_message">Delivered official private response</option><option value="verified_status">Verified status page, text only</option>{request.user_id && <option value="one_time_export">Consumed one-time export</option>}</select></label><label className="md:col-span-2">Delivered response ID, if private message<select name="response_id" className={input}><option value="">None</option>{responses?.filter(response => response.kind==='response' && response.delivery_status==='delivered').map(response => <option key={response.id} value={response.id}>{response.id} · {amsterdamTime(response.created_at)}</option>)}</select></label><button className={`${button} md:col-span-2`}>Record disclosure decision</button></form>}
      {canOfferSupplement && <section className="mt-5 space-y-3">
        <h3 className="font-semibold">Secure supplementary download</h3>
        <p className="text-sm">Save a redacted {request.request_type === 'portability' ? 'JSON document containing only portable fields' : 'text response containing personal data covered by the access request'}. The verified requester receives a one-time code by email and downloads through the verified status page. The code expires in 15 minutes.</p>
        <form action={manageSupplement} className="grid gap-3 md:grid-cols-2">
          <input type="hidden" name="id" value={id}/>
          <label className="md:col-span-2">Reviewed attachment<textarea name="supplement" rows={5} maxLength={8000} className={input}/></label>
          {reissuableSupplement && <label className="md:col-span-2">Or reissue the current reviewed attachment<select name="existing_response" className={input}>
            <option value="">Create new</option>
            <option value={reissuableSupplement.id}>{amsterdamTime(reissuableSupplement.created_at)}</option>
          </select></label>}
          <label>Data Scope<textarea name="data_scope" minLength={10} maxLength={1000} required className={input}/></label>
          <label>Data Redaction<textarea name="redaction_decision" minLength={10} maxLength={1000} required className={input}/></label>
          <label className="md:col-span-2">Legal Basis Assessment<textarea name="legal_basis_assessment" minLength={10} maxLength={1000} required className={input}/></label>
          <button className={button}>Authorize and send code</button>
        </form>
        {request.supplementary_response_id && request.download_expires_at && !request.download_consumed_at && <form action={manageSupplement}>
          <input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="revoke"/>
          <button className={button}>Revoke download code</button>
        </form>}
      </section>}
      {supplements.length > 0 && <section className="mt-5 space-y-2">
        <h3 className="font-semibold">Supplementary attachments</h3>
        {supplements.map(response => <details className="rounded-lg border border-line p-3" key={response.id}>
          <summary>{amsterdamTime(response.created_at)} · {adminName(response.administrator_id)} · {response.delivered_at
            ? `Released to a verified browser on ${amsterdamTime(response.delivered_at)}`
            : 'No release recorded'}</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words text-sm">{response.body}</pre>
        </details>)}
      </section>}
      <h3 className="mt-5 font-semibold">Disclosure History</h3><ol className="space-y-2">{(disclosureResult.data ?? []).map(row => <li key={row.id} className="border-b border-line py-2 text-sm"><p>{amsterdamTime(row.recorded_at)} · {adminName(row.administrator_id)} · {decisionLabels[row.decision_kind] ?? row.outcome} · {row.delivery_channel}{row.fee_cents != null && ` · €${(row.fee_cents / 100).toFixed(2)}`}</p><p>Scope: {row.data_scope}</p><p>Redaction: {row.redaction_decision}</p><p>Basis: {row.legal_basis_assessment}</p></li>)}</ol>
    </Card>}
    {extendedDisclosureReady && request.request_type === 'deletion' && request.user_id && <Card title="Project stewardship">
      <p className="mb-3 text-sm">Match the account holder’s handover authorization to an authenticated acceptance in Privacy Support. Review the project and any contractual commitments before transfer. Campaigns with checkout or donation records require financial review.</p>
      <form action={transferStewardship} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="id" value={id}/>
        <label>Project type<select name="project_kind" className={input}><option value="mesh">Wi-Fi Mesh Community</option><option value="mission">SDG Mission</option><option value="campaign">Fundraising Campaign</option></select></label>
        <label>Project ID<input name="project" className={input} maxLength={36} required/></label>
        <label>Incoming steward actor ID<input name="successor" className={input} maxLength={36} required/></label>
        <label>Incoming steward’s support case ID<input name="consent" className={input} maxLength={36} required/></label>
        <button className={button}>Transfer operational stewardship</button>
      </form>
    </Card>}
    {extendedDisclosureReady && <Card title="Individual refusal or fee assessment">
      <p className="mb-3 text-sm">Ordinary rights requests and the first access copy are free. Document the individual evidence for Article 12(5) or the reasonable administrative cost of a further Article 15 copy. Use the existing response workflow to send the reasons and the applicable complaint and judicial remedy information.</p>
      <form action={saveException} className="grid gap-3 md:grid-cols-2">
        <input type="hidden" name="id" value={id}/>
        <label>Decision<select name="decision_kind" className={input}>
          <option value="article12_refusal">Article 12(5) refusal</option>
          <option value="article12_fee">Article 12(5) reasonable fee</option>
          {request.request_type === 'access' && <option value="article15_copy_fee">Article 15(3) further-copy fee</option>}
        </select></label>
        <label>Fee amount in euro cents, if applicable<input type="number" name="fee_cents" min="1" step="1" className={input}/></label>
        <label>Affected request scope<textarea name="data_scope" minLength={10} maxLength={1000} required className={input}/></label>
        <label>Individual evidence and administrative-cost calculation<textarea name="legal_basis_assessment" minLength={20} maxLength={1000} required className={input}/></label>
        <button className={button}>Record decision</button>
      </form>
      {!['access','portability'].includes(request.request_type) && <ol>{(disclosureResult.data ?? []).filter(row => row.decision_kind !== 'disclosure').map(row =>
        <li key={row.id} className="border-b border-line py-2 text-sm">{amsterdamTime(row.recorded_at)} · {adminName(row.administrator_id)} · {decisionLabels[row.decision_kind]} · {row.data_scope} · {row.legal_basis_assessment}{row.fee_cents != null && ` · €${(row.fee_cents / 100).toFixed(2)}`}</li>)}</ol>}
    </Card>}
    <Card title="Response history">{responses === null && <p role="alert">Response history is unavailable until the approved Staging migration is applied.</p>}<ol className="space-y-3">{responses?.filter(response => response.kind === 'response').map(response => <li key={response.id} className="border-b border-line py-3 text-sm">
      <p>{amsterdamTime(response.created_at)} · {adminName(response.administrator_id)} · {response.delivery_status}{response.delivered_at ? ` · Delivered ${amsterdamTime(response.delivered_at)}` : ''}</p>
      <p className="mt-2 whitespace-pre-wrap break-words">{response.body}</p><p>{response.message_id ? '✓ Private message delivered' : 'Private message pending or unavailable'} · {response.notification_id ? '✓ Notification created' : 'Notification pending or unavailable'}</p>
      {response.delivery_status === 'failed' && <form action={updateRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="retry_response"/><input type="hidden" name="response_id" value={response.id}/><button className="mt-2 text-gold">Retry delivery</button></form>}
    </li>)}</ol>{!responses?.length && <p>No responses yet.</p>}</Card>
    <Card title="Audit trail"><ol className="space-y-2">{events.map(event => <li key={event.id} className="border-b border-line py-2 text-sm">{amsterdamTime(event.occurred_at)} · {event.event_type} · {adminName(event.actor_id)} {event.summary}</li>)}</ol></Card>
  </div>;
}
