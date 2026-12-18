'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSignupConfirmationToken } from '@/lib/auth/signup-confirmation';

export async function confirmSignupEmail(form: FormData) {
  const tokenHash = String(form.get('token_hash') ?? '');
  if (!isSignupConfirmationToken(tokenHash)) redirect('/auth/confirm?error=expired');
  const client = await createClient();
  const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error || !data.user) redirect('/auth/confirm?error=expired');
  await client.auth.signOut({ scope: 'local' });
  redirect('/login?status=confirmed');
}
