import Link from 'next/link';
import { Card } from '@/components/ui';
import { ConfirmSubmitButton } from '@/components/confirm-submit-button';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { adminDb } from '@/lib/org-access';
import { disposeRetentionDossier } from '@/app/(app)/aluna-admin/data-retention/actions';

export async function RetentionDisposition({ admin, policy, record, back }: {
  admin: string; policy: 'B14' | 'B15'; record: string; back: string;
}) {
  const db = adminDb();
  const privacy = policy === 'B14';
  const dependencies = privacy ? [
    ['aluna_privacy_responses', 'request_id', 'Responses'],
    ['aluna_privacy_request_events', 'request_id', 'Request events'],
    ['aluna_privacy_disclosure_decisions', 'request_id', 'Disclosure decisions'],
    ['aluna_privacy_verification_tokens', 'request_id', 'Verification credentials'],
    ['aluna_privacy_requests', 'parent_request_id', 'Linked follow-up requests'],
    ['aluna_privacy_historical_associations', 'request_id', 'Historical association on this dossier'],
    ['aluna_privacy_historical_associations', 'prior_request_id', 'Other dossiers relying on this identity evidence'],
    ['aluna_privacy_original_grants', 'request_id', 'Original file authorizations'],
    ['aluna_privacy_record_grants', 'request_id', 'Reviewed record authorizations'],
  ] : [
    ['aluna_community_moderation_events', 'report_id', 'Moderation actions'],
    ['aluna_moderation_dossier_events', 'report_id', 'Dossier events'],
    ['aluna_moderation_responses', 'report_id', 'Responses'],
    ['aluna_moderation_extensions', 'report_id', 'Extensions'],
  ];
  const [candidate, decision, counts, hold] = await Promise.all([
    db.from(privacy ? 'aluna_privacy_requests' : 'aluna_community_reports').select('id').eq('id', record).maybeSingle(),
    db.rpc('aluna_dispose_retention_dossier', { p_admin: admin, p_policy: policy, p_record: record,
      p_reason: 'Individual disposition preview only', p_preview: true }),
    Promise.all(dependencies.map(async ([table, column, label]) => {
      const result = await db.from(table).select(column, { head: true, count: 'exact' }).eq(column, record);
      return { label, count: result.count, unavailable: Boolean(result.error) };
    })),
    db.from('aluna_retention_holds').select('id,next_review_at').eq('policy_code', policy).eq('record_id', record)
      .is('released_at', null).maybeSingle(),
  ]);
  const available = !candidate.error && candidate.data && !decision.error && !hold.error && !counts.some(count => count.unavailable);
  const historicalEvidence = counts.some(count => count.label === 'Other dossiers relying on this identity evidence' && (count.count ?? 0) > 0);
  const eligible = Boolean(available && !hold.data && !historicalEvidence && decision.data === 'eligible_after_individual_review');
  return <section id="disposition">
    <Card title="Preview disposition">
      <p className="break-all">{policy} · {record}</p>
      <Link prefetch={false} href={`/aluna-admin/${privacy ? 'privacy' : 'moderation'}/${record}`} className="text-gold">Open source dossier</Link>
      <p className="mt-2">Proposed operation · Delete the expired dossier and its disposable dependent records. The audit retains a case reference and rationale.</p>
      <ul className="my-2 space-y-1">{counts.map(item => <li key={item.label}>{item.label} · {item.unavailable ? 'Unavailable' : item.count}</li>)}</ul>
      {privacy && <p>Linked completed follow-ups retain their own case history.</p>}
      <p>Legal hold · {hold.error ? 'Unavailable' : hold.data ? `Active · Review by ${amsterdamTime(hold.data.next_review_at)}` : 'None recorded'}</p>
      <p role="status">{!available ? 'Eligibility could not be verified' : eligible ? 'Eligible for an individual deletion decision'
        : decision.data === 'linked_evidence_review' || historicalEvidence ? 'Protected evidence or delivered copies require individual review'
          : 'Current policy conditions prohibit deletion'}.</p>
      {eligible && process.env.ALUNA_RETENTION_MANUAL_DISPOSITION_ENABLED === 'true'
        ? <form action={disposeRetentionDossier.bind(null, policy, record)} className="mt-3 space-y-2">
          <label className="block">Disposition rationale<textarea name="reason" minLength={20} maxLength={1000} required
            className="mt-1 w-full rounded-lg border border-line bg-input p-2"/></label>
          <ConfirmSubmitButton message="Permanently delete this exact dossier and eligible dependent records?"
            className="rounded-lg border border-red-700 px-3 py-2 text-red-300">Confirm deletion</ConfirmSubmitButton>
        </form>
        : eligible && <p>Manual disposition execution awaits operational approval.</p>}
      <Link prefetch={false} href={back} className="mt-3 inline-block text-gold">Return to retention review</Link>
    </Card>
  </section>;
}
