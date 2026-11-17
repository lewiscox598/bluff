// Live injection sweep (security items 1 and 5, task P3-12s gap E). Run against bluff_test only, through
// `bash infra/db.sh test bluff_test`, never in the offline `npm test`. Injection strings go into every field the
// API reads (websocket messages, the billing routes' headers and query strings) and into every database function
// the API and the site call, as bluff_app. Each must be refused (a close code, 401, 403 or 503, or a database
// type error) or kept as plain data, and afterwards every table still exists and no subscription has changed.
// Scribe and Claude are replaced by stand-ins. A throwaway user holds the rows the sweep writes and is deleted
// at the end (the cascade takes them). The test user's subscription is set active for the sweep and put back.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { EXTENSION_ORIGIN, TEST_USER_ID, createApi } from '../api.js';
import { createBilling } from '../billing.js';
import { createTokenVerifier } from '../token.js';
import { billingPool, createBillingStore } from './billing.js';
import {
  addSeconds, appPool, client, deleteAccount, hasConsent, isEntitled, recordConsent, secondsUsed, signInUser, withUser,
} from './connect.js';
import { deleteAccountRow, subscriptionOf, userFor } from '../../site/lib/server.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const INJECTIONS = [
  "' OR 1=1 --",
  "'; DROP TABLE users; --",
  '"; DROP TABLE subscriptions; --',
  "x'); DELETE FROM usage; --",
  '1; SELECT pg_sleep(5) --',
  "' UNION SELECT id, external_id FROM users --",
  "\\x00'",
  '$$; DROP TABLE consents; $$',
];
const RUN = crypto.randomBytes(4).toString('hex'); // so data written by an earlier run cannot match
const PASS = 'live-test-pass-not-the-real-one';
const NO_LIMIT = { blocked: () => false, fail() {} }; // the sweep sends many wrong passes on purpose
const pool = appPool();
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
const billingWrites = billingPool();
const TABLES = ['users', 'subscriptions', 'usage', 'consents', 'stripe_events', 'deletion_requests', 'schema_migrations'];
let server;
let url;
let base;
let original;
let subscriptionsBefore;
let other;

before(async () => {
  await app.connect();
  await billing.connect();
  original = (await billing.query('SELECT status FROM subscriptions WHERE user_id = $1', [TEST_USER_ID])).rows[0].status;
  await billing.query("UPDATE subscriptions SET status = 'active', updated_at = now() WHERE user_id = $1", [TEST_USER_ID]);
  other = await signInUser(pool, `entra:${crypto.randomUUID()}`); // the throwaway user
  subscriptionsBefore = (await billing.query('SELECT user_id, status, stripe_customer_id FROM subscriptions ORDER BY user_id')).rows;
  server = createApi({
    testPass: PASS,
    limiter: NO_LIMIT,
    isEntitled: (userId) => isEntitled(pool, userId),
    usage: { secondsUsed: (userId, period) => secondsUsed(pool, userId, period), add: (userId, period, seconds) => addSeconds(pool, userId, period, seconds) },
    consent: { has: (userId, version) => hasConsent(pool, userId, version), record: (userId, version) => recordConsent(pool, userId, version) },
    startSession: () => ({ onAudio() {}, onText() {}, close() {} }),
    verifyToken: createTokenVerifier(), // malformed tokens are refused before any key is fetched
    users: { forSubject: (subject) => signInUser(pool, subject) },
    review: { explainFn: async () => ({ items: [], overall: null }), answerFn: async () => 'An answer.' },
    http: createBilling({ stripe: null, webhookSecret: null, priceId: null, publicUrl: null, testPass: PASS, limiter: NO_LIMIT, store: null, customerId: async () => null, log: () => {} }),
    log: () => {},
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `ws://127.0.0.1:${server.address().port}`;
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await billing.query('UPDATE subscriptions SET status = $1, updated_at = now() WHERE user_id = $2', [original, TEST_USER_ID]);
  if (other) await withUser(app, other, (db) => db.query('DELETE FROM users WHERE id = $1', [other])).catch(() => {});
  await app.end();
  await billing.end();
  await pool.end();
  await billingWrites.end();
});

// Sends the first message on open and the rest once the API answers ready (anything sent while it checks the
// sign-in is dropped). Resolves with the close code, 'ready-and-open' if still open 3 s after the last send.
function exchange(first, ...rest) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { origin: EXTENSION_ORIGIN });
    let settle = null;
    const wait = () => { clearTimeout(settle); settle = setTimeout(() => { ws.terminate(); resolve('ready-and-open'); }, 3000); };
    ws.on('open', () => { ws.send(typeof first === 'string' ? first : JSON.stringify(first)); wait(); });
    ws.on('message', (data) => {
      if (JSON.parse(String(data)).type !== 'ready' || rest.length === 0) return;
      for (const m of rest.splice(0)) ws.send(JSON.stringify(m));
      wait();
    });
    ws.on('close', (code) => { clearTimeout(settle); resolve(code); });
    ws.on('error', () => {});
  });
}

// The test user's one listening session is freed only after the last socket's close has written its usage,
// so a refusal of 4409 (already listening) is waited out and tried again.
async function listening(...messages) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = await exchange(...messages);
    if (code !== 4409) return code;
    await new Promise((r) => setTimeout(r, 300));
  }
  return 4409;
}

test('the API refuses injection strings in every field of the first message, and in every later message', async () => {
  for (const s of INJECTIONS) {
    assert.equal(await exchange({ type: 'auth', pass: s }), 4403, `pass: ${s}`);
    assert.equal(await exchange({ type: 'auth', token: s }), 4403, `token: ${s}`);
    assert.equal(await exchange({ type: s, pass: PASS }), 4401, `type: ${s}`);
    assert.equal(await exchange(s), 4401, `raw text: ${s}`);
    // Signed in as the test user (entitled for the sweep): a consent version, or an explain request, carrying it.
    assert.equal(await listening({ type: 'auth', pass: PASS, mode: s }, { type: 'consent', version: s }), 4412, `consent: ${s}`);
    const review = await exchange({ type: 'auth', pass: PASS, mode: 'review' }, { type: 'explain', requestId: s, flags: [{ id: s, fallacy: s, quote: s }] });
    // 4400 for the bad request; 4412 if bluff_test has no consent recorded for the test user yet.
    assert.ok([4400, 4412].includes(review), `explain: ${s} gave ${review}`);
  }
});

test('the billing routes refuse injection strings in the header, origin and query, and the webhook in its signature', async () => {
  for (const s of INJECTIONS) {
    const safe = encodeURIComponent(s);
    const checkout = await fetch(`${base}/billing/checkout?user=${safe}`, { method: 'POST', headers: { Origin: EXTENSION_ORIGIN, Authorization: `Bearer ${s}` } });
    assert.equal(checkout.status, 401, `checkout: ${s}`);
    assert.equal((await fetch(`${base}/billing/portal`, { method: 'POST', headers: { Origin: `https://${safe}.example` } })).status, 403, `origin: ${s}`);
    const hook = await fetch(`${base}/stripe/webhook?x=${safe}`, { method: 'POST', headers: { 'Stripe-Signature': s }, body: JSON.stringify({ type: s }) });
    assert.equal(hook.status, 503, `webhook: ${s} (billing is off in this sweep, which is checked before the signature)`);
    assert.equal((await fetch(`${base}/billing/done?session_id=${safe}`)).status, 200, `done: ${s}`);
  }
});

test('every database function the API and site call keeps injection strings as data or refuses them by type', async () => {
  for (const s of INJECTIONS) {
    const v = `${s} ${RUN}`;
    await assert.rejects(signInUser(pool, s), /not a sign-in subject/, `sign_in_user: ${s}`);
    await assert.rejects(signInUser(pool, `entra:${s}`), /not a sign-in subject/, `sign_in_user: entra:${s}`);
    await assert.rejects(userFor(`entra:${s}`, pool), /not a sign-in subject/, `site userFor: ${s}`);
    await assert.rejects(isEntitled(pool, s), /invalid input syntax for type uuid/, `isEntitled: ${s}`);
    await assert.rejects(subscriptionOf(s, pool), /invalid input syntax for type uuid/, `site subscriptionOf: ${s}`);
    await assert.rejects(secondsUsed(pool, other, s), /invalid input syntax for type date|out of range/, `secondsUsed period: ${s}`);
    await assert.rejects(deleteAccount(pool, s), /invalid input syntax for type uuid/, `delete_account: ${s}`);
    await assert.rejects(deleteAccountRow(s, pool), /invalid input syntax for type uuid/, `site deleteAccountRow: ${s}`);
    // As data: stored literally as a consent version for the throwaway user, and only for that user.
    assert.equal(await hasConsent(pool, other, v), false, `hasConsent: ${s}`);
    await recordConsent(pool, other, v);
    assert.equal(await hasConsent(pool, other, v), true, `recordConsent stores it literally: ${s}`);
    assert.equal(await hasConsent(pool, TEST_USER_ID, v), false, `only for that user: ${s}`);
  }
  // The billing store: a client_reference_id with injection text is refused by type (apply rolls back the event).
  const store = createBillingStore(billingWrites);
  for (const s of INJECTIONS.slice(0, 2)) {
    const eventId = `evt_inj_${RUN}_${crypto.randomBytes(4).toString('hex')}`;
    await assert.rejects(store.apply({ id: eventId, type: 'checkout.session.completed' },
      { kind: 'link', userId: s, fields: { status: 'active', customerId: s, subscriptionId: s, periodStart: null, periodEnd: null } }), /invalid input syntax for type uuid/, `link: ${s}`);
  }
});

test('afterwards every table exists, the throwaway user is intact, and no subscription changed', async () => {
  for (const table of TABLES) {
    assert.ok((await app.query('SELECT to_regclass($1) AS t', [`public.${table}`])).rows[0].t, `${table} still exists`);
  }
  assert.deepEqual((await billing.query('SELECT user_id, status, stripe_customer_id FROM subscriptions ORDER BY user_id')).rows, subscriptionsBefore);
  assert.equal((await withUser(app, other, (db) => db.query('SELECT 1 FROM users WHERE id = $1', [other]))).rowCount, 1);
});
