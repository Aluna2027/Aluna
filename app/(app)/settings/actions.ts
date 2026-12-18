'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { uuidPattern } from '@/lib/community-safety';
import { adminDb } from '@/lib/org-access';
import { cleanDeletedAccountMedia, passwordVerificationClient } from '@/lib/account-deletion';
import { siteOrigin } from '@/lib/payments';

export async function changeAccountEmail(form:FormData){
 const email=String(form.get('email')??'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)redirect('/settings?error=email');
 const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login');
 if(user.email?.trim().toLowerCase()===email)redirect('/settings?error=email-current');
 const {error}=await client.auth.updateUser({email},{emailRedirectTo:`${siteOrigin()}/auth/callback?flow=settings`});
 if(error){
  if(error.code==='email_exists'||error.code==='user_already_exists'||error.code==='identity_already_exists')redirect('/settings?error=email-in-use');
  redirect('/settings?error=email');
 }
 redirect('/settings?status=email');
}

export async function changeAccountPassword(form:FormData){
 const password=String(form.get('password')??'');if(password.length<12||password.length>128)redirect('/settings?error=password');
 const client=await createClient();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/login');
 const {error}=await client.auth.updateUser({password});if(error)redirect('/settings?error=password');
 redirect('/settings?status=password');
}

export async function setUserBlock(profileId: string, block: boolean) {
  if (!uuidPattern.test(profileId) || typeof block !== 'boolean') redirect('/settings?error=block#blocked');
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  const { error } = await client.rpc('aluna_set_user_block', { p_profile: profileId, p_block: block });
  if (error) redirect('/settings?error=block#blocked');
  redirect('/settings?status=' + (block ? 'blocked' : 'unblocked') + '#blocked');
}

export async function deleteAccount(form: FormData) {
  const password = String(form.get('current_password') ?? '');
  if (form.get('confirmation') !== 'DELETE' || password.length === 0 || password.length > 128) {
    redirect('/settings?error=delete-confirmation#delete-account');
  }

  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user?.email) redirect('/settings?error=delete-reauthentication#delete-account');

  const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || (assurance.data.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2')) {
    redirect('/settings?error=delete-reauthentication#delete-account');
  }

  const verifier = passwordVerificationClient();
  const proof = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (proof.error || !proof.data.session || proof.data.user.id !== user.id) {
    redirect('/settings?error=delete-reauthentication#delete-account');
  }

  try {
    const { data: claims, error: claimsError } = await verifier.auth.getClaims(proof.data.session.access_token);
    const sessionId = claims?.claims.session_id;
    if (claimsError || typeof sessionId !== 'string' || !uuidPattern.test(sessionId)) {
      redirect('/settings?error=delete-reauthentication#delete-account');
    }

    const { data, error } = await adminDb().rpc('aluna_delete_account', {
      p_user: user.id, p_reauth_session: sessionId,
    });
    if (error) redirect('/settings?error=delete-failed#delete-account');
    if (data === 'protected') redirect('/settings?error=delete-protected#delete-account');
    if (data !== 'deleted') redirect('/settings?error=delete-reauthentication#delete-account');
  } finally {
    await verifier.auth.signOut({ scope: 'local' });
  }

  const cleanup = await cleanDeletedAccountMedia(user.id).catch(() => false);
  await client.auth.signOut({ scope: 'local' });
  redirect(cleanup ? '/login?status=account-deleted' : '/login?status=account-deleted-media-pending');
}
