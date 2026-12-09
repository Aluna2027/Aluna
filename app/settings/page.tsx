import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Card } from '@/components/ui';
import { Shell } from '@/components/shell';
import { isOnboardingComplete, readOnboardingProfile } from '@/lib/onboarding';
import { changeAccountEmail, changeAccountPassword, deleteAccount, setUserBlock } from '@/app/(app)/settings/actions';

const errors: Record<string, string> = {
  'email-in-use': 'That email address is already linked to another Aluna account. Use a different email address.',
  'email-current': 'That is already your current email address.',
  email: 'Could not update your email address. Check the address and try again.',
  password: 'Could not update your password. Check your details and try again.',
  block: 'Could not update your blocked users. Try again.',
  'delete-confirmation': 'Enter your current password and type DELETE to confirm.',
  'delete-reauthentication': 'Could not verify your identity. Confirm your password and any required verification, then try again.',
  'delete-protected': 'Your account still has a protected role or active ownership responsibility. Contact Aluna to arrange a transfer before deleting it.',
  'delete-failed': 'Could not complete account deletion. Try again or contact Aluna for help.',
};
const messages: Record<string, string> = {
  email: 'Check your new email address to confirm the change. After confirmation you will return to Overview.',
  password: 'Password updated.',
  blocked: 'Member blocked.',
  unblocked: 'Member unblocked.',
};

type BlockedUser = { profile_id: string; display_name: string; blocked_at: string };
const inputClass = 'mt-2 w-full rounded-xl border border-line bg-input p-3';
const buttonClass = 'rounded-xl bg-gold px-4 py-2 font-semibold text-navy';

export default async function Settings({ searchParams }: {
  searchParams: Promise<{ error?: string; status?: string; intent?: string }>;
}) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  const { error, status, intent } = await searchParams;
  const [{ data, error: blockError }, { data: profile }] = await Promise.all([
    client.rpc('aluna_list_blocked_users'),
    readOnboardingProfile(client, user.id),
  ]);
  const onboarded = isOnboardingComplete(profile);
  const blocked = (data ?? []) as BlockedUser[];

  const deletionCard = <div id="delete-account"><Card title="Delete account">
      <div className="max-w-xl space-y-3">
        {error?.startsWith('delete-') && Object.hasOwn(errors, error) && <p role="alert" className="text-sm text-amber-300">{errors[error]}</p>}
        <p>This permanently closes your account, signs you out on all devices and removes your personal profile and social content. You cannot undo it.</p>
        <p>Shared organizations, Wi-Fi Mesh Communities, SDG Missions and Fundraising Campaigns will remain. Records needed for payments, verification or audit may also remain. Transfer any protected responsibilities before deleting your account.</p>
        <form action={deleteAccount} className="space-y-4">
          <label className="block text-sm">Current password<input type="password" name="current_password" required maxLength={128} autoComplete="current-password" className={inputClass} /></label>
          <label className="block text-sm">Type DELETE to confirm<input name="confirmation" required pattern="DELETE" autoComplete="off" className={inputClass} /></label>
          <button className="rounded-xl border border-red-700 px-4 py-2 font-semibold text-red-300">Permanently delete account</button>
        </form>
      </div>
    </Card></div>;

  const settings = <div className="space-y-6">
    <header>
      <p className="deck-label">ALUNA · ACCOUNT</p>
      <h1 className="mt-2 text-4xl">Account settings</h1>
      {onboarded
        ? <Link className="mt-3 inline-block text-gold" href="/profile/edit">Edit public profile →</Link>
        : <Link className="mt-3 inline-block text-gold" href="/onboarding">Continue profile setup →</Link>}
    </header>
    {error && error !== 'block' && !error.startsWith('delete-') && Object.hasOwn(errors, error) && <p role="alert" className="text-sm text-amber-300">{errors[error]}</p>}
    {status && !['blocked', 'unblocked'].includes(status) && Object.hasOwn(messages, status) && <p role="status" className="text-sm text-gold">{messages[status]}</p>}
    {intent === 'delete' && deletionCard}
    <div className="grid gap-5 md:grid-cols-2">
      <div id="email"><Card title="Email address">
        <p className="mb-4 text-sm">Current: {user.email}</p>
        <form action={changeAccountEmail} className="space-y-4">
          <label className="block text-sm">New email<input type="email" name="email" required autoComplete="email" className={inputClass} /></label>
          <button className={buttonClass}>Change email</button>
        </form>
      </Card></div>
      <div id="password"><Card title="Password">
        <form action={changeAccountPassword} className="space-y-4">
          <label className="block text-sm">New password<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" className={inputClass} /></label>
          <button className={buttonClass}>Change password</button>
        </form>
      </Card></div>
    </div>
    <div id="blocked"><Card title="Blocked users">
      {error === 'block' && <p role="alert" className="mb-3 text-sm text-amber-300">{errors.block}</p>}
      {(status === 'blocked' || status === 'unblocked') && <p role="status" className="mb-3 text-sm text-gold">{messages[status]}</p>}
      {blockError ? <p role="alert">Could not load your blocked users.</p> : blocked.length ? (
        <ul className="divide-y divide-line">
          {blocked.map(({ profile_id, display_name }) => <li key={profile_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="break-words">{display_name}</span>
            <form action={setUserBlock.bind(null, profile_id, false)}>
              <button className="rounded-lg border border-line px-3 py-2 text-gold" aria-label={`Unblock ${display_name}`}>Unblock</button>
            </form>
          </li>)}
        </ul>
      ) : <p>You haven’t blocked any users.</p>}
    </Card></div>
    <Card title="Privacy and legal"><Link href="/legal" className="text-gold">Legal documents and privacy rights</Link></Card>
    {intent !== 'delete' && deletionCard}
  </div>;

  if (!onboarded) return <main className="mx-auto max-w-3xl px-5 py-12">{settings}</main>;
  const { data: isAdmin, error: adminError } = await client.rpc('is_aluna_super_admin');
  return <Shell name={profile?.display_name || user.email?.split('@')[0] || 'member'} isAlunaSuperAdmin={!adminError && isAdmin === true}>
    {settings}
  </Shell>;
}
