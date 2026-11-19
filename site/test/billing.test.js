// Checkout and the portal for the signed-in user (task P3-14; lib/billing.js), with a stand-in Stripe.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billingSession } from '../lib/billing.js';

const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const ORIGIN = 'https://site.example';

function fakeStripe() {
  const calls = [];
  return {
    calls,
    checkout: { sessions: { create: async (p) => { calls.push(['checkout', p]); return { url: 'https://checkout.stripe.com/c/x' }; } } },
    billingPortal: { sessions: { create: async (p) => { calls.push(['portal', p]); return { url: 'https://billing.stripe.com/p/x' }; } } },
  };
}

test('checkout is for the signed-in user: their ID as client_reference_id, their customer if they have one', async () => {
  const logs = [];
  const stripe = fakeStripe();
  const fresh = await billingSession('checkout', { uid: UID, subscription: null, stripe, priceId: 'price_123', origin: ORIGIN, log: (l) => logs.push(l) });
  assert.deepEqual(fresh, { status: 200, body: { url: 'https://checkout.stripe.com/c/x' } });
  assert.deepEqual(stripe.calls[0][1], {
    mode: 'subscription', line_items: [{ price: 'price_123', quantity: 1 }], client_reference_id: UID,
    success_url: `${ORIGIN}/account?subscribed=1`, cancel_url: `${ORIGIN}/account`,
  });
  await billingSession('checkout', { uid: UID, subscription: { status: 'canceled', stripe_customer_id: 'cus_9' }, stripe, priceId: 'price_123', origin: ORIGIN, log: (l) => logs.push(l) });
  assert.equal(stripe.calls[1][1].customer, 'cus_9', 'a returning customer is reused');
  assert.equal(logs.join('\n').includes(UID) || logs.join('\n').includes('cus_9'), false, 'no ID in the log');
});

test('checkout is refused to a live subscription, and without a price or Stripe; the portal needs a customer', async () => {
  const stripe = fakeStripe();
  const base = { uid: UID, stripe, priceId: 'price_123', origin: ORIGIN, log: () => {} };
  for (const status of ['active', 'trialing', 'past_due']) {
    assert.equal((await billingSession('checkout', { ...base, subscription: { status, stripe_customer_id: 'cus_9' } })).status, 409, status);
  }
  assert.equal((await billingSession('checkout', { ...base, priceId: undefined, subscription: null })).status, 503);
  assert.equal((await billingSession('checkout', { ...base, stripe: null, subscription: null })).status, 503);
  assert.equal(stripe.calls.length, 0);
  assert.equal((await billingSession('portal', { ...base, subscription: { status: 'none', stripe_customer_id: null } })).status, 409);
  const portal = await billingSession('portal', { ...base, subscription: { status: 'active', stripe_customer_id: 'cus_9' } });
  assert.equal(portal.status, 200);
  assert.deepEqual(stripe.calls[0], ['portal', { customer: 'cus_9', return_url: `${ORIGIN}/account` }]);
});

// Task P4-05: the account page's renewal and cancellation lines. Risks: saying "Renews" for a subscription
// set to end, inventing a date, or failing the page when Stripe can't be read.
test('the plan lines say renew, cancelled or ended from Stripe, and fall back to true words if Stripe fails', async () => {
  const { planLines, planSummary } = await import('../lib/billing.js');
  const END = 1797120000; // 13 December 2026, 00:00 UTC
  const row = { status: 'active', stripe_subscription_id: 'sub_1', current_period_end: new Date(END * 1000) };
  const stripeWith = (s) => ({ subscriptions: { retrieve: async (id) => { assert.equal(id, 'sub_1'); return { items: { data: [{ current_period_end: END }] }, ...s }; } } });
  const lines = async (r, stripe) => planLines(await planSummary(r, { stripe, log: () => {} }));
  assert.deepEqual(await lines(row, stripeWith({ cancel_at_period_end: false, cancel_at: null })), [{ label: 'Renews on', value: '13 December 2026' }]);
  assert.deepEqual(await lines(row, stripeWith({ cancel_at_period_end: true, cancel_at: null })),
    [{ label: 'Cancellation', value: 'Cancelled. Bluff works until 13 December 2026, and you won’t be charged again.' }]);
  assert.deepEqual(await lines(row, stripeWith({ cancel_at_period_end: false, cancel_at: END - 86400 })),
    [{ label: 'Cancellation', value: 'Cancelled. Bluff works until 12 December 2026, and you won’t be charged again.' }], 'a set cancel date wins');
  assert.deepEqual(await lines({ ...row, status: 'canceled' }, stripeWith({})), [{ label: 'Ended', value: '13 December 2026' }]);
  const logs = [];
  const failing = { subscriptions: { retrieve: async () => { throw new TypeError('no permission'); } } };
  assert.deepEqual(planLines(await planSummary(row, { stripe: failing, log: (l) => logs.push(l) })), [{ label: 'Current period ends', value: '13 December 2026' }]);
  assert.deepEqual(logs, ['account: plan read failed: TypeError'], 'no ID in the log');
  assert.deepEqual(await lines(row, null), [{ label: 'Current period ends', value: '13 December 2026' }], 'billing off: the stored date');
  assert.deepEqual(await lines({ status: 'none' }, stripeWith({})), [], 'no subscription: no date');
  assert.deepEqual(await lines({ ...row, current_period_end: null }, null), [], 'no date known: nothing said');
});
