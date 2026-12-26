import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { clearDonationAttempt, keepDonationAttempt, readDonationAttempt } from '../../lib/mobile-donation-attempt.ts';

const campaignId = '11111111-2222-4333-8444-555555555555';
const requestId = '33333333-2222-4333-8444-555555555555';
const anotherId = '44444444-2222-4333-8444-555555555555';
const checkoutId = '55555555-2222-4333-8444-555555555555';
const sessionId = 'cs_test_syntheticcheckout';
const paymentUrl = 'https://checkout.stripe.com/synthetic';
const scope = 'guest.' + campaignId + '.campaign';
let fixture;

function query(table) {
  const filters = {};
  return {
    select() { return this; },
    is() { return this; },
    eq(name, value) { filters[name] = value; return this; },
    async maybeSingle() {
      assert.equal(table, 'fundraising_campaigns');
      return { data: { id: campaignId, mission_id: campaignId, currency_code: 'EUR' } };
    },
    async single() {
      if (table === 'missions') return { data: { title: 'Synthetic mission' } };
      assert.equal(table, 'donation_checkouts');
      return { data: fixture.rows.get(filters.request_key) };
    },
    async insert(row) {
      if (fixture.rows.has(row.request_key)) return { error: { code: '23505' } };
      fixture.rows.set(row.request_key, { ...row, id: checkoutId, status: 'pending', created_at: new Date().toISOString() });
      return { error: null };
    },
    update(fields) {
      return { eq: () => ({ async eq() {
        if (fixture.loseSave) return { error: new Error('interrupted before database link') };
        Object.assign(fixture.rows.get(requestId), fields);
        return { error: null };
      } }) };
    },
  };
}

globalThis.donationAttemptFixture = {
  redirect(path) { throw Object.assign(new Error('redirect'), { path }); },
  cookies: async () => ({ get: () => undefined }),
  async createClient() {
    return { auth: { getUser: async () => ({ data: { user: fixture.user }, error: fixture.authError }) } };
  },
  amountMinor(choice) { return Number(choice) * 100; },
  paymentAdmin() { return { from: query }; },
  siteOrigin() { return 'https://aluna.example.test'; },
  reportPaymentError() {},
  isReferralSource() { return true; },
  stripeServer() {
    return { checkout: { sessions: {
      async retrieve(id) {
        assert.equal(id, sessionId);
        return fixture.sessions.get('aluna-donation-' + checkoutId);
      },
      async create(params, options) {
        assert.equal(params.client_reference_id, checkoutId);
        assert.equal(options.idempotencyKey, 'aluna-donation-' + checkoutId);
        fixture.createRequests++;
        if (!fixture.sessions.has(options.idempotencyKey)) fixture.sessions.set(options.idempotencyKey, {
          id: sessionId, client_reference_id: checkoutId, metadata: { checkout_id: checkoutId },
          status: 'open', payment_status: 'unpaid', url: paymentUrl,
        });
        return fixture.sessions.get(options.idempotencyKey);
      },
    } } };
  },
};

const imports = new Map([
  ['next/navigation', ['redirect']],
  ['next/headers', ['cookies']],
  ['@/lib/supabase/server', ['createClient']],
  ['@/lib/payments', ['amountMinor', 'paymentAdmin', 'siteOrigin', 'stripeServer', 'reportPaymentError']],
  ['@/lib/referrals', ['isReferralSource']],
]);
const interceptor = registerHooks({
  resolve(specifier, context, next) {
    if (!imports.has(specifier)) return next(specifier, context);
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(
      'export const { ' + imports.get(specifier).join(', ') + ' } = globalThis.donationAttemptFixture;'
    ) };
  }
});
const { startDonation } = await import('../../app/donate/actions.ts');
interceptor.deregister();

function reset(options = {}) {
  fixture = { rows: new Map(), sessions: new Map(), user: null, createRequests: 0, ...options };
}
function start(id, fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    campaign_id: campaignId, request_key: id, expected_donor: 'guest',
    amount_choice: '25', frequency: 'once', donation_kind: 'standard', donor_kind: 'individual', ...fields,
  })) form.set(key, value);
  return startDonation(form);
}
function storage(values = {}) {
  return {
    values,
    getItem(key) { return values[key] ?? null; },
    setItem(key, value) { values[key] = value; },
    removeItem(key) { delete values[key]; },
  };
}

test('anonymous native checkout recovers the original Stripe session after an unlinked response and restart', async () => {
  reset({ loseSave: true });
  const first = storage();
  assert.equal(keepDonationAttempt(first, scope, requestId), requestId);
  await assert.rejects(start(requestId), error => error.path.endsWith('?donation_error=unavailable'));
  assert.equal(fixture.rows.size, 1);
  assert.equal(fixture.sessions.size, 1);

  const reopened = storage(JSON.parse(JSON.stringify(first.values)));
  const resumed = keepDonationAttempt(reopened, scope, anotherId);
  assert.equal(resumed, requestId);
  fixture.loseSave = false;
  await assert.rejects(start(resumed), error => error.path === paymentUrl);
  await assert.rejects(start(resumed), error => error.path === paymentUrl);
  assert.equal(fixture.rows.size, 1);
  assert.equal(fixture.sessions.size, 1);
  assert.equal(fixture.createRequests, 2, 'repeat the same provider idempotency key only while unlinked');
  assert.deepEqual(Object.values(reopened.values), [requestId]);
});

test('changed donor or donation details cannot continue a saved checkout', async () => {
  reset({ user: { id: anotherId } });
  await assert.rejects(start(requestId), error => error.path.endsWith('?donation_error=session'));
  assert.equal(fixture.rows.size, 0);
  reset({ authError: new Error('Auth provider unavailable') });
  await assert.rejects(start(requestId), error => error.path.endsWith('?donation_error=session'));
  assert.equal(fixture.rows.size, 0);

  reset();
  await assert.rejects(start(requestId), error => error.path === paymentUrl);
  await assert.rejects(start(requestId, { amount_choice: '50' }), error => error.path.endsWith('?donation_error=retry'));
  assert.equal(fixture.rows.size, 1);
  assert.equal(fixture.createRequests, 1);
});

test('attempt checkpoints are isolated by campaign and donor, and stale cleanup is harmless', () => {
  const store = storage();
  keepDonationAttempt(store, scope, requestId);
  const otherScope = anotherId + '.' + campaignId + '.campaign';
  assert.equal(readDonationAttempt(store, otherScope), null);
  clearDonationAttempt(store, scope, anotherId);
  assert.equal(readDonationAttempt(store, scope), requestId);
  clearDonationAttempt(store, scope, requestId);
  assert.equal(readDonationAttempt(store, scope), null);
});
