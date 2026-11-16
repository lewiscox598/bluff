// Table and column names in these tests come from the fixed lists below, never from input; the
// query-building check (sql-safety.test.js) covers the product code, not these tests.
//
// Live row-level security and privilege tests (plan task 4, task P3-06b; security items 1, 2 and 8). They
// run against bluff_test only, through `bash infra/db.sh test bluff_test`, never in the offline `npm test`.
// They connect as bluff_app and bluff_billing, the roles the API and the webhook use, create two users
// A and B with random IDs, check what each role can and cannot touch, and delete A and B afterwards.
// bluff_app cannot create subscription rows (task P3-06b), so the subscription checks use the fixed test
// user's row as the other user's.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { ADD_USAGE, client, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const TEST_USER = '00000000-0000-4000-8000-000000000001';
const A = crypto.randomUUID();
const B = crypto.randomUUID();
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const billing = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);

// Each user creates their own rows, exactly as the API and site will: inside withUser, as bluff_app.
async function createUser(id) {
  await withUser(app, id, async (db) => {
    await db.query('INSERT INTO users (id, external_id) VALUES ($1, $2)', [id, `live-test-${id}`]);
    await db.query('INSERT INTO usage (user_id, period_start, seconds) VALUES ($1, current_date, 60)', [id]);
    await db.query("INSERT INTO consents (user_id, version) VALUES ($1, 'v1')", [id]);
  });
}

// Runs one statement as `userId` in its own transaction (a refusal aborts the transaction it is in).
// Resolves with the row count, or 'denied' if the role lacks the privilege.
async function attempt(userId, sql, params = []) {
  try {
    return (await withUser(app, userId, (db) => db.query(sql, params))).rowCount;
  } catch (error) {
    if (/permission denied/.test(error.message)) return 'denied';
    throw error;
  }
}

const testUserRow = async () => (await billing.query('SELECT * FROM subscriptions WHERE user_id = $1', [TEST_USER])).rows[0];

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

// Tables where A and B each have a row, with the key column and the outcome expected when A tries to
// update or delete B's row: 0 rows (RLS hides it) or denied (bluff_app lacks the privilege).
const TABLES = [
  ['users', 'id', { update: 'denied', delete: 0 }],
  ['usage', 'user_id', { update: 0, delete: 'denied' }],
  ['consents', 'user_id', { update: 'denied', delete: 'denied' }],
];

test('schema: RLS enabled and forced everywhere, no app role owns a table or bypasses RLS, and bluff_app has only its planned grants', async () => {
  const { rows: tables } = await app.query(`
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS owner
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'schema_migrations'`);
  assert.deepEqual(tables.map((t) => t.relname).sort(), ['consents', 'deletion_requests', 'stripe_events', 'subscriptions', 'usage', 'users']);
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
  // Migration 002: exactly these table privileges, and nothing else.
  const { rows: grants } = await app.query(`
    SELECT table_name, string_agg(privilege_type, ',' ORDER BY privilege_type) AS privileges
    FROM information_schema.role_table_grants
    WHERE grantee = 'bluff_app' AND table_schema = 'public'
    GROUP BY table_name ORDER BY table_name`);
  assert.deepEqual(grants, [
    { table_name: 'consents', privileges: 'INSERT,SELECT' },
    { table_name: 'subscriptions', privileges: 'SELECT' },
    { table_name: 'usage', privileges: 'INSERT,SELECT,UPDATE' },
    { table_name: 'users', privileges: 'DELETE,INSERT,SELECT' },
  ]);
  // Migration 006: bluff_app has no privilege at all on deletion_requests, on the table or any column; it
  // reaches the table only through delete_account.
  const { rows: [deletion] } = await app.query(`
    SELECT ${['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'].map((p) => `has_table_privilege('bluff_app', 'deletion_requests', '${p}') AS "${p}"`).join(', ')},
      (SELECT count(*)::int FROM information_schema.column_privileges WHERE grantee = 'bluff_app' AND table_name = 'deletion_requests') AS columns,
      has_any_column_privilege('bluff_app', 'deletion_requests', 'SELECT, INSERT, UPDATE, REFERENCES') AS any_column`);
  assert.deepEqual(deletion, {
    SELECT: false, INSERT: false, UPDATE: false, DELETE: false, TRUNCATE: false, REFERENCES: false, TRIGGER: false, columns: 0, any_column: false,
  });
});

test('bluff_app as user A sees only A: B\'s rows cannot be read, changed, deleted or written for B', async () => {
  for (const [table, key, expected] of TABLES) {
    await withUser(app, A, async (db) => {
      assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE ${key} = $1`, [A])).rowCount, 1, `${table}: A cannot see A`);
      assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE ${key} = $1`, [B])).rowCount, 0, `${table}: A sees B`);
      assert.equal((await db.query(`SELECT 1 FROM ${table}`)).rowCount, 1, `${table}: A sees more than A`);
    });
    assert.equal(await attempt(A, `UPDATE ${table} SET ${key} = ${key} WHERE ${key} = $1`, [B]), expected.update, `${table}: A's update of B`);
    assert.equal(await attempt(A, `DELETE FROM ${table} WHERE ${key} = $1`, [B]), expected.delete, `${table}: A's delete of B`);
  }
  // Writing a row that belongs to B is refused by the policy's WITH CHECK.
  await assert.rejects(withUser(app, A, (db) => db.query("INSERT INTO consents (user_id, version) VALUES ($1, 'v2')", [B])), /row-level security/);
  // Moving A's usage row to B: since migration 003 the usage trigger refuses it before RLS's check does.
  await assert.rejects(withUser(app, A, (db) => db.query('UPDATE usage SET user_id = $1, period_start = current_date - 1 WHERE user_id = $2', [B, A])), /row-level security|usage rows cannot move/);
  // B still has everything.
  for (const [table, key] of TABLES) {
    await withUser(app, B, async (db) => assert.equal((await db.query(`SELECT 1 FROM ${table} WHERE ${key} = $1`, [B])).rowCount, 1, `${table}: B lost a row`));
  }
});

test('bluff_app cannot entitle its own user, or erase, lower or move its own usage (tasks P3-06b and P3-06c)', async () => {
  const before = await testUserRow();
  const refused = [
    // A's own subscription: no row may be created, changed or removed by the app role.
    ["INSERT INTO subscriptions (user_id, status) VALUES ($1, 'active')", [A]],
    ["UPDATE subscriptions SET status = 'active' WHERE user_id = $1", [A]],
    ['DELETE FROM subscriptions WHERE user_id = $1', [A]],
    // And not the test user's either, even as the test user.
    ["UPDATE subscriptions SET status = 'active' WHERE user_id = $1", [TEST_USER], TEST_USER],
    // A's own usage cannot be deleted, so the cap cannot be reset.
    ['DELETE FROM usage WHERE user_id = $1', [A]],
  ];
  for (const [sql, params, as = A] of refused) assert.equal(await attempt(as, sql, params), 'denied', sql);
  assert.deepEqual(await testUserRow(), before, 'the test user\'s subscription changed');
  // A's own usage can only go up (migration 003): lowering it, or moving the row, is refused.
  const lowerOrMove = [
    ['UPDATE usage SET seconds = 0 WHERE user_id = $1', [A], /usage can only go up/],
    ['UPDATE usage SET period_start = period_start - 31 WHERE user_id = $1', [A], /usage rows cannot move/],
    ['UPDATE usage SET user_id = $2 WHERE user_id = $1', [A, TEST_USER], /usage rows cannot move/],
  ];
  for (const [sql, params, error] of lowerOrMove) await assert.rejects(withUser(app, A, (db) => db.query(sql, params)), error, sql);
  await withUser(app, A, async (db) => {
    assert.equal((await db.query('SELECT 1 FROM subscriptions')).rowCount, 0, 'A has a subscription row');
    const { rows } = await db.query('SELECT period_start::text AS period, seconds FROM usage');
    assert.equal(rows[0]?.seconds, 60, 'A\'s usage changed');
    // The API's adding upsert still works on that row.
    await db.query(ADD_USAGE, [A, rows[0].period, 5]);
    assert.equal((await db.query('SELECT seconds FROM usage')).rows[0]?.seconds, 65, 'the upsert did not add');
    // A cannot see the test user's subscription.
    assert.equal((await db.query('SELECT 1 FROM subscriptions WHERE user_id = $1', [TEST_USER])).rowCount, 0);
  });
});

test('bluff_app with no user set sees no rows in any table, and cannot touch stripe_events', async () => {
  for (const table of ['users', 'subscriptions', 'usage', 'consents']) {
    assert.equal((await app.query(`SELECT 1 FROM ${table}`)).rowCount, 0, `${table}: rows visible with no user`);
  }
  assert.equal((await app.query('UPDATE usage SET seconds = seconds')).rowCount, 0, 'usage updated with no user');
  await assert.rejects(app.query('SELECT 1 FROM stripe_events'), /permission denied/);
  await assert.rejects(app.query("INSERT INTO stripe_events (id, type) VALUES ('evt_x', 'x')"), /permission denied/);
});

test('bluff_billing can only read, insert and update subscriptions and insert each Stripe event once', async () => {
  // updated_at only: the test user's status is left as it is.
  const updated = await billing.query('UPDATE subscriptions SET updated_at = now() WHERE user_id = $1', [TEST_USER]);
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
    // Since migration 004, billing may insert a subscriptions row (db/billing.live.js); a row for a user that
    // does not exist still fails, on the foreign key.
    ["INSERT INTO subscriptions (user_id) VALUES ('00000000-0000-4000-8000-0000000000ff')", /foreign key/],
  ];
  for (const [sql, error] of refused) await assert.rejects(billing.query(sql), error, sql);
  // The test event stays in bluff_test, which holds test data only (billing cannot delete). Its ID is
  // random per run, so runs never collide.
});

test('the fixed test user exists for the test pass', async () => {
  await withUser(app, TEST_USER, async (db) => {
    assert.equal((await db.query('SELECT external_id FROM users')).rows[0]?.external_id, 'test-pass');
    assert.equal((await db.query('SELECT 1 FROM subscriptions')).rowCount, 1);
  });
});

test('deleting a user as bluff_app removes their usage and consents through the cascade (account deletion, task 10)', async () => {
  assert.equal(await attempt(A, 'DELETE FROM users WHERE id = $1', [A]), 1);
  await withUser(app, A, async (db) => {
    for (const table of ['users', 'usage', 'consents']) assert.equal((await db.query(`SELECT 1 FROM ${table}`)).rowCount, 0, `${table}: A's row is left`);
  });
});
