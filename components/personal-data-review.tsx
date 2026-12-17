'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { BadgeCheck, Building2, CircleDollarSign, ClipboardCheck, FileText, Flag, Goal, MessagesSquare,
  Radio, Shield, UserRound } from 'lucide-react';
import { Card } from '@/components/ui';
import { iconColors } from '@/lib/icon-colors';
import { amsterdamTime } from '@/lib/amsterdam-time';
import { prepareReviewedDisclosure, retrievePersonalData } from '@/app/(app)/aluna-admin/privacy/review-actions';
import { classificationLabels, isPortabilityField, personalDataCategories, reviewDraftLimit, reviewOutcomes, reviewPageSize,
  type ReviewDecision, type ReviewResult, type ReviewSource } from '@/lib/personal-data-review';

const icons = [UserRound, FileText, MessagesSquare, Radio, Goal, CircleDollarSign, ClipboardCheck, BadgeCheck, Flag, Building2, Shield];
const button = 'rounded-lg border border-gold px-3 py-2 text-gold disabled:opacity-50';
const input = 'mt-1 w-full rounded-lg border border-line bg-input p-2';

function valueText(key: string, value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && /(_at|_for)$/.test(key)) return amsterdamTime(value);
  return value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function RecordReview({ record, source, kind, page, position, previous, onSave }: {
  record: NonNullable<ReviewSource['records']>[number]; source: ReviewSource; kind: ReviewResult['kind'];
  page: number; position: number; previous?: ReviewDecision; onSave: (decision: ReviewDecision) => void;
}) {
  const portable = ['supplied', 'observed'].includes(source.classification);
  const allowInclude = kind !== 'portability' || portable;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const mandatory = kind === 'portability' ? Object.keys(record.fields).filter(field => !isPortabilityField(source.id,field)) : [];
    const outcome = String(form.get('outcome'));
    onSave({ source: source.id, page, position, version: record.version,
      outcome: (outcome === 'include' && mandatory.length ? 'redact' : outcome) as ReviewDecision['outcome'],
      omit: [...new Set([...form.getAll('omit').map(String),...mandatory])],
      reason: String(form.get('reason') ?? ''), basis: String(form.get('basis') ?? '') as ReviewDecision['basis'] });
  }
  return <form onSubmit={submit} className="space-y-2 rounded-lg border border-line p-3 text-sm">
    <p className="font-semibold">Record {(page - 1) * reviewPageSize + position + 1}{previous && ` · ${reviewOutcomes[previous.outcome]}`}</p>
    <dl className="grid gap-2 sm:grid-cols-2">{Object.entries(record.fields).map(([field, value]) => <div key={field} className="min-w-0">
      <dt className="text-muted">{field.replaceAll('_', ' ')}</dt>
      <dd className="whitespace-pre-wrap break-words">{valueText(field, value)}</dd>
      {kind === 'portability' && !isPortabilityField(source.id,field) && <p className="text-xs text-muted">Excluded from portability candidate</p>}
      {allowInclude && (kind !== 'portability' || isPortabilityField(source.id,field)) && <label className="inline-flex items-center gap-2 text-xs">
        <input type="checkbox" name="omit" value={field} defaultChecked={previous?.omit.includes(field)}/> Redact {field.replaceAll('_', ' ')}
      </label>}
    </div>)}</dl>
    <label className="block">Disclosure decision<select name="outcome" className={input} defaultValue={previous?.outcome ?? 'defer'}>
      {Object.entries(reviewOutcomes).filter(([key]) => allowInclude || !['include', 'redact'].includes(key))
        .map(([key, title]) => <option value={key} key={key}>{title}</option>)}
    </select></label>
    {kind === 'portability' && portable && <label className="block">Basis for automated processing
      <select name="basis" className={input} defaultValue={previous?.basis ?? ''}>
        <option value="">Unconfirmed</option><option value="consent">Consent</option><option value="contract">Contract</option>
      </select>
    </label>}
    <label className="block">Reason for this decision<input name="reason" maxLength={1000} defaultValue={previous?.reason ?? ''} className={input}/></label>
    <button className={button}>Keep decision for preview</button>
  </form>;
}

export function PersonalDataReview({ id }: { id: string }) {
  const [overview, setOverview] = useState<ReviewResult | null>(null);
  const [selection, setSelection] = useState<{ source: ReviewSource; page: number } | null>(null);
  const [decisions, setDecisions] = useState<Record<string, ReviewDecision>>({});
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof prepareReviewedDisclosure>>>(null);
  const [status, setStatus] = useState('');
  const [busy, start] = useTransition();
  const decisionKey = (source: number, page: number, position: number) => `${source}:${page}:${position}`;
  function retrieve() {
    start(async () => {
      setSelection(null);
      setPreview(null);
      setStatus('');
      try { setOverview(await retrievePersonalData(id)); }
      catch { setOverview({ identity: 'unavailable', sources: [] }); }
    });
  }
  function showSource(source: number, page: number) {
    start(async () => {
      setSelection(null);
      setStatus('');
      try {
        const result = await retrievePersonalData(id, source, page);
        const detail = result.sources[0];
        if (!detail?.records || detail.count === null) setStatus('This source could not be loaded. Retrieve the overview again before continuing.');
        else setSelection({ source: detail, page });
      } catch {
        setStatus('This source could not be loaded. Try again.');
      }
    });
  }
  function prepare() {
    start(async () => {
      setPreview(null);
      setStatus('');
      try {
        const result = await prepareReviewedDisclosure(id, Object.values(decisions));
        if (result) setPreview(result);
        else setStatus('Preview could not be prepared. Reopen changed records and check the decisions, redactions and legal basis.');
      } catch {
        setStatus('Preview is unavailable. Try again.');
      }
    });
  }

  return <section id="personal-data-review">
    <Card title="Personal Data Review" iconColor={iconColors.profile}>
      <button onClick={retrieve} disabled={busy} className={button}>Retrieve personal data</button>
      {busy && <p role="status" className="mt-2">Loading personal data review…</p>}
      {status && <p role="status" className="mt-2 text-amber-300">{status}</p>}
      {overview?.identity === 'unavailable' && <p role="alert">Personal data review is unavailable.</p>}
      {overview?.identity === 'verification_required' && <p role="alert">A verified access or portability request is required.</p>}
      {overview?.identity === 'association_required' && <p role="alert">Establish the requester’s association with the underlying records through individual identity review.</p>}
      {overview?.identity === 'historical_association' && <p role="status">Record association confirmed through a reviewed historical dossier.</p>}
      {overview?.identity === 'dossier_only' && <p role="status">Only this verified dossier and its linked records are associated with the requester. Historical sources need individual review.</p>}
      {overview?.kind && <div className="mt-4 space-y-3">
        <p>{overview.kind === 'access'
          ? 'Article 15 · Review records concerning the requester and record proportionate third-party redactions.'
          : 'Article 20 · Include qualifying provided or observed data only after confirming automated processing on consent or contract.'}</p>
        {personalDataCategories.map((category, index) => {
          const Icon = icons[index];
          const sources = overview.sources.filter(source => source.category === category.id);
          const count = sources.reduce((sum, source) => sum + (source.count ?? 0), 0);
          const unavailable = sources.some(source => source.count === null);
          const reviewed = Object.values(decisions).filter(decision => sources.some(source => source.id === decision.source)).length;
          return <details key={category.id} className="rounded-xl border border-line p-3">
            <summary className="cursor-pointer text-gold"><Icon className="mr-2 inline text-purple-400" size={18} aria-hidden="true"/>
              {category.title} · {unavailable && count === 0 ? 'Count unavailable' : `${count} matching${unavailable ? ' in available sources' : ''}`}
            </summary>
            <p className="my-2 text-sm text-muted">{category.policies} · {reviewed} draft decisions · Individual review pending</p>
            <p className="mb-2 text-sm">{category.gap}</p>
            <div className="space-y-3">{sources.map(source => <div key={source.id} className="space-y-2 border-t border-line pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">{source.label} · {source.count === null ? 'Source unavailable' : source.count === 0 ? 'No matching records' : source.count} · {classificationLabels[source.classification]}</p>
                {Boolean(source.count) && <button className={button} disabled={busy} onClick={() => selection?.source.id === source.id ? setSelection(null) : showSource(source.id, 1)}>
                  {selection?.source.id === source.id ? 'Close records' : 'Review records'}
                </button>}
              </div>
              {selection?.source.id === source.id && <>
                <nav aria-label={`${source.label} pages`} className="flex flex-wrap items-center gap-3">
                  {selection.page > 1 && <button className={button} disabled={busy} onClick={() => showSource(source.id, selection.page - 1)}>Previous</button>}
                  <span>Page {selection.page} · {selection.source.count} matching</span>
                  {selection.page * reviewPageSize < (selection.source.count ?? 0) && <button className={button} disabled={busy} onClick={() => showSource(source.id, selection.page + 1)}>Next</button>}
                </nav>
                {!selection.source.records?.length && <p>No matching records on this page.</p>}
                {selection.source.records?.map((record, position) => {
                  const key = decisionKey(source.id, selection.page, position);
                  return <RecordReview key={record.version} source={source} kind={overview.kind}
                    position={position} page={selection.page} record={record} previous={decisions[key]} onSave={decision => {
                      if (!decisions[key] && Object.keys(decisions).length >= reviewDraftLimit) {
                        setStatus(`This preview supports up to ${reviewDraftLimit} decisions.`);
                        return;
                      }
                      setDecisions({ ...decisions, [key]: decision });
                      setPreview(null);
                      setStatus('Decision saved for this preview.');
                    }}/>;
                })}
              </>}
            </div>)}</div>
          </details>;
        })}
        {Object.keys(decisions).length > 0 && <div className="flex flex-wrap gap-3">
          <button className={button} disabled={busy} onClick={prepare}>Prepare reviewed disclosure</button>
          <button className={button} disabled={busy} onClick={() => { setDecisions({}); setPreview(null); setStatus('Draft cleared.'); }}>Clear draft decisions</button>
        </div>}
        {preview && <section aria-label="Reviewed disclosure preview" className="space-y-2 rounded-lg border border-gold p-3">
          <h3 className="text-lg">Reviewed disclosure preview</h3>
          <p>Article {preview.kind === 'access' ? '15' : '20'} · {preview.entries.length} of {preview.available} retrieved records assessed</p>
          <p>Recipient verification · {preview.identity === 'account' ? 'Verified account association' : 'Manually verified dossier'}</p>
          <p>Proposed delivery · {preview.identity === 'account' ? 'Secure account download' : 'Verified status route'} · JSON</p>
          <p>Preview only. Original file eligibility, open sources and final delivery require separate review.</p>
          {preview.unavailable.length > 0 && <p>Unavailable sources · {preview.unavailable.join(', ')}</p>}
          <ul className="space-y-2">{preview.entries.map(entry => <li key={`${entry.source}-${entry.record}`} className="rounded border border-line p-2">
            <p>{personalDataCategories.find(category => category.id === entry.category)?.title} · {entry.source} · Record {entry.record} · {reviewOutcomes[entry.outcome]}</p>
            {entry.reason && <p className="break-words">{entry.reason}</p>}
            {entry.redacted.length > 0 && <p>Redacted fields · {entry.redacted.join(', ')}</p>}
            {entry.fields && <dl className="grid gap-2 sm:grid-cols-2">{Object.entries(entry.fields).map(([key, value]) => <div key={key} className="min-w-0">
              <dt className="text-muted">{key.replaceAll('_', ' ')}</dt><dd className="whitespace-pre-wrap break-words">{valueText(key, value)}</dd>
            </div>)}</dl>}
          </li>)}</ul>
        </section>}
      </div>}
    </Card>
  </section>;
}
