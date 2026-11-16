// Live tests for account deletion (task P3-10c, migration 006). Run against bluff_test only, through
// `bash infra/db.sh test bluff_test`, never in the offline `npm test`. A user made through sign_in_user, with a
// subscription, usage and a consent, is deleted with delete_account as bluff_app, as the site does.
// Left behind on bluff_test, by design: the deletion_requests row for each random subject (only the admin can
// clear it: db.sh deletion-done bluff_test <oid>) and one stripe_events record, as billing.live.js leaves.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { TEST_USER_ID } from '../api.js';
import { billingPool, createBillingStore } from './billing.js';
import { AccountDeleted, addSeconds, appPool, client, deleteAccount, isEntitled, recordConsent, signInUser, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const pool = appPool();
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
const billingWrites = billingPool();
const SUBJECT = `entra:${crypto.randomUUID()}`;
const OTHER = `entra:${crypto.randomUUID()}`;
const SUB_ID = `sub_test_${crypto.randomBytes(6).toString('hex')}`;
let id = null;
let other = null;

before(async () => { await app.connect(); await billing.connect(); });
after(async () => {
  for (const user of [id, other]) {
    if (user) await withUser(app, user, (db) => db.query('DELETE FROM users WHERE id = $1', [user])).catch(() => {});
  }
  await app.end();
  await billing.end();
  await pool.end();
  await billingWrites.end();
});

const rowsFor = async (user) => ({
  users: (await withUser(app, user, (db) => db.query('SELECT 1 FROM users WHERE id = $1', [user]))).rowCount,
  usage: (await withUser(app, user, (db) => db.query('SELECT 1 FROM usage WHERE user_id = $1', [user]))).rowCount,
  consents: (await withUser(app, user, (db) => db.query('SELECT 1 FROM consents WHERE user_id = $1', [user]))).rowCount,
  // The billing role sees every subscription row, so this one is not hidden by RLS.
  subscriptions: (await billing.query('SELECT 1 FROM subscriptions WHERE user_id = $1', [user])).rowCount,
});

test('only the signed-in user can delete their own account, and never the test user', async () => {
  id = await signInUser(pool, SUBJECT);
  other = await signInUser(pool, OTHER);
  await assert.rejects(withUser(app, id, (db) => db.query('SELECT delete_account($1)', [other])), /only the signed-in user/);
  await assert.rejects(app.query('SELECT delete_account($1)', [id]), /only the signed-in user/, 'no app.user_id set');
  await assert.rejects(withUser(app, TEST_USER_ID, (db) => db.query('SELECT delete_account($1)', [TEST_USER_ID])), /cannot be deleted here/);
  await assert.rejects(billing.query('SELECT delete_account($1)', [id]), /permission denied/, 'only bluff_app may call it');
  assert.equal((await rowsFor(other)).users, 1, 'the other user is untouched');
  const roles = await app.query("SELECT rolcanlogin, has_schema_privilege('bluff_deletion', 'public', 'CREATE') AS can_create FROM pg_roles WHERE rolname = 'bluff_deletion'");
  assert.deepEqual(roles.rows[0], { rolcanlogin: false, can_create: false });
  await assert.rejects(app.query('SELECT * FROM deletion_requests'), /permission denied/, 'bluff_app cannot read the requests');
});

test('deletion removes the user, subscription, usage and consents; sign-in is then refused; a late webhook changes nothing', async () => {
  await billing.query("UPDATE subscriptions SET status = 'active', stripe_customer_id = $2, stripe_subscription_id = $3 WHERE user_id = $1",
    [id, `cus_test_${crypto.randomBytes(6).toString('hex')}`, SUB_ID]);
  await addSeconds(pool, id, '2026-11-01', 30);
  await recordConsent(pool, id, 'draft-2026-11-16');
  assert.equal(await isEntitled(pool, id), true);
  assert.deepEqual(await rowsFor(id), { users: 1, usage: 1, consents: 1, subscriptions: 1 });

  await deleteAccount(pool, id);
  assert.deepEqual(await rowsFor(id), { users: 0, usage: 0, consents: 0, subscriptions: 0 });
  assert.equal(await isEntitled(pool, id), false);
  // The deleted account's still-valid token cannot make a new, empty account while the request is pending.
  await assert.rejects(signInUser(pool, SUBJECT), (error) => error instanceof AccountDeleted);
  assert.equal(typeof await signInUser(pool, OTHER), 'string', 'other users still sign in');

  // Stripe's customer.subscription.deleted, after the cancel, finds no row: recorded, nothing changed.
  const store = createBillingStore(billingWrites);
  const outcome = await store.apply({ id: `evt_test_${crypto.randomBytes(8).toString('hex')}`, type: 'customer.subscription.deleted' },
    { kind: 'update', fields: { subscriptionId: SUB_ID, status: 'canceled', periodStart: null, periodEnd: null, customerId: null } });
  assert.equal(outcome, 'ignored: no matching subscription');
  id = null; // already gone
});
