'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { Card } from '@/components/ui';
import { offerOriginal, previewOriginal, revokeOriginal } from '@/app/(app)/aluna-admin/privacy/original-actions';

const button = 'rounded-lg border border-gold px-3 py-2 text-gold disabled:opacity-50';
const field = 'mt-1 w-full rounded-lg border border-line bg-input p-2';
const messages: Record<string,string> = {
  unavailable: 'The exact original is unavailable or has changed.',
  offered: 'One-time authorization issued. The email provider accepted the notification.',
  inactive: 'Original file issuance awaits operational approval.',
  notification_failed: 'The notification failed. Check delivery before reissuing.',
  revoked: 'Original file authorization revoked.',
  revoke_failed: 'There is no current authorization to revoke, or revocation failed.',
};

export function ReviewedOriginalDisclosure({ id, enabled }: { id: string; enabled: boolean }) {
  const [busy, start] = useTransition();
  const [result,setResult] = useState('');
  const [review,setReview] = useState<{ source:string; record:string; preview:NonNullable<Awaited<ReturnType<typeof previewOriginal>>> }>();
  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const source = String(form.get('source') ?? '');
    const record = String(form.get('record') ?? '').trim();
    start(async () => {
      setResult('');
      setReview(undefined);
      const preview = await previewOriginal(id,source,record).catch(() => null);
      if (preview) setReview({source,record,preview});
      else setResult('unavailable');
    });
  }
  return <Card title="Reviewed original files">
    <p className="mb-3 text-sm">Review the exact original from an authored post, sent message or submitted contribution. Authorize the complete file only when the requester is entitled to receive it in that form.</p>
    <form onSubmit={prepare} className="grid items-end gap-3 sm:grid-cols-2">
      <label>Original source<select name="source" className={field}><option value="post">Authored post</option><option value="message">Sent message</option><option value="contribution">Contribution attachment</option></select></label>
      <label>Record reference<input name="record" required minLength={36} maxLength={36} className={field}/></label>
      <button disabled={busy} className={button}>Preview original disclosure</button>
    </form>
    {busy && <p role="status">Processing original disclosure…</p>}
    {result && <p role="status" className="mt-2">{messages[result]}</p>}
    {review && <div className="mt-3 space-y-3 rounded-lg border border-line p-3">
      <p className="break-all">{review.source} · {review.record} · Article {review.preview.kind === 'access' ? '15' : '20'}</p>
      <p>Recipient · {review.preview.identity === 'account' ? 'Verified account · Secure account download' : 'Manually verified historical association · Fresh mailbox proof'}</p>
      <a className="text-gold" href={`/aluna-admin/privacy/${id}/original?source=${review.source}&record=${review.record}&version=${review.preview.version}`}>Inspect private original</a>
      {enabled ? <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        start(async () => {
          const outcome = await offerOriginal(id,review.source,review.record,review.preview.version,form).catch(() => 'unavailable');
          setResult(outcome);
          if (outcome === 'offered' || outcome === 'unavailable') setReview(undefined);
        });
      }}>
        <label className="block">Disclosure scope<textarea name="scope" minLength={10} maxLength={1000} required className={field}/></label>
        <label className="block">Third-party rights and reason unredacted delivery is lawful<textarea name="rights_review" minLength={20} maxLength={1000} required className={field}/></label>
        <label className="block">Eligibility assessment<textarea name="basis" minLength={10} maxLength={970} required className={field}/></label>
        {review.preview.kind === 'portability' && <label className="block">Basis for automated processing
          <select name="portability_basis" required defaultValue="" className={field}><option value="">Select basis</option><option value="consent">Consent</option><option value="contract">Contract</option></select>
        </label>}
        <label className="flex items-start gap-2"><input type="checkbox" name="confirmed" required/>I authorize the reviewed original for this verified recipient.</label>
        <button className={button} disabled={busy}>Authorize and notify recipient</button>
      </form> : <p>Original file issuance awaits operational approval.</p>}
    </div>}
    <button className={`${button} mt-3`} disabled={busy} onClick={() => start(async () => {
      setResult(await revokeOriginal(id).catch(() => false) ? 'revoked' : 'revoke_failed');
    })}>Revoke original download code</button>
  </Card>;
}
