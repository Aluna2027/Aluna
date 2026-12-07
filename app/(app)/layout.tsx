import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Shell } from '@/components/shell';
import { isOnboardingComplete, readOnboardingProfile } from '@/lib/onboarding';
import { a3DiagnosticStage } from '@/lib/a3-manifest-diagnostic';

export default async function AppLayout({ children }: {children:React.ReactNode}) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  // Reject suspended users on authenticated application page requests.
  if (user.banned_until && new Date(user.banned_until).getTime()>Date.now()) redirect('/login?error=suspended');

  const { data: profile } = await readOnboardingProfile(client,user.id);

  if (!profile || profile.id !== user.id) {
    await client.auth.signOut({ scope:'local' });
    redirect('/login?error=session');
  }

  if (!isOnboardingComplete(profile)) redirect('/onboarding');

  // Reuse the same database permission check as /aluna-admin; fail closed on error.
  const { data: isAdmin, error: adminError } = await client.rpc('is_aluna_super_admin');
  return <Shell name={profile.display_name || user.email?.split('@')[0] || 'member'} isAlunaSuperAdmin={!adminError && isAdmin === true}>{a3DiagnosticStage() === 'enabled' && <span hidden data-a3-stage="parent-ready" />}{children}</Shell>;
}
