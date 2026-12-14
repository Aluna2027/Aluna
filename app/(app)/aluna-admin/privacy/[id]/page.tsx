import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card } from '@/components/ui';
import { requireAlunaSuperAdmin } from '@/lib/aluna-admin';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { privacyRequestLabel } from '@/lib/privacy';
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
  const [{ data: request, error }, { data: events }, feedback] = await Promise.all([
    db.from('aluna_privacy_requests').select('*').eq('id', id).single(),
    db.from('aluna_privacy_request_events').select('id,actor_id,event_type,occurred_at,summary').eq('request_id', id).order('occurred_at', { ascending: false }).limit(100),
    searchParams,
  ]);
  if (error || !request) notFound();
  return <div className="space-y-6">
    <Link href="/aluna-admin/privacy" className="text-gold">← Privacy Dashboard</Link>
    <header><p className="deck-label">ALUNA · RESTRICTED</p><h1 className="mt-2 text-4xl">{privacyRequestLabel(request.request_type)}</h1><p className="break-all text-sm text-muted">{id}</p></header>
    {feedback.status && <p role="status" className="text-gold">Saved.</p>}
    {feedback.error && <p role="alert" className="text-red-300">Action was not completed ({feedback.error}).</p>}
    <Card title="Request"><p>{request.requester_email} · {request.requester_name || 'Name not supplied'}</p><p>Submitted {request.submitted_at} · Due {request.deadline_at}</p><p>Status: {request.status} · Verification: {request.verification_status}</p><p>Assigned: {request.assigned_admin || 'Unassigned'}</p><p>Scope: {(request.export_scope || []).join(', ') || 'Not applicable'}</p><p className="mt-3 whitespace-pre-wrap break-words">{request.details || 'No details supplied.'}</p></Card>
    <div className="grid gap-5 md:grid-cols-2">
      <Card title="Assignment"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="assign"/><select name="assigned_admin" defaultValue={request.assigned_admin || ''} className={input}><option value="">Unassigned</option><option value={user.id}>Assign to me</option></select><button className={button}>Save assignment</button></form></Card>
      <Card title="Identity verification"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="verification"/><select name="verification_status" defaultValue={request.verification_status} className={input}>{['pending','authenticated','email_verified','manual_pending','manual_verified','failed'].map(value => <option value={value} key={value}>{value.replaceAll('_',' ')}</option>)}</select><label className="block">Verification rationale<input name="verification_reason" required maxLength={500} className={input}/></label><p className="text-xs">Request only proportionate information. Do not enter identity documents or secrets.</p><button className={button}>Record verification</button></form></Card>
      <Card title="Processing status"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="status"/><select name="status" defaultValue={request.status} className={input}>{['new','under_review','awaiting_verification','prepared','completed','denied'].map(value => <option value={value} key={value}>{value.replaceAll('_',' ')}</option>)}</select><button className={button}>Update status</button></form></Card>
      <Card title="Deadline extension"><p>Initial period: one calendar month. Up to two additional months, notified within the initial period.</p><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="extension"/><select name="extension_months" defaultValue="1" className={input}><option value="1">One additional month</option><option value="2">Two additional months</option></select><label className="block">Reason communicated to requester<textarea name="extension_reason" required minLength={10} maxLength={500} className={input}/></label><button className={button}>Notify and extend</button></form></Card>
      <Card title="Internal notes"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="notes"/><textarea name="internal_notes" defaultValue={request.internal_notes} maxLength={8000} rows={5} className={input}/><button className={button}>Save private notes</button></form></Card>
      <Card title="Response"><form action={updatePrivacyRequest} className="space-y-3"><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="response"/><textarea name="public_response" defaultValue={request.public_response} required maxLength={8000} rows={5} className={input}/><p className="text-xs">Visible to the authenticated requester; email contains a notification only. Verify identity before sensitive disclosures.</p><button className={button}>Save response and notify</button></form></Card>
      {(request.request_type === 'access' || request.request_type === 'portability') && <Card title="On-demand export"><p className="mb-3 text-sm">Prepare a one-time link for a verified, authenticated account. The download requires fresh password verification and expires after 15 minutes. No export file is stored.</p><p className="text-sm">Last link: {request.download_expires_at || 'none'} · Downloaded: {request.download_consumed_at || 'no'}</p><form action={updatePrivacyRequest}><input type="hidden" name="id" value={id}/><input type="hidden" name="mode" value="export"/><button className={button}>Issue secure download</button></form></Card>}
    </div>
    <Card title="Audit trail"><ol className="space-y-2">{events?.map(event => <li key={event.id} className="border-b border-line py-2 text-sm">{event.occurred_at} · {event.event_type} · {event.actor_id || 'system'} {event.summary}</li>)}</ol></Card>
  </div>;
}
