import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui';
import { Shell } from '@/components/shell';
import { isOnboardingComplete, readOnboardingProfile } from '@/lib/onboarding';
import { changeAccountEmail, changeAccountPassword, deleteAccount, setUserBlock } from '@/app/(app)/settings/actions';
import { submitMemberPrivacyRequest, submitProjectContinuityRequest } from '@/app/privacy/actions';
import { acknowledgeAndConsentCurrentPrivacy } from './privacy-actions';
import { privacyRights, privacySupport, privacyExportScopes, privacyRequestLabel } from '@/lib/privacy';
import { publicLegalVersion } from '@/lib/legal';

const input = 'mt-2 w-full rounded-xl border border-line bg-input p-3';
const button = 'rounded-xl bg-gold px-4 py-2 font-semibold text-navy';
type BlockedUser = { profile_id: string; display_name: string; blocked_at: string };
type PrivacyRequest = { id: string; request_type: string; status: string; verification_status: string; submitted_at: string; deadline_at: string; public_response: string; download_expires_at: string | null; download_consumed_at: string | null; export_scope: string[] };

function RequestForm({ type, label, parentRequests = [], scope = false }: { type: string; label: string; parentRequests?: {id:string;request_type:string}[]; scope?: boolean }) {
  return <details className="rounded-xl border border-line p-3"><summary className="cursor-pointer font-semibold text-gold">{label}</summary>
    <form action={submitMemberPrivacyRequest} className="mt-3 space-y-3">
      <input type="hidden" name="type" value={type}/>{type === 'follow_up' && <label className="block text-sm">Related request<select name="parent_id" required defaultValue="" className={input}><option value="" disabled>Select a request</option>{parentRequests.map(request => <option key={request.id} value={request.id}>{privacyRequestLabel(request.request_type)} · {request.id.slice(0,8)}</option>)}</select></label>}
      {scope && <fieldset><legend className="mb-2 text-sm">Export scope</legend><div className="grid gap-2 sm:grid-cols-2">{privacyExportScopes.map(([value, name]) => <label key={value} className="text-sm"><input type="checkbox" name="scope" value={value} className="mr-2"/>{name}</label>)}</div></fieldset>}
      <label className="block text-sm">Details (optional)<textarea name="details" maxLength={4000} rows={3} className={input}/></label>
      <button className={button}>Submit request</button>
    </form>
  </details>;
}

export default async function Settings({ searchParams }: {
  searchParams: Promise<{ error?: string; status?: string; intent?: string; privacy_error?: string; privacy_status?: string; request?: string }>;
}) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  const feedback = await searchParams;
  const [blockedResult, profileResult, requestsResult, acceptanceResult, acknowledgementResult, consentResult, documentsResult] = await Promise.all([
    client.rpc('aluna_list_blocked_users'), readOnboardingProfile(client, user.id),
    client.from('aluna_my_privacy_requests').select('id,request_type,status,verification_status,submitted_at,deadline_at,public_response,download_expires_at,download_consumed_at,export_scope').order('submitted_at', { ascending: false }).limit(100),
    client.from('aluna_legal_acceptances').select('slug,version,accepted_at').eq('user_id', user.id).order('accepted_at', { ascending: false }),
    client.from('aluna_legal_acknowledgements').select('slug,version,acknowledged_at').eq('user_id', user.id).order('acknowledged_at', { ascending: false }),
    client.from('aluna_privacy_consents').select('slug,version,consented_at').eq('user_id', user.id).order('consented_at', { ascending: false }),
    client.from('aluna_legal_documents').select('slug,version,is_current,published_at').order('published_at', { ascending: false }),
  ]);
  const profile = profileResult.data;
  const onboarded = isOnboardingComplete(profile);
  const requests = (requestsResult.data ?? []) as PrivacyRequest[];
  const privacyAvailable = !requestsResult.error && !acknowledgementResult.error && !consentResult.error;
  const currentPrivacy = documentsResult.data?.find(row => row.slug === 'privacy-policy' && row.is_current);
  const currentTerms = documentsResult.data?.find(row => row.slug === 'terms-of-service' && row.is_current);
  const consentedCurrent = consentResult.data?.some(row => row.version === currentPrivacy?.version);
  const blocked = (blockedResult.data ?? []) as BlockedUser[];
  const errors: Record<string,string> = {
    'delete-confirmation': 'Enter your current password and type DELETE to confirm.',
    'delete-reauthentication': 'Could not verify your identity. Confirm your password and any required verification.',
    'delete-protected': 'This account has a protected responsibility. Submit a tracked request below so Aluna can review continuity and account closure.',
    'delete-failed': 'Could not complete account deletion. Contact Aluna for help.',
    email: 'Could not update your email.', password: 'Could not update your password.',
  };
  const settings = <div className="space-y-6">
    <header><p className="deck-label">ALUNA · ACCOUNT</p><h1 className="mt-2 text-4xl uppercase">Account Settings</h1><p className="mt-2 text-muted">Manage your account, security, privacy and legal preferences.</p></header>
    {feedback.error && <p role="alert" className="text-amber-300">{errors[feedback.error] || 'Could not complete the account action.'}</p>}
    {feedback.status && <p role="status" className="text-gold">Action completed: {feedback.status}</p>}
    {feedback.privacy_error && <p role="alert" className="text-amber-300">The privacy action could not be completed ({feedback.privacy_error}). Please try again or email privacy@aluna.org.</p>}
    {feedback.privacy_status && <p role="status" className="text-gold">Privacy request submitted. Reference: {feedback.request || 'See request history below'}.</p>}
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div id="account"><Card title="1 · Account"><p className="mb-4">Account status: <strong>Active</strong></p>
        <div id="email" className="space-y-3"><h2 className="text-xl">Change email</h2><p className="text-sm">Current: {user.email}</p><form action={changeAccountEmail} className="space-y-3"><label className="block text-sm">New email<input type="email" name="email" required autoComplete="email" className={input}/></label><button className={button}>Change email</button></form></div>
        <div id="password" className="mt-6 space-y-3"><h2 className="text-xl">Change password</h2><form action={changeAccountPassword} className="space-y-3"><label className="block text-sm">New password<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" className={input}/></label><button className={button}>Change password</button></form></div>
        <div id="blocked" className="mt-6"><h2 className="text-xl">Blocked users</h2>{blockedResult.error ? <p role="alert">Could not load blocked users.</p> : blocked.length ? <ul>{blocked.map(({ profile_id, display_name }) => <li key={profile_id} className="flex items-center justify-between gap-3 border-b border-line py-2"><span>{display_name}</span><form action={setUserBlock.bind(null, profile_id, false)}><button className="text-gold">Unblock</button></form></li>)}</ul> : <p className="text-sm text-muted">No blocked users.</p>}<Link className="text-sm text-gold" href="/settings#privacy-support">Privacy and safety support</Link></div>
      </Card></div>
      <div id="profile"><Card title="2 · Profile"><p>Edit your public profile, photo, location and bio using the existing profile editor.</p><Link className="mt-3 inline-block text-gold" href={onboarded ? '/profile/edit' : '/onboarding'}>{onboarded ? 'Edit profile →' : 'Continue profile setup →'}</Link></Card></div>
      <div id="legal-documents"><Card title="3 · Legal documents"><div className="space-y-2">{[['privacy-policy','Privacy Policy'],['terms-of-service','Terms of Service'],['community-guidelines','Community Guidelines']].map(([slug,label]) => <div key={slug}><Link href={`/legal/${slug}`} className="text-gold">{label}</Link>{documentsResult.data?.filter(row => row.slug === slug && row.is_current).map(row => <span key={row.version} className="ml-2 text-xs text-muted"><Link href={`/legal/${slug}`} className="underline">{publicLegalVersion(row.version)}</Link> · current</span>)}</div>)}</div>
        <div className="mt-4"><h2 className="text-xl">Your record</h2>{acceptanceResult.data?.filter(row => row.slug !== 'terms-of-service' || publicLegalVersion(currentTerms?.version ?? '') === 'Temporary test version' || publicLegalVersion(row.version) !== 'Temporary test version').map(row => <p key={`${row.slug}-${row.version}`} className="text-sm">Accepted {row.slug === 'terms-of-service' ? 'Terms of Service' : row.slug} {publicLegalVersion(row.version)} · {new Date(row.accepted_at).toLocaleString('en-GB')}</p>)}{acknowledgementResult.data?.filter(row => publicLegalVersion(row.version) !== 'Temporary test version' && !consentResult.data?.some(consent => consent.version === row.version)).map(row => <p key={row.version} className="text-sm">Acknowledged Privacy Policy {publicLegalVersion(row.version)} · {new Date(row.acknowledged_at).toLocaleString('en-GB')}</p>)}{consentResult.data?.filter(row => publicLegalVersion(row.version) !== 'Temporary test version').map(row => <p key={`consent-${row.version}`} className="text-sm">Acknowledged Privacy Policy {publicLegalVersion(row.version)} and consented to data processing · {new Date(row.consented_at).toLocaleString('en-GB')}</p>)}{acknowledgementResult.error && <p className="text-sm text-amber-300">Privacy acknowledgement history requires the pending Staging migration.</p>}</div>
        {privacyAvailable && currentPrivacy && !consentedCurrent && <form action={acknowledgeAndConsentCurrentPrivacy} className="mt-4"><label className="flex items-start gap-3 text-sm"><input type="checkbox" name="privacy-policy-consent" value={currentPrivacy.version} required className="mt-1 accent-gold"/><span>I acknowledge the <Link href="/legal/privacy-policy" target="_blank" className="text-gold">Privacy Policy ({publicLegalVersion(currentPrivacy.version)})</Link> and consent to the processing of my personal data as described in the Privacy Policy.</span></label><button className="mt-2 rounded-xl border border-gold px-4 py-2 text-gold">Acknowledge and consent</button></form>}
      </Card></div>
      <div id="privacy-rights"><Card title="4 · Privacy rights"><p className="mb-3 text-sm">Seven rights. Select an action to submit a tracked request. Correct public profile details directly in <Link href="/profile/edit" className="text-gold">Profile</Link>. Selective erasure is separate from permanent account deletion.</p>{privacyAvailable ? <div className="space-y-2">{privacyRights.map(([type,label]) => <RequestForm key={type} type={type} label={label} scope={type === 'access'}/>)}</div> : <p role="alert">Online requests await the Staging database update. Email privacy@aluna.org.</p>}<p className="mt-3 text-xs">To withdraw consent where processing is based on consent, choose Manage your consent above and submit a request.</p></Card></div>
      <div id="privacy-support"><Card title="5 · Privacy support">{privacyAvailable && <div className="space-y-2">{privacySupport.map(([type,label]) => <RequestForm key={type} type={type} label={label} parentRequests={type === 'follow_up' ? requests : []}/>)}</div>}
        <p className="mt-4">Contact <a className="text-gold" href="mailto:privacy@aluna.org">privacy@aluna.org</a>. You may complain directly to the Dutch <a className="text-gold" href="https://autoriteitpersoonsgegevens.nl/">Autoriteit Persoonsgegevens</a> or your competent data protection authority.</p>
        <h2 className="mt-5 text-xl">Request history</h2>{requestsResult.error && <p role="alert">History requires the pending Staging migration.</p>}{requests.length ? <ul className="space-y-3">{requests.map(row => <li key={row.id} className="rounded-lg border border-line p-3 text-sm"><strong>{privacyRequestLabel(row.request_type)}</strong> · {row.id.slice(0,8)}<br/>Submitted {new Date(row.submitted_at).toLocaleDateString('en-GB')} · Due {new Date(row.deadline_at).toLocaleDateString('en-GB')}<br/>Status: {row.status} · Identity: {row.verification_status}{row.public_response && <p className="mt-2 whitespace-pre-wrap border-t border-line pt-2">Response: {row.public_response}</p>}</li>)}</ul> : <p className="text-sm text-muted">No requests yet.</p>}<Link href="/privacy/status" className="mt-3 inline-block text-gold">Check a request made without signing in</Link></Card></div>
      <div id="data-portability"><Card title="6 · Data portability"><p className="mb-3">Request an on-demand export. Article 15 access and Article 20 portability have different legal scopes. Available formats: structured JSON and CSV. Sensitive delivery requires fresh authentication.</p>{privacyAvailable && <RequestForm type="portability" label="Request data export" scope/>}<h2 className="mt-5 text-xl">Export status and download history</h2>{requests.filter(row => row.request_type === 'portability' || row.request_type === 'access').map(row => <p key={row.id} className="text-sm">{row.id.slice(0,8)} · {row.status} · Scope: {row.export_scope.join(', ') || 'All eligible data'} · {row.download_consumed_at ? `Downloaded ${row.download_consumed_at}` : row.download_expires_at ? `Expires ${row.download_expires_at}` : 'No download prepared'}</p>)}{!requests.some(row => row.request_type === 'portability' || row.request_type === 'access') && <p className="text-sm text-muted">No export requests.</p>}</Card></div>
      <div id="delete-account"><Card title="7 · Account deletion"><p>This permanently closes your account, signs you out on all devices and removes your personal profile and social content. You cannot undo it.</p><p className="mt-2">Shared organizations, Wi-Fi Mesh Communities, SDG Missions and Fundraising Campaigns remain. Financial, verification or audit records may be retained where law requires. If a project or protected role blocks self-service, request an assisted review.</p><p className="mt-2 text-sm">Deletion requests: {requests.filter(row => row.request_type === 'deletion').map(row => `${row.status} (${row.id.slice(0,8)})`).join(', ') || 'None'}. <Link href="/delete-account" className="text-gold">Public deletion route</Link></p>
        <form action={deleteAccount} className="mt-4 space-y-4"><label className="block text-sm">Current password<input type="password" name="current_password" required maxLength={128} autoComplete="current-password" className={input}/></label><label className="block text-sm">Type DELETE to confirm<input name="confirmation" required pattern="DELETE" autoComplete="off" className={input}/></label><button className="rounded-xl border border-red-700 px-4 py-2 font-semibold text-red-300">Permanently delete account</button></form>
        {privacyAvailable && <div className="mt-5 space-y-3">
          {(['deletion','accept'] as const).map(mode => <details className="rounded-xl border border-line p-3" key={mode}>
            <summary className="cursor-pointer font-semibold text-gold">{mode === 'deletion'
              ? 'Request assisted account deletion' : 'Accept a project stewardship handover'}</summary>
            <form action={submitProjectContinuityRequest} className="mt-3 space-y-3">
              <input type="hidden" name="mode" value={mode}/>
              <label className="block text-sm">Project type<select name="project_kind" className={input} required={mode === 'accept'}>
                <option value="">Select a project type</option><option value="mesh">Wi-Fi Mesh Community</option>
                <option value="mission">SDG Mission</option><option value="campaign">Fundraising Campaign</option>
              </select></label>
              <label className="block text-sm">Project ID<input name="project_id" className={input} maxLength={36} required={mode === 'accept'}/></label>
              <label className="block text-sm">Incoming steward actor ID<input name="successor_actor_id" className={input} maxLength={36} required={mode === 'accept'}/></label>
              {mode === 'deletion' && <label className="block text-sm">Details for Aluna<textarea name="details" maxLength={3600} className={input} placeholder="If no successor is available, describe the project or role requiring review."/></label>}
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirmed" value="yes" required/>
                {mode === 'deletion' ? 'I request account closure and authorize the proposed operational handover if I entered a successor.'
                  : 'I accept the operational role for the specified project. This authorization covers the platform role only.'}</label>
              <button className={button}>{mode === 'deletion' ? 'Submit deletion request' : 'Submit stewardship authorization'}</button>
            </form>
          </details>)}
        </div>}
      </Card></div>
    </div>
  </div>;
  if (!onboarded) return <main className="mx-auto max-w-3xl px-5 py-12">{settings}</main>;
  const { data: isAdmin, error: adminError } = await client.rpc('is_aluna_super_admin');
  return <Shell userId={user.id} name={profile?.display_name || user.email?.split('@')[0] || 'member'} isAlunaSuperAdmin={!adminError && isAdmin === true}>{settings}</Shell>;
}
