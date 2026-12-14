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
  const { data: request, error } = await adminDb().from('aluna_privacy_requests')
    .select('id,user_id,request_type,status,verification_status,submitted_at,deadline_at,public_response,completed_at')
    .eq('id', id).single();
  if (error || !request) notFound();
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <h1 className="text-4xl">Privacy request status</h1>
    <p>{privacyRequestLabel(request.request_type)} · {request.id}</p>
    <p>Submitted {new Date(request.submitted_at).toLocaleDateString('en-GB')} · Due {new Date(request.deadline_at).toLocaleDateString('en-GB')}</p>
    <p>Status: {request.status} · Verification: {request.verification_status}</p>
    {request.completed_at && <p>Completed {new Date(request.completed_at).toLocaleDateString('en-GB')}</p>}
    {!request.user_id && request.verification_status === 'manual_verified' && request.public_response &&
      <p className="whitespace-pre-wrap rounded-xl border border-line p-4">{request.public_response}</p>}
    {request.user_id && <p>Sign in to <Link href="/settings#privacy-support" className="text-gold">Account Settings</Link> to read any response.</p>}
    <p className="text-sm">This status view expires after 15 minutes. Request a new email link to check again.</p>
  </main>;
}
