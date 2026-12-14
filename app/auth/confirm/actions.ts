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
  const version = data.user.user_metadata?.aluna_privacy_ack_version;
  if (typeof version === 'string' && version.length <= 80)
    await client.rpc('aluna_acknowledge_privacy', { p_version: version });
  await client.auth.signOut({ scope: 'local' });
  redirect('/login?status=confirmed');
}
