// Live tests for sign-in's user lookup (task P3-09b, migration 005; security items 1 and 2). Run against
// bluff_test only, through `bash infra/db.sh test bluff_test`, never in the offline `npm test`. They call
// sign_in_user as bluff_app, as the site does, and clean up the users they create.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { client, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
const SUBJECT = `entra:${crypto.randomUUID()}`;
const OTHER = `entra:${crypto.randomUUID()}`;
const made = [];

const signIn = async (subject) => (await app.query('SELECT sign_in_user($1) AS id', [subject])).rows[0].id;

before(async () => { await app.connect(); await billing.connect(); });
after(async () => {
  // Deleting a user cascades to its subscription (as the tables' owner), as account deletion will.
  for (const id of made) await withUser(app, id, (db) => db.query('DELETE FROM users WHERE id = $1', [id]));
  await app.end();
  await billing.end();
});

test('first sign-in creates the user and a subscription with status none; the next finds the same user', async () => {
  const id = await signIn(SUBJECT);
  made.push(id);
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(await signIn(SUBJECT), id, 'idempotent');
  const rows = await withUser(app, id, (db) => db.query('SELECT u.external_id, s.status FROM users u JOIN subscriptions s ON s.user_id = u.id'));
  assert.deepEqual(rows.rows, [{ external_id: SUBJECT, status: 'none' }]);
  const other = await signIn(OTHER);
  made.push(other);
  assert.notEqual(other, id);
});

test('a malformed subject is refused, and bluff_app still sees only its own user', async () => {
  for (const bad of ['', 'entra:not-a-uuid', 'test-pass', `entra:${crypto.randomUUID()}; DROP TABLE users`, `sub:${crypto.randomUUID()}`]) {
    await assert.rejects(signIn(bad), /not a sign-in subject/, bad);
  }
  await assert.rejects(app.query('SELECT sign_in_user(NULL)'), /not a sign-in subject/);
  const id = made[0];
  const seen = await withUser(app, id, (db) => db.query('SELECT id FROM users'));
  assert.deepEqual(seen.rows.map((r) => r.id), [id], 'RLS still limits bluff_app to its own row');
  const subs = await withUser(app, id, (db) => db.query('SELECT user_id FROM subscriptions'));
  assert.deepEqual(subs.rows.map((r) => r.user_id), [id]);
});

test('bluff_app still cannot create a subscription itself, and only bluff_app may call the function', async () => {
  const id = crypto.randomUUID();
  await assert.rejects(withUser(app, id, (db) => db.query('INSERT INTO subscriptions (user_id) VALUES ($1)', [id])), /permission denied/);
  await assert.rejects(billing.query('SELECT sign_in_user($1)', [`entra:${crypto.randomUUID()}`]), /permission denied/);
  const grants = await app.query("SELECT has_function_privilege('public', 'sign_in_user(text)', 'EXECUTE') AS public_can, "
    + "(SELECT prosecdef FROM pg_proc WHERE proname = 'sign_in_user') AS definer, "
    + "(SELECT rolname FROM pg_roles r JOIN pg_proc p ON p.proowner = r.oid WHERE p.proname = 'sign_in_user') AS owner, "
    + "(SELECT rolcanlogin FROM pg_roles WHERE rolname = 'bluff_signin') AS owner_logs_in, "
    + "has_schema_privilege('bluff_signin', 'public', 'CREATE') AS owner_can_create");
  assert.deepEqual(grants.rows[0], { public_can: false, definer: true, owner: 'bluff_signin', owner_logs_in: false, owner_can_create: false });
});
