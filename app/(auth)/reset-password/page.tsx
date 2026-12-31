import { accountDeletionDestination } from '@/lib/auth-next';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { hasRecoveryProof } from '@/lib/auth/password-recovery';
import { classifyRecoveryAuthError, passwordRecoveryMessage } from '@/lib/auth/recovery-errors';
import { resetPassword } from '../login/actions';
export default async function ResetPassword({searchParams}:{searchParams:Promise<{error?:string;next?:string}>}){
 const client=await createClient();
 const {data:{user},error:lookupError}=await client.auth.getUser();
 const {error,next}=await searchParams;
 const returnToDeletion=next===accountDeletionDestination;
 const recoveryValid=Boolean(user&&await hasRecoveryProof(user.id));
 const lookupFailed=Boolean(lookupError&&classifyRecoveryAuthError(lookupError)!=='invalid');
 const errorMessage=passwordRecoveryMessage(error,recoveryValid,lookupFailed);
 return <main className="grid min-h-screen place-items-center bg-navy p-5"><section className="glass w-full max-w-md rounded-2xl p-8"><p className="deck-label">ALUNA GLOBAL NETWORK</p><h1 className="mt-3 text-3xl">Choose a new password</h1>{errorMessage&&<p role="alert" className="mt-4 text-sm text-amber-300">{errorMessage}</p>}{!recoveryValid&&!lookupFailed?<Link href={returnToDeletion?'/forgot-password?next='+encodeURIComponent(accountDeletionDestination):'/forgot-password'} className="mt-5 inline-block text-sm text-gold">Request a new reset link</Link>:<form action={resetPassword} noValidate className="mt-6 space-y-4">{returnToDeletion&&<input type="hidden" name="next" value={accountDeletionDestination}/>}<label className="block text-sm">New password<input required type="password" name="password" autoComplete="new-password" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label><label className="block text-sm">Confirm new password<input required type="password" name="confirm_password" autoComplete="new-password" className="mt-2 w-full rounded-xl border border-line bg-input p-3"/></label><p className="text-xs text-muted">Use 12–128 characters.</p><button className="rounded-xl bg-gold px-5 py-3 font-semibold text-navy">Update password</button></form>}</section></main>;
}
