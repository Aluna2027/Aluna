import Link from 'next/link';
import { Card } from '@/components/ui';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { administratorFullName } from '@/lib/administrator-name';
import { adminDb } from '@/lib/org-access';
import { createDossierHold } from '@/app/(app)/aluna-admin/data-retention/actions';

const input = 'mt-1 w-full rounded-lg border border-line bg-input p-2';

export async function DossierLegalHold({ policy, record, context, status, error }: {
  policy: 'B14' | 'B15'; record: string; context?: string; status?: string; error?: string;
}) {
  const db = adminDb();
  const hold = await db.from('aluna_retention_holds')
    .select('id,next_review_at,responsible_admin').eq('policy_code', policy).eq('record_id', record)
    .is('released_at', null).maybeSingle();
  const owner = hold.data
    ? await db.from('profiles').select('first_name,last_name,display_name').eq('id', hold.data.responsible_admin).maybeSingle()
    : null;
  return <section id="legal-holds">
    <Card title="Legal hold">
      {status === 'create' && <p role="status">Legal hold created.</p>}
      {error && <p role="alert">The legal hold could not be created. Check the rationale and review date.</p>}
      {hold.error ? <p role="alert">Legal hold status is unavailable.</p> : hold.data
        ? <p>Active · Review by {amsterdamTime(hold.data.next_review_at)} · {owner?.data ? administratorFullName(owner.data) : 'Administrator unavailable'}</p>
        : <details>
          <summary className="cursor-pointer text-gold">Create legal hold</summary>
          <form action={createDossierHold.bind(null, policy, record, context)} className="my-3 grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">Specific lawful justification<textarea name="justification" required minLength={20} maxLength={1000} className={input}/></label>
            <label>Release condition<input name="release_condition" required minLength={10} maxLength={500} className={input}/></label>
            <label>Next review date<input type="date" name="next_review_at" required className={input}/></label>
            <button className="w-fit rounded-lg border border-gold px-3 py-2 text-gold">Create case-specific hold</button>
          </form>
        </details>}
      <Link prefetch={false} href={`/aluna-admin/data-retention${hold.data ? `?hold_id=${hold.data.id}` : ''}#legal-holds`} className="mt-2 inline-block text-gold">Manage Legal Holds</Link>
    </Card>
  </section>;
}
