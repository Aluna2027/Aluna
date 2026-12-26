import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const checkoutId = '11111111-2222-3333-4444-555555555555';
const campaignId = '22222222-2222-3333-4444-555555555555';
const ownerId = '33333333-2222-3333-4444-555555555555';
const sessionId = 'cs_test_syntheticcheckout';
const sessionUrl = 'https://checkout.stripe.com/synthetic-checkout';
const unavailable = '/donations?checkout_error=unavailable';
let fixture;

function query(table) {
  const filters = {};
  return {
    select() { return this; },
    is(name, value) { filters[name] = value; return this; },
    eq(name, value) { filters[name] = value; return this; },
    async maybeSingle() {
      if (table === 'donation_checkouts') {
        assert.equal(filters.id, checkoutId);
        assert.equal(filters.status, 'checkout');
        return { data: filters.donor_user_id === ownerId ? { id: checkoutId, campaign_id: campaignId, stripe_session_id: sessionId } : null };
      }
      assert.equal(table, 'fundraising_campaigns');
      assert.deepEqual(filters, { id: campaignId, removed_at: null, archived_at: null });
      return { data: fixture.openCampaign ? { id: campaignId } : null };
    },
  };
}

globalThis.checkoutRecoveryFixture = {
  redirect(path) { throw Object.assign(new Error('redirect'), { path }); },
  async createClient() { return { auth: { getUser: async () => ({ data: { user: fixture.user } }) } }; },
  paymentAdmin() { return { from: query }; },
  siteOrigin() { assert.fail('Recovery requires no new checkout URL'); },
  stripeServer() {
    return { checkout: { sessions: {
      async retrieve(id) {
        assert.equal(id, sessionId);
        fixture.reads++;
        return fixture.session;
      },
      create() { assert.fail('Recovery created a checkout'); },
    } } };
  },
};

const imports = new Map([
  ['next/navigation', ['redirect']],
  ['@/lib/supabase/server', ['createClient']],
  ['@/lib/payments', ['paymentAdmin', 'siteOrigin', 'stripeServer']],
]);
const interceptor = registerHooks({
  resolve(specifier, context, next) {
    if (!imports.has(specifier)) return next(specifier, context);
    const exports = imports.get(specifier).join(', ');
    const source = 'export const { ' + exports + ' } = globalThis.checkoutRecoveryFixture;';
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(source) };
  }
});
const { resumeDonation } = await import('../../app/(app)/donations/actions.ts');
interceptor.deregister();

function attempt(options = {}) {
  fixture = {
    user: { id: ownerId },
    openCampaign: true,
    reads: 0,
    session: {
      id: sessionId, client_reference_id: checkoutId, metadata: { checkout_id: checkoutId },
      url: sessionUrl, status: 'open', payment_status: 'unpaid', ...options.session,
    },
    ...Object.fromEntries(Object.entries(options).filter(([key]) => key !== 'session')),
  };
  const data = new FormData();
  data.set('checkout_id', checkoutId);
  return resumeDonation(data);
}

test('resuming a known open checkout uses its original provider session', async () => {
  await assert.rejects(attempt(), error => error.path === sessionUrl);
  assert.equal(fixture.reads, 1);
});

test('paid checkout recovery opens confirmation rather than checkout', async () => {
  await assert.rejects(attempt({ session: { status: 'complete', payment_status: 'paid' } }),
    error => error.path === '/donate/thank-you?session_id=' + sessionId);
});

test('another user cannot retrieve the checkout provider session', async () => {
  await assert.rejects(attempt({ user: { id: 'other' } }), error => error.path === unavailable);
  assert.equal(fixture.reads, 0);
});

test('expired, mismatched and archived checkout records do not open payment', async () => {
  await assert.rejects(attempt({ session: { status: 'expired' } }), error => error.path === unavailable);
  await assert.rejects(attempt({ session: { client_reference_id: 'other' } }), error => error.path === unavailable);
  await assert.rejects(attempt({ openCampaign: false }), error => error.path === unavailable);
});
