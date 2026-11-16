// Offline tests for Stripe test-mode billing (plan task 8; security item 3). The webhook signatures are real
// (Stripe's own signing helper with a made-up secret); Stripe's API and the database are fakes.
// What only the database can show (a replay changes nothing, an unknown user is ignored, the grants) is in
// db/billing.live.js.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { EXTENSION_ORIGIN, TEST_USER_ID, createApi, createRateLimiter } from './api.js';
import { createBilling } from './billing.js';
import { processEvent, subscriptionFields } from './stripe-events.js';

const PASS = 'e'.repeat(64);
const SECRET = 'whsec_made_up_for_tests_only';
const real = new Stripe('rk_test_made_up', { apiVersion: '2026-10-28.endive' });
const logs = [];
const calls = { checkout: [], portal: [], retrieve: [], applied: [] };
let customer = null;
let current = {}; // Stripe's current subscriptions, by ID

const subscription = (id, status, start = 1_763_000_000) => ({
  id, status, customer: 'cus_1', items: { data: [{ current_period_start: start, current_period_end: start + 2_592_000 }] },
});
const stripe = {
  webhooks: real.webhooks,
  checkout: { sessions: { create: async (params) => { calls.checkout.push(params); return { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }; } } },
  billingPortal: { sessions: { create: async (params) => { calls.portal.push(params); return { url: 'https://billing.stripe.com/p/session/1' }; } } },
  subscriptions: { retrieve: async (id) => { calls.retrieve.push(id); return current[id]; } },
};
// A store with the database's replay rule: the second event with the same ID changes nothing.
const seen = new Set();
const store = { apply: async (event, change) => {
  if (seen.has(event.id)) return 'duplicate, already processed';
  seen.add(event.id);
  calls.applied.push([event.id, change]);
  return change ? `${change.kind}, status ${change.fields.status}` : 'recorded, no change';
} };

let server;
let base;
before(async () => {
  const limiter = createRateLimiter({ max: 3 });
  server = createApi({
    testPass: PASS, isEntitled: async () => true, usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: { has: async () => true, record: async () => {} },
    startSession: () => ({ onAudio() {}, onText() {}, close() {} }), log: () => {}, limiter,
    http: createBilling({
      stripe, webhookSecret: SECRET, priceId: 'price_test_1', publicUrl: 'https://api.example', testPass: PASS, limiter,
      store, customerId: async () => customer, log: (line) => logs.push(line),
    }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, { pass, origin = EXTENSION_ORIGIN, method = 'POST' } = {}) => fetch(base + path, {
  method, headers: { ...(origin ? { Origin: origin } : {}), ...(pass ? { Authorization: `Bearer ${pass}` } : {}) },
});
const signed = (event, secret = SECRET) => {
  const payload = JSON.stringify(event);
  return fetch(`${base}/stripe/webhook`, { method: 'POST', body: payload, headers: { 'Stripe-Signature': real.webhooks.generateTestHeaderString({ payload, secret }), 'Content-Type': 'application/json' } });
};
const event = (id, type, object, extra = {}) => ({ id, object: 'event', type, livemode: false, created: 1_763_000_000, data: { object }, ...extra });

test('the billing routes refuse without the right pass, from another origin, or too often; with it they return only a Stripe URL', async () => {
  const refusals = [
    ['no pass', await post('/billing/checkout'), 401],
    ['another origin', await post('/billing/checkout', { pass: PASS, origin: 'https://evil.example' }), 403],
    ['no origin', await post('/billing/checkout', { pass: PASS, origin: null }), 403],
    ['GET', await post('/billing/checkout', { pass: PASS, method: 'GET' }), 405],
  ];
  for (const [name, response, status] of refusals) assert.equal(response.status, status, name);
  assert.deepEqual(calls.checkout, []);

  // The preflight allows only the extension's origin and the Authorization header.
  const preflight = await post('/billing/checkout', { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), EXTENSION_ORIGIN);
  assert.equal(preflight.headers.get('access-control-allow-headers'), 'Authorization');

  // Checkout: the test user, the configured price, no customer yet; then the existing customer is reused.
  const first = await post('/billing/checkout', { pass: PASS });
  assert.deepEqual(await first.json(), { url: 'https://checkout.stripe.com/c/pay/cs_1' });
  assert.equal(first.headers.get('access-control-allow-origin'), EXTENSION_ORIGIN);
  assert.deepEqual(calls.checkout[0], { mode: 'subscription', line_items: [{ price: 'price_test_1', quantity: 1 }], client_reference_id: TEST_USER_ID,
    success_url: 'https://api.example/billing/done', cancel_url: 'https://api.example/billing/done' });
  assert.equal((await post('/billing/portal', { pass: PASS })).status, 409); // no customer yet
  customer = 'cus_1';
  await post('/billing/checkout', { pass: PASS });
  assert.equal(calls.checkout[1].customer, 'cus_1');
  assert.deepEqual(await (await post('/billing/portal', { pass: PASS })).json(), { url: 'https://billing.stripe.com/p/session/1' });
  assert.deepEqual(calls.portal, [{ customer: 'cus_1', return_url: 'https://api.example/billing/done' }]);

  // Wrong passes count against the address like the websocket's (3 here; the no-pass request above was the
  // first), then even the right pass is refused.
  const codes = [];
  for (const pass of ['x', 'y', 'z', PASS]) codes.push((await post('/billing/portal', { pass })).status);
  assert.deepEqual(codes, [401, 429, 429, 429]);

  const done = await fetch(`${base}/billing/done`);
  assert.equal(done.status, 200);
  assert.match(await done.text(), /You can close this tab/);
});

test('the webhook refuses a missing or bad signature, and a replayed event is processed once', async () => {
  const object = { id: 'sub_1', object: 'subscription' };
  current.sub_1 = subscription('sub_1', 'active');
  const unsigned = await fetch(`${base}/stripe/webhook`, { method: 'POST', body: JSON.stringify(event('evt_unsigned', 'customer.subscription.updated', object)) });
  const forged = await signed(event('evt_forged', 'customer.subscription.updated', object), 'whsec_someone_else');
  const tampered = await (async () => {
    const payload = JSON.stringify(event('evt_t', 'customer.subscription.updated', object));
    const header = real.webhooks.generateTestHeaderString({ payload, secret: SECRET });
    return fetch(`${base}/stripe/webhook`, { method: 'POST', body: payload.replace('evt_t', 'evt_u'), headers: { 'Stripe-Signature': header } });
  })();
  const stale = await (async () => {
    const payload = JSON.stringify(event('evt_old', 'customer.subscription.updated', object));
    const header = real.webhooks.generateTestHeaderString({ payload, secret: SECRET, timestamp: Math.floor(Date.now() / 1000) - 3600 });
    return fetch(`${base}/stripe/webhook`, { method: 'POST', body: payload, headers: { 'Stripe-Signature': header } });
  })();
  assert.deepEqual([unsigned.status, forged.status, tampered.status, stale.status], [400, 400, 400, 400]);
  assert.deepEqual(calls.applied, []);

  const once = event('evt_once', 'customer.subscription.updated', object);
  assert.deepEqual([(await signed(once)).status, (await signed(once)).status], [200, 200]);
  assert.deepEqual(calls.applied.map(([id]) => id), ['evt_once']);
  assert.ok(logs.includes('stripe webhook evt_once customer.subscription.updated: duplicate, already processed'));
});

test('Stripe\'s current subscription decides, so a late or out-of-order event cannot re-entitle', async () => {
  const applied = [];
  const fakeStore = { apply: async (e, change) => { applied.push(change); return 'ok'; } };
  // Stripe now says canceled; an `updated` event that was sent earlier, while it was active, arrives last.
  const latest = { sub_2: subscription('sub_2', 'canceled') };
  const retrieveSubscription = async (id) => latest[id];
  await processEvent(event('evt_del', 'customer.subscription.deleted', { id: 'sub_2', status: 'canceled' }), { retrieveSubscription, store: fakeStore });
  await processEvent(event('evt_late', 'customer.subscription.updated', { id: 'sub_2', status: 'active' }, { created: 1 }), { retrieveSubscription, store: fakeStore });
  assert.deepEqual(applied.map((c) => [c.kind, c.fields.status]), [['update', 'canceled'], ['update', 'canceled']]);

  // Checkout links the client_reference_id's user with Stripe's state of the new subscription.
  latest.sub_3 = subscription('sub_3', 'active', 1_763_100_000);
  await processEvent(event('evt_cs', 'checkout.session.completed', { mode: 'subscription', subscription: 'sub_3', customer: 'cus_1', client_reference_id: TEST_USER_ID }), { retrieveSubscription, store: fakeStore });
  assert.deepEqual(applied.at(-1), { kind: 'link', userId: TEST_USER_ID, fields: {
    status: 'active', customerId: 'cus_1', subscriptionId: 'sub_3', periodStart: new Date(1_763_100_000_000), periodEnd: new Date((1_763_100_000 + 2_592_000) * 1000) } });
});

test('events that must not change anything: a bad client_reference_id, live mode, other types, unknown statuses', async () => {
  const applied = [];
  const retrieved = [];
  const deps = { retrieveSubscription: async (id) => { retrieved.push(id); return subscription(id, 'active'); }, store: { apply: async (e, change) => { applied.push(change); return change ? 'changed' : 'recorded, no change'; } } };
  const outcomes = [];
  for (const reference of [undefined, 'not-a-uuid', "x'; DROP TABLE users; --"]) {
    outcomes.push(await processEvent(event(`evt_ref_${reference}`, 'checkout.session.completed', { mode: 'subscription', subscription: 'sub_9', client_reference_id: reference }), deps));
  }
  outcomes.push(await processEvent(event('evt_pay', 'checkout.session.completed', { mode: 'payment', client_reference_id: TEST_USER_ID }), deps));
  outcomes.push(await processEvent(event('evt_live', 'customer.subscription.updated', { id: 'sub_9' }, { livemode: true }), deps));
  outcomes.push(await processEvent(event('evt_other', 'invoice.paid', { id: 'in_1' }), deps));
  assert.deepEqual(outcomes, ['recorded, no change', 'recorded, no change', 'recorded, no change', 'recorded, no change', 'ignored: live mode', 'ignored: not a handled type']);
  assert.deepEqual(applied, [null, null, null, null]);
  assert.deepEqual(retrieved, []);
  assert.equal(subscriptionFields({ ...subscription('sub_x', 'some_future_status'), items: { data: [] } }).status, 'none');
  assert.equal(subscriptionFields({ ...subscription('sub_x', 'active'), items: { data: [] } }).periodStart, null);
});

test('billing logs hold event IDs, types and outcomes only: no pass, key, secret, signature or URL', () => {
  assert.ok(logs.length >= 4, 'nothing was logged');
  for (const line of logs) {
    assert.doesNotMatch(line, new RegExp(`${PASS}|whsec_|rk_test_|t=\\d+,v1=|https?://`), line);
    assert.match(line, /^(billing: (checkout|portal) session created for the test user|stripe webhook( evt_\w+ [a-z_.]+: .+|: refused, bad signature))$/, line);
  }
});

test('with billing off, the webhook and the billing routes answer 503, not the plain-HTTP 426', async () => {
  const limiter = createRateLimiter({ max: 3 });
  const off = createApi({
    testPass: PASS, isEntitled: async () => true, usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: { has: async () => true, record: async () => {} },
    startSession: () => ({ onAudio() {}, onText() {}, close() {} }), log: () => {}, limiter,
    http: createBilling({ stripe: null, webhookSecret: null, priceId: 'price_test_1', publicUrl: 'https://api.example', testPass: PASS, limiter, store: null, customerId: async () => null, log: () => {} }),
  });
  await new Promise((resolve) => off.listen(0, '127.0.0.1', resolve));
  const offBase = `http://127.0.0.1:${off.address().port}`;
  const webhook = await fetch(`${offBase}/stripe/webhook`, { method: 'POST', body: '{}', headers: { 'Stripe-Signature': 't=1,v1=x' } });
  const checkout = await fetch(`${offBase}/billing/checkout`, { method: 'POST', headers: { Origin: EXTENSION_ORIGIN, Authorization: `Bearer ${PASS}` } });
  const portal = await fetch(`${offBase}/billing/portal`, { method: 'POST', headers: { Origin: EXTENSION_ORIGIN, Authorization: `Bearer ${PASS}` } });
  const other = await fetch(`${offBase}/elsewhere`);
  off.close();
  assert.deepEqual([webhook.status, checkout.status, portal.status, other.status], [503, 503, 503, 426]);
  assert.deepEqual(await webhook.json(), { error: 'billing not configured' });
});
