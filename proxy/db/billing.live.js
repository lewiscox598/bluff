// Live tests of the webhook's database writes (plan task 8; security items 2 and 3). They run against
// bluff_test only, through `bash infra/db.sh test bluff_test`, never in the offline `npm test`.
// User A is created as bluff_app with a random ID and deleted afterwards, which cascades to its
// subscription row, so bluff_test is left as it was. The only rows left are the stripe_events records, with
// IDs random per run (billing cannot delete them), as in rls.live.js. Customer and subscription IDs are
// random per run too, and each user's are its own.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { billingPool, createBillingStore } from './billing.js';
import { appPool, billingPeriod, client, isEntitled, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const A = crypto.randomUUID();
const run = crypto.randomUUID().slice(0, 8);
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const pool = billingPool();
const appUsers = appPool();
const store = createBillingStore(pool);
const evt = (name, type = 'customer.subscription.updated') => ({ id: `evt_live_${run}_${name}`, type });
const fields = (status, subscriptionId = `sub_live_${run}`, customerId = `cus_live_${run}`) => ({
  status, customerId, subscriptionId,
  periodStart: new Date('2026-11-15T14:30:00Z'), periodEnd: new Date('2026-12-15T14:30:00Z'),
});

before(async () => {
  await app.connect();
  await withUser(app, A, (db) => db.query('INSERT INTO users (id, external_id) VALUES ($1, $2)', [A, `live-test-${A}`]));
});

after(async () => {
  await withUser(app, A, (db) => db.query('DELETE FROM users WHERE id = $1', [A])).catch(() => {});
  await app.end();
  await pool.end();
  await appUsers.end();
});

test('checkout links a new subscription row as billing; replaying the event changes nothing', async () => {
  const linked = evt('link', 'checkout.session.completed');
  assert.equal(await store.apply(linked, { kind: 'link', userId: A, fields: fields('active') }), 'linked, status active');
  assert.equal(await isEntitled(appUsers, A), true);
  assert.equal(await billingPeriod(appUsers, A), '2026-11-15'); // the usage period follows Stripe's
  // The same event again, even carrying a different state, is refused by its ID and changes nothing.
  assert.equal(await store.apply(linked, { kind: 'link', userId: A, fields: fields('canceled') }), 'duplicate, already processed');
  assert.equal(await isEntitled(appUsers, A), true);
});

test('subscription events update by subscription ID; cancelling ends entitlement', async () => {
  assert.equal(await store.apply(evt('cancel'), { kind: 'update', fields: fields('canceled') }), 'updated, status canceled');
  assert.equal(await isEntitled(appUsers, A), false);
  // Another subscription ID of the same customer does not match a row already linked to a subscription.
  assert.equal(await store.apply(evt('other'), { kind: 'update', fields: fields('active', `sub_live_${run}_unknown`) }), 'ignored: no matching subscription');
  assert.equal(await isEntitled(appUsers, A), false);
  // Stripe's own two extra statuses are accepted and not entitled.
  assert.equal(await store.apply(evt('paused'), { kind: 'update', fields: fields('paused') }), 'updated, status paused');
  assert.equal(await isEntitled(appUsers, A), false);
});

test('checkout for a user that does not exist, or with another user\'s customer, is recorded and ignored; bluff_app still cannot write subscriptions', async () => {
  const ghost = crypto.randomUUID();
  const unknown = evt('ghost', 'checkout.session.completed');
  // Its own customer and subscription IDs: reusing A's customer would hit the unique constraint first,
  // which PostgreSQL checks before the foreign key (see db/billing.js).
  assert.equal(await store.apply(unknown, { kind: 'link', userId: ghost, fields: fields('active', `sub_live_${run}_ghost`, `cus_live_${run}_ghost`) }), 'ignored: unknown user');
  assert.equal(await store.apply(unknown, null), 'duplicate, already processed'); // it was recorded
  // A checkout naming A's customer for anyone else is refused by the unique constraint, and A is untouched.
  const stolen = evt('stolen', 'checkout.session.completed');
  assert.equal(await store.apply(stolen, { kind: 'link', userId: ghost, fields: fields('active', `sub_live_${run}_stolen`) }), 'ignored: customer or subscription belongs to another user');
  assert.equal(await isEntitled(appUsers, A), false); // still paused, from the test above
  for (const sql of ["INSERT INTO subscriptions (user_id, status) VALUES ($1, 'active')", "UPDATE subscriptions SET status = 'active' WHERE user_id = $1"]) {
    await assert.rejects(withUser(app, A, (db) => db.query(sql, [A])), /permission denied/, sql);
  }
});
