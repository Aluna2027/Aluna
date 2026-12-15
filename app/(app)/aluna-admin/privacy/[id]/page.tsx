import { amsterdamTime } from '@/lib/amsterdam-time';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { privacyRequestLabel, responseDeadline } from '@/lib/privacy';
import { administratorFullName } from '@/lib/administrator-name';
import { updatePrivacyRequest } from '../actions';

const input = 'mt-1 w-full rounded-xl border border-line bg-input p-3';
const button = 'rounded-xl border border-gold px-4 py-2 text-gold';
export default async function PrivacyDetail({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; error?: string }>;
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
  const [{ data: request, error }, events, responses, feedback] = await Promise.all([
    db.from('aluna_privacy_requests').select('*').eq('id', id).single(),
    allEvents(),
    allResponses(),
    searchParams,
  ]);
  if (error || !request) notFound();
  const { data: adminRows } = await db.from('aluna_super_admins').select('profile_id');
  const adminIds = (adminRows ?? []).map(row => row.profile_id);
  const { data: admins } = adminIds.length ? await db.from('profiles').select('id,first_name,last_name,display_name').in('id', adminIds) : { data: [] as {id:string;first_name:string|null;last_name:string|null;display_name:string|null}[] };
  const adminName = (id: string | null) => {
    if (!id) return 'System or unavailable administrator';
    const admin = admins?.find(a => a.id === id);
    return admin ? administratorFullName(admin) : 'Unavailable administrator';
  };
  return <div className="space-y-6">
    <Link href="/aluna-admin/privacy" className="text-gold">← Privacy Dashboard</Link>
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
      <Card title="Assignment"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="assign"/><select name="assigned_admin" defaultValue={request.assigned_admin || ''} className={input}><option value="">Unassigned</option>{(admins ?? []).map(admin => <option value={admin.id} key={admin.id}>{admin.id === user.id ? `Assign to me — ${administratorFullName(admin)}` : administratorFullName(admin)}</option>)}</select><button className={button}>Save assignment</button></form></Card>
      <Card title="Identity verification"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="verification"/><select name="verification_status" defaultValue={request.verification_status} className={input}>{['pending','authenticated','email_verified','manual_pending','manual_verified','failed'].map(value => <option value={value} key={value}>{value.replaceAll('_',' ')}</option>)}</select><label className="block">Verification rationale<input name="verification_reason" required maxLength={500} className={input}/></label><p className="text-xs">Request only proportionate information. Do not enter identity documents or secrets.</p><button className={button}>Record verification</button></form></Card>
      <Card title="Processing status"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="status"/><select name="status" defaultValue={request.status} className={input}>{['new','under_review','awaiting_verification','prepared','completed','denied'].map(value => <option value={value} key={value}>{value.replaceAll('_',' ')}</option>)}</select><button className={button}>Update status</button></form></Card>
      <Card title="Deadline extension"><p>Initial deadline: {amsterdamTime(responseDeadline(request.submitted_at))}. Current deadline: {amsterdamTime(request.deadline_at)}. Up to two additional calendar months, notified within the initial period.</p><p>Saved reason: {request.extension_reason || 'None'}</p><ol>{responses?.filter(response => response.kind === 'extension').map(response => <li key={response.id} className="border-b border-line py-2">{amsterdamTime(response.created_at)} · {response.extension_reason} · {response.extension_deadline ? amsterdamTime(response.extension_deadline) : 'No deadline'} · {response.delivery_status}{response.delivery_status === 'failed' && <form action={updatePrivacyRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="retry_extension"/><input type="hidden" name="extension_id" value={response.id}/><button className={button}>Retry delivery</button></form>}</li>)}</ol><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="extension"/><select name="extension_months" defaultValue="1" className={input}><option value="1">One additional month</option><option value="2">Two additional months</option></select><label className="block">Reason communicated to requester<textarea name="extension_reason" required minLength={10} maxLength={500} className={input}/></label><button className={button}>Save, notify and extend</button></form></Card>
      <Card title="Internal notes"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="notes"/><textarea name="internal_notes" defaultValue={request.internal_notes} maxLength={8000} rows={5} className={input}/><button className={button}>Save private notes</button></form></Card>
      <Card title="Response"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="response"/><textarea name="public_response" defaultValue="" required maxLength={8000} rows={5} className={input}/><p className="text-xs">Visible to the authenticated requester; email contains a notification only. Verify identity before sensitive disclosures.</p><button className={button}>Response and notify</button></form></Card>
      {(request.request_type === 'access' || request.request_type === 'portability') && <Card title="On-demand export"><p className="mb-3 text-sm">Prepare a one-time link for a verified, authenticated account. The download requires fresh password verification and expires after 15 minutes. No export file is stored.</p><p className="mb-3 text-sm">This file is a first pass. For access requests, separately review received messages, moderation material, inferred assessments and linked financial or project records. For portability, check Article 20 eligibility and lawful basis. Redact protected third-party and confidential details rather than excluding a whole mixed record. Record the decision and any secure supplementary disclosure in the response history; offer a verified alternative if the requester has no active account. Identity clarification does not pause the deadline automatically.</p><p className="text-sm">Last link: {request.download_expires_at || 'none'} · Downloaded: {request.download_consumed_at || 'no'}</p><form action={updatePrivacyRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="export"/><button className={button}>Issue secure download</button></form></Card>}
    </div>
    <Card title="Response history">{responses === null && <p role="alert">Response history is unavailable until the approved Staging migration is applied.</p>}<ol className="space-y-3">{responses?.filter(response => response.kind === 'response').map(response => <li key={response.id} className="border-b border-line py-3 text-sm">
      <p>{amsterdamTime(response.created_at)} · {adminName(response.administrator_id)} · {response.delivery_status}{response.delivered_at ? ` · Delivered ${amsterdamTime(response.delivered_at)}` : ''}</p>
      <p className="mt-2 whitespace-pre-wrap break-words">{response.body}</p><p>{response.message_id ? '✓ Private message delivered' : 'Private message pending or unavailable'} · {response.notification_id ? '✓ Notification created' : 'Notification pending or unavailable'}</p>
      {response.delivery_status === 'failed' && <form action={updatePrivacyRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="retry_response"/><input type="hidden" name="response_id" value={response.id}/><button className="mt-2 text-gold">Retry delivery</button></form>}
    </li>)}</ol>{!responses?.length && <p>No responses yet.</p>}</Card>
    <Card title="Audit trail"><ol className="space-y-2">{events.map(event => <li key={event.id} className="border-b border-line py-2 text-sm">{amsterdamTime(event.occurred_at)} · {event.event_type} · {adminName(event.actor_id)} {event.summary}</li>)}</ol></Card>
  </div>;
}
