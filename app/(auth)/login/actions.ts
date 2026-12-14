'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { currentAcceptanceDocuments, currentPrivacyDocumentVersion, outstandingLegalDocuments } from '@/lib/legal-server';
import { signupLegalSelectionValid } from '@/lib/legal';
import { accountDeletionDestination, safeAuthDestination } from '@/lib/auth-next';
import { signupConfirmationRedirect } from '@/lib/auth/signup-confirmation';
import { isOnboardingComplete, readOnboardingProfile } from '@/lib/onboarding';
import { clearRecoveryProofCookie, hasRecoveryProof, passwordRecoveryRedirectOrigin } from '@/lib/auth/password-recovery';
import { isTechnicalRecoveryRequestFailure, validateRecoveryPassword } from '@/lib/auth/recovery-proof';

export async function signIn(form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const client = await createClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  const next=String(form.get('next')??'');
  const safeNext=safeAuthDestination(next);
  if (error) redirect(`/login?error=invalid${safeNext!=='/feed'?`&next=${encodeURIComponent(safeNext)}`:''}`);
  const {data:{user}}=await client.auth.getUser();
  if(!user)redirect('/login?error=invalid');
  // Signup email confirmation may return through a different browser or canonical domain.
  const storedNext=safeAuthDestination(String(user.user_metadata?.aluna_invitation_next??''));
  const destination=safeNext!=='/feed'?safeNext:storedNext;
  if (destination === accountDeletionDestination) redirect(destination);
  if ((await outstandingLegalDocuments(client, user.id)).length) redirect('/legal/accept?next=' + encodeURIComponent(destination));
  const {data:profile}=await readOnboardingProfile(client,user.id);
  if(!isOnboardingComplete(profile))redirect('/onboarding'+(destination==='/feed'?'':'?next='+encodeURIComponent(destination)));
  redirect(destination);
}

export async function signUp(form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const confirmPassword = String(form.get('confirm_password') ?? '');
  const signupNext=safeAuthDestination(String(form.get('next')??''));
  const signupNextParam=signupNext==='/feed'?'':'&next='+encodeURIComponent(signupNext);
  if(password!==confirmPassword) redirect('/login?mode=signup&error=password-mismatch'+signupNextParam);

  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||password.length<12||password.length>128) {
    redirect('/login?mode=signup&error=validation'+signupNextParam);
  }

  const [documents, privacyVersion] = await Promise.all([
    currentAcceptanceDocuments(true), currentPrivacyDocumentVersion(),
  ]);
  if (!signupLegalSelectionValid(form, documents, privacyVersion)) {
    redirect('/login?mode=signup&error=acceptance' + signupNextParam);
  }

  const next=safeAuthDestination(String(form.get('next')??''));
  const nextParam=next==='/feed'?'':'&next='+encodeURIComponent(next);
  const client = await createClient();

  // A signup must never inherit an already authenticated browser session.
  await client.auth.signOut({ scope:'local' });

  const { error, data } = await client.auth.signUp({
    email,
    password,
    options:{emailRedirectTo:signupConfirmationRedirect(),data:{
      ...(/^\/organizations\/invite\/[0-9a-f]{64}$/i.test(next)?{aluna_invitation_next:next}:{}),
      aluna_privacy_ack_version:privacyVersion,
    }}
  });

  if (error) {
    if (error.code === 'over_email_send_rate_limit') {
      redirect('/login?mode=signup&status=verification-recent'+nextParam);
    }
    redirect('/login?mode=signup&error=signup'+nextParam);
  }

  // Terms and Guidelines are accepted only after confirmation and a fresh
  // password sign-in. A local auto-confirm fixture still enters through Login.
  if (data.session) await client.auth.signOut({ scope: 'local' });
  redirect(data.session ? '/login?status=confirmed'+nextParam : '/login?status=verify'+nextParam);
}

export async function resendSignupConfirmation(form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254) {
    try {
      const client = await createClient();
      await client.auth.resend({ type: 'signup', email,
        options: { emailRedirectTo: signupConfirmationRedirect() } });
    } catch { /* Keep the result independent of account existence. */ }
  }
  redirect('/login?status=verification-recent');
}

export async function requestPasswordReset(form:FormData){
 const email=String(form.get('email')??'').trim();
 const next = form.get('next') === accountDeletionDestination ? '&next=' + encodeURIComponent(accountDeletionDestination) : '';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)redirect('/forgot-password?error=request'+next);
 let result;
 try {
  const client=await createClient();
  result=await client.auth.resetPasswordForEmail(email,{redirectTo:`${passwordRecoveryRedirectOrigin()}/auth/callback?flow=recovery${next}`});
 } catch {
  redirect('/forgot-password?error=request'+next);
 }
 // Supabase can return 429 for address- or IP-based email throttling; keep those
 // indistinguishable from accepted requests to avoid account enumeration.
 // Other HTTP errors indicate technical/configuration failures; transport/server
 // failures use the same generic technical message.
 if(isTechnicalRecoveryRequestFailure(result.error))redirect('/forgot-password?error=request'+next);
 redirect('/forgot-password?status=sent'+next);
}

export async function resetPassword(form:FormData){
 const next = form.get('next') === accountDeletionDestination ? '&next=' + encodeURIComponent(accountDeletionDestination) : '';
 const password=String(form.get('password')??'');
 const confirmPassword=String(form.get('confirm_password')??'');
 const validation=validateRecoveryPassword(password,confirmPassword);
 if(validation==='mismatch')redirect('/reset-password?error=mismatch'+next);
 if(validation==='invalid-length')redirect('/reset-password?error=validation'+next);
 const client=await createClient();
 const {data:{user}}=await client.auth.getUser();
 if(!user||!(await hasRecoveryProof(user.id))){await clearRecoveryProofCookie();redirect('/reset-password?error=invalid'+next);}
 const {error}=await client.auth.updateUser({password});
 if(error)redirect('/reset-password?error=save'+next);
 await client.auth.signOut({scope:'local'});
 await clearRecoveryProofCookie();
 redirect('/login?status=password-updated'+next);
}

export async function signOut() {
  const client = await createClient();
  await client.auth.signOut();
  redirect('/login');
}
