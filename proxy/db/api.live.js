// Live API test (plan tasks 5 and 6): the real entitlement check and usage read, as bluff_app against bluff_test, behind the
// real front door. Scribe and Claude are replaced by a fake session. Run only through
// `bash infra/db.sh test bluff_test`, never in the offline `npm test`.
// The test user's subscription is switched with the billing role, as Stripe's webhook will, and put back.
// Consent (task 11) is the real table: when the API asks, the client accepts, as the popup's "I understand"
// does. bluff_app cannot delete consents, so the test user's row for the current version stays in bluff_test.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { EXTENSION_ORIGIN, TEST_USER_ID, createApi } from '../api.js';
import { CONSENT_VERSION } from '../consent-version.js';
import { addSeconds, appPool, client, hasConsent, isEntitled, recordConsent, secondsUsed } from './connect.js';
import Stripe from 'stripe';
import { createBilling } from '../billing.js';
import { billingPool, createBillingStore } from './billing.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const PASS = 'live-test-pass-not-the-real-one';
const pool = appPool();
const billingWrites = billingPool();
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
let started = 0;
let original;
let server;
let url;

const setStatus = (status) => billing.query('UPDATE subscriptions SET status = $1, updated_at = now() WHERE user_id = $2', [status, TEST_USER_ID]);

before(async () => {
  await billing.connect();
  original = (await billing.query('SELECT status FROM subscriptions WHERE user_id = $1', [TEST_USER_ID])).rows[0].status;
  server = createApi({
    testPass: PASS,
    isEntitled: (userId) => isEntitled(pool, userId),
    usage: {
      secondsUsed: (userId, period) => secondsUsed(pool, userId, period),
      add: (userId, period, seconds) => addSeconds(pool, userId, period, seconds),
    },
    consent: {
      has: (userId, version) => hasConsent(pool, userId, version),
      record: (userId, version) => recordConsent(pool, userId, version),
    },
    startSession: () => { started += 1; return { onAudio() {}, onText() {}, close() {} }; },
    // The real billing routes, with the real Stripe library's signature check (no request reaches Stripe:
    // nothing here is signed with this made-up secret, so every webhook is refused before any call).
    http: createBilling({
      stripe: new Stripe('sk_test_offline_only', { apiVersion: '2026-10-28.endive' }), webhookSecret: 'whsec_offline_only', priceId: 'price_offline_only',
      publicUrl: 'http://127.0.0.1', testPass: PASS, limiter: { blocked: () => false, fail() {} }, store: createBillingStore(billingWrites),
      customerId: async () => null, log: () => {},
    }),
    log: () => {},
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await setStatus(original);
  server.close();
  await billing.end();
  await pool.end();
  await billingWrites.end();
});

function connect() {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { origin: EXTENSION_ORIGIN });
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', pass: PASS })));
    ws.on('message', (data) => {
      const message = JSON.parse(String(data));
      if (message.type !== 'ready') return;
      if (!message.consent.recorded) return ws.send(JSON.stringify({ type: 'consent', version: CONSENT_VERSION }));
      ws.close(1000);
      resolve('ready');
    });
    ws.on('close', (code) => resolve(code));
    ws.on('error', () => {});
  });
}

test('the test user is refused without an active subscription and streams with one', async () => {
  const outcomes = [];
  for (const status of ['none', 'canceled', 'past_due', 'trialing', 'active']) {
    await setStatus(status);
    outcomes.push([status, await connect()]);
  }
  assert.deepEqual(outcomes, [['none', 4402], ['canceled', 4402], ['past_due', 4402], ['trialing', 'ready'], ['active', 'ready']]);
  assert.equal(started, 2);
});

test('the success URL and a forged "paid" webhook leave entitlement unchanged (security item 3, task P3-12s gap H)', async () => {
  await setStatus('none');
  const base = url.replace('ws://', 'http://');
  const done = await fetch(`${base}/billing/done?session_id=cs_test_forged&status=complete&payment_status=paid`);
  assert.equal(done.status, 200);
  const forged = JSON.stringify({ id: 'evt_forged', type: 'checkout.session.completed', livemode: false,
    data: { object: { mode: 'subscription', client_reference_id: TEST_USER_ID, subscription: 'sub_forged', payment_status: 'paid', status: 'complete' } } });
  for (const headers of [{}, { 'Stripe-Signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` }]) {
    const hook = await fetch(`${base}/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: forged });
    assert.equal(hook.status, 400, 'an unsigned or wrongly signed "paid" event is refused');
  }
  assert.equal(await isEntitled(pool, TEST_USER_ID), false);
  assert.equal((await billing.query('SELECT status FROM subscriptions WHERE user_id = $1', [TEST_USER_ID])).rows[0].status, 'none');
  assert.equal(await connect(), 4402, 'still refused for listening');
});
