import { PrivacyDisclosureDownloadForm } from '@/components/privacy-disclosure-download-form';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { adminDb } from '@/lib/org-access';
import { privacyIdPattern } from '@/lib/privacy-requests-server';
import { verifyPrivacyStatusProof, privacyStatusCookie } from '@/lib/privacy-status-proof';
import { privacyRequestLabel } from '@/lib/privacy';

export default async function VerifiedPrivacyStatus({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const proof = (await cookies()).get(privacyStatusCookie)?.value;
  if (!privacyIdPattern.test(id) || !secret || !verifyPrivacyStatusProof(proof, id, secret)) notFound();
  const db = adminDb();
  const { data: request, error } = await db.from('aluna_privacy_requests')
    .select('id,user_id,request_type,status,verification_status,submitted_at,deadline_at,public_response,completed_at')
    .eq('id', id).single();
  if (error || !request) notFound();
  const mayDownload = !request.user_id && request.verification_status === 'manual_verified'
    && ['access','portability'].includes(request.request_type);
  const { data: supplement } = mayDownload
    ? await db.from('aluna_privacy_requests').select('download_expires_at')
      .eq('id', id).not('supplementary_response_id', 'is', null)
      .not('download_token_hash', 'is', null).gt('download_expires_at', new Date().toISOString()).maybeSingle()
    : { data: null };
  const { data: original } = mayDownload
    ? await db.from('aluna_privacy_original_grants').select('expires_at').eq('request_id',id)
      .gt('expires_at',new Date().toISOString()).is('consumed_at',null).maybeSingle()
    : { data:null };
  const { data: reviewed } = mayDownload
    ? await db.from('aluna_privacy_record_grants').select('expires_at').eq('request_id',id)
      .gt('expires_at',new Date().toISOString()).maybeSingle()
    : { data:null };
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <h1 className="text-4xl">Privacy request status</h1>
    <p>{privacyRequestLabel(request.request_type)} · {request.id}</p>
    <p>Submitted {new Date(request.submitted_at).toLocaleDateString('en-GB')} · Due {new Date(request.deadline_at).toLocaleDateString('en-GB')}</p>
    <p>Status: {request.status} · Verification: {request.verification_status}</p>
    {request.completed_at && <p>Completed {new Date(request.completed_at).toLocaleDateString('en-GB')}</p>}
    {!request.user_id && request.verification_status === 'manual_verified' && request.public_response &&
      <p className="whitespace-pre-wrap rounded-xl border border-line p-4">{request.public_response}</p>}
    {request.user_id && <p>Sign in to <Link href="/settings#privacy-support" className="text-gold">Account Settings</Link> to read any response.</p>}
    {supplement && <form method="post" action={`/privacy/status/${id}/download`}
      className="space-y-3 rounded-xl border border-line p-4">
      <label className="block">One-time download code
        <input name="code" required minLength={64} maxLength={64} autoComplete="off" spellCheck={false}
          className="mt-2 w-full rounded-lg border border-line bg-input p-2"/>
      </label>
      <button className="rounded-xl bg-gold px-4 py-2 font-semibold text-navy">Download reviewed supplement</button>
    </form>}
    {original && <PrivacyDisclosureDownloadForm action={`/privacy/status/${id}/original`}/>}
    {reviewed && <PrivacyDisclosureDownloadForm action={`/privacy/status/${id}/reviewed`} reviewedRecords/>}
    <p className="text-sm">This status view expires after 15 minutes. Request a new email link to check again.</p>
  </main>;
}
