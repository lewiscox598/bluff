// Live test for the API's sign-in (task P3-14). Run against bluff_test only, through
// `bash infra/db.sh test bluff_test`, never in the offline `npm test`. A user named as a verified token names
// one ('entra:<oid>') goes through the API's own lookup (signInUser, as bluff_app) and entitlement check;
// the subscription is made active with the billing role, as Stripe's webhook would. The user is deleted after.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { appPool, client, isEntitled, signInUser, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const pool = appPool();
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
const SUBJECT = `entra:${crypto.randomUUID()}`; // the subject token.js gives for a token's oid
let id = null;

before(async () => { await app.connect(); await billing.connect(); });
after(async () => {
  if (id) await withUser(app, id, (db) => db.query('DELETE FROM users WHERE id = $1', [id]));
  await app.end();
  await billing.end();
  await pool.end();
});

test('a signed-in user is found by entra:<oid>, and is entitled only once billing makes them active', async () => {
  id = await signInUser(pool, SUBJECT);
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(await signInUser(pool, SUBJECT), id, 'the same user on the next connection');
  assert.equal(await isEntitled(pool, id), false, 'a new user has no subscription');
  await billing.query("UPDATE subscriptions SET status = 'active', updated_at = now() WHERE user_id = $1", [id]);
  assert.equal(await isEntitled(pool, id), true);
  await billing.query("UPDATE subscriptions SET status = 'canceled', updated_at = now() WHERE user_id = $1", [id]);
  assert.equal(await isEntitled(pool, id), false, 'cancelled is not entitled');
});
