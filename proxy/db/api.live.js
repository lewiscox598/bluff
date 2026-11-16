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

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const PASS = 'live-test-pass-not-the-real-one';
const pool = appPool();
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
