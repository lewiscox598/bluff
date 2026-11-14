// Table and column names in these tests come from the fixed TABLES list below, never from input; the
// query-building check (sql-safety.test.js) covers the product code, not these tests.
//
// Live row-level security tests (plan task 4; security items 1 and 2). They run against bluff_test only,
// through `bash infra/db.sh test bluff_test`, never in the offline `npm test`.
// They connect as bluff_app and bluff_billing, the roles the API and the webhook use, create two users
// A and B with random IDs, check what each role can and cannot touch, and delete A and B afterwards.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { client, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const TEST_USER = '00000000-0000-4000-8000-000000000001';
const A = crypto.randomUUID();
const B = crypto.randomUUID();
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);

// Each user creates their own rows, exactly as the API will: inside withUser, as bluff_app.
async function createUser(id) {
  await withUser(app, id, async (db) => {
    await db.query('INSERT INTO users (id, external_id) VALUES ($1, $2)', [id, `live-test-${id}`]);
    await db.query('INSERT INTO subscriptions (user_id, stripe_customer_id) VALUES ($1, $2)', [id, `cus_live_${id}`]);
    await db.query('INSERT INTO usage (user_id, period_start, seconds) VALUES ($1, current_date, 60)', [id]);
    await db.query("INSERT INTO consents (user_id, version) VALUES ($1, 'v1')", [id]);
  });
}

before(async () => {
  await app.connect();
  await billing.connect();
  await createUser(A);
  await createUser(B);
});

after(async () => {
  // users cascades to the other tables.
  for (const id of [A, B]) await withUser(app, id, (db) => db.query('DELETE FROM users WHERE id = $1', [id])).catch(() => {});
  await app.end();
  await billing.end();
});

const TABLES = [
  ['users', 'id'],
  ['subscriptions', 'user_id'],
  ['usage', 'user_id'],
  ['consents', 'user_id'],
];

test('schema: every table has RLS enabled and forced, and neither app role owns a table or bypasses RLS', async () => {
  const { rows: tables } = await app.query(`
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS owner
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schema_migrations'`);
  assert.deepEqual(tables.map((t) => t.relname).sort(), ['consents', 'stripe_events', 'subscriptions', 'usage', 'users']);
  for (const t of tables) {
    assert.equal(t.relrowsecurity, true, `${t.relname}: RLS not enabled`);
    assert.equal(t.relforcerowsecurity, true, `${t.relname}: RLS not forced`);
    assert.ok(!['bluff_app', 'bluff_billing'].includes(t.owner), `${t.relname} is owned by ${t.owner}`);
  }
  const { rows: roles } = await app.query(
    "SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname IN ('bluff_app', 'bluff_billing') ORDER BY rolname");
  assert.deepEqual(roles, [
    { rolname: 'bluff_app', rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false },
    { rolname: 'bluff_billing', rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false },
  ]);
});

test('bluff_app as user A sees only A: B\'s rows cannot be read, changed, deleted or written for B', async () => {
  for (const [table, key] of TABLES) {
    await withUser(app, A, async (db) => {
      assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE ${key} = $1`, [A])).rowCount, 1, `${table}: A cannot see A`);
      assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE ${key} = $1`, [B])).rowCount, 0, `${table}: A sees B`);
      assert.equal((await db.query(`SELECT 1 FROM ${table}`)).rowCount, 1, `${table}: A sees more than A`);
      assert.equal((await db.query(`UPDATE ${table} SET ${key} = ${key} WHERE ${key} = $1`, [B])).rowCount, 0, `${table}: A updated B`);
      assert.equal((await db.query(`DELETE FROM ${table} WHERE ${key} = $1`, [B])).rowCount, 0, `${table}: A deleted B`);
    });
  }
  // Writing a row that belongs to B is refused by the policy's WITH CHECK.
  await assert.rejects(withUser(app, A, (db) => db.query("INSERT INTO consents (user_id, version) VALUES ($1, 'v2')", [B])), /row-level security/);
  await assert.rejects(withUser(app, A, (db) => db.query('UPDATE usage SET user_id = $1, period_start = current_date - 1 WHERE user_id = $2', [B, A])), /row-level security/);
  // B still has everything.
  for (const [table, key] of TABLES) {
    await withUser(app, B, async (db) => assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE ${key} = $1`, [B])).rowCount, 1, `${table}: B lost a row`));
  }
});

test('bluff_app with no user set sees no rows in any table, and cannot touch stripe_events', async () => {
  for (const [table] of TABLES) {
    assert.equal((await app.query(`SELECT 1 FROM ${table}`)).rowCount, 0, `${table}: rows visible with no user`);
    const key = TABLES.find((t) => t[0] === table)[1];
    assert.equal((await app.query(`UPDATE ${table} SET ${key} = ${key}`)).rowCount, 0, `${table}: updated with no user`);
  }
  await assert.rejects(app.query('SELECT 1 FROM stripe_events'), /permission denied/);
  await assert.rejects(app.query("INSERT INTO stripe_events (id, type) VALUES ('evt_x', 'x')"), /permission denied/);
});

test('bluff_billing can only read and update subscriptions and insert each Stripe event once', async () => {
  const updated = await billing.query("UPDATE subscriptions SET status = 'active', updated_at = now() WHERE stripe_customer_id = $1", [`cus_live_${A}`]);
  assert.equal(updated.rowCount, 1);
  const event = `evt_live_${A}`;
  await billing.query("INSERT INTO stripe_events (id, type) VALUES ($1, 'customer.subscription.updated')", [event]);
  await assert.rejects(billing.query("INSERT INTO stripe_events (id, type) VALUES ($1, 'customer.subscription.updated')", [event]), /duplicate key/);
  const refused = [
    ['SELECT 1 FROM users', /permission denied/],
    ['SELECT 1 FROM usage', /permission denied/],
    ['SELECT 1 FROM consents', /permission denied/],
    ['SELECT 1 FROM stripe_events', /permission denied/],
    ['DELETE FROM subscriptions', /permission denied/],
    ["INSERT INTO subscriptions (user_id) VALUES ('00000000-0000-4000-8000-0000000000ff')", /permission denied/],
  ];
  for (const [sql, error] of refused) await assert.rejects(billing.query(sql), error, sql);
  await withUser(app, A, async (db) => assert.equal((await db.query('SELECT status FROM subscriptions')).rows[0].status, 'active'));
  // The test event stays in bluff_test, which holds test data only (billing cannot delete). Its ID is
  // random per run, so runs never collide.
});

test('the fixed test user exists for the test pass', async () => {
  await withUser(app, TEST_USER, async (db) => {
    assert.equal((await db.query('SELECT external_id FROM users')).rows[0]?.external_id, 'test-pass');
    assert.equal((await db.query('SELECT 1 FROM subscriptions')).rowCount, 1);
  });
});
