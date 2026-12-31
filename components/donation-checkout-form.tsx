'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { startDonation } from '@/app/donate/actions';
import { clearDonationAttempt, keepDonationAttempt, readDonationAttempt } from '@/lib/mobile-donation-attempt';

function CheckoutControls({ recovery, onClear }: { recovery: boolean; onClear: () => void }) {
  const { pending } = useFormStatus();
  return <div className="space-y-2">
    {recovery && <div className="space-y-2 text-sm">
      <p role="status">A checkout attempt is saved on this device. Use the same donation details to continue it. Check whether you already paid before starting a different donation.</p>
      <button type="button" disabled={pending} className="text-gold underline" onClick={onClear}>Clear this checkout attempt</button>
    </div>}
    <button disabled={pending} className="rounded-xl bg-gold px-5 py-3 font-semibold text-navy disabled:opacity-50">
      {pending ? 'Opening secure checkout…' : recovery ? 'Continue this checkout' : 'Continue to secure checkout'}
    </button>
  </div>;
}

export function DonationCheckoutForm({ campaignId, fundraiserId, donor, requestId, children }: {
  campaignId: string;
  fundraiserId?: string;
  donor: string;
  requestId: string;
  children: ReactNode;
}) {
  const scope = [donor, campaignId, fundraiserId ?? 'campaign'].join('.');
  const current = useRef<string | null>(null);
  const requestField = useRef<HTMLInputElement>(null);
  const donorField = useRef<HTMLInputElement>(null);
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!('Capacitor' in window)) return;
    try {
      current.current = readDonationAttempt(window.localStorage, scope);
      setRecovery(Boolean(current.current));
    } catch { /* The existing server request key still guards a retry in this form. */ }
  }, [scope]);

  function prepare(event: FormEvent<HTMLFormElement>) {
    if (!('Capacitor' in window) || !requestField.current || !donorField.current) return;
    if (!navigator.onLine) {
      event.preventDefault();
      setError('Reconnect before continuing to checkout.');
      return;
    }
    setError('');
    const request = current.current ?? requestField.current.value;
    // Store only the opaque attempt ID. Donation fields and Stripe URLs stay out of storage.
    try { current.current = keepDonationAttempt(window.localStorage, scope, request); }
    catch { current.current = request; }
    requestField.current.value = current.current;
    donorField.current.value = donor;
    setRecovery(true);
  }

  function clear() {
    if (!current.current || !window.confirm('Have you checked the original checkout and payment status? Clear this attempt to start a different donation.')) return;
    try { clearDonationAttempt(window.localStorage, scope, current.current); }
    catch {
      setError('The saved attempt could not be cleared.');
      return;
    }
    current.current = null;
    if (requestField.current) requestField.current.value = crypto.randomUUID();
    setError('');
    setRecovery(false);
  }

  return <form action={startDonation} onSubmit={prepare} className="space-y-5">
    <input ref={requestField} type="hidden" name="request_key" defaultValue={requestId}/>
    <input ref={donorField} type="hidden" name="expected_donor" defaultValue=""/>
    <input type="hidden" name="campaign_id" value={campaignId}/>
    {fundraiserId && <input type="hidden" name="fundraiser_id" value={fundraiserId}/>}
    {children}
    {error && <p role="alert">{error}</p>}
    <CheckoutControls recovery={recovery} onClear={clear}/>
  </form>;
}
