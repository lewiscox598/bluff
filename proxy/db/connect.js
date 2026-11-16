// Database connections for Bluff (plan task 4). Settings come only from the environment that
// infra/db.sh (or, later, the App Service's Key Vault references) gives this one process.
import pg from 'pg';

export function client(user, password) {
  for (const name of ['PGHOST', 'PGDATABASE']) {
    if (!process.env[name]) throw new Error(`${name} is not set. Run this through infra/db.sh.`);
  }
  if (!password) throw new Error(`No password for ${user}. Run this through infra/db.sh.`);
  return new pg.Client({
    host: process.env.PGHOST,
    database: process.env.PGDATABASE,
    user,
    password,
    // Azure requires TLS; the server's certificate is checked against Node's built-in roots.
    ssl: { rejectUnauthorized: true },
  });
}

// Runs fn inside one transaction with app.user_id set for that transaction only, which is what
// row-level security reads. Every request that touches user data goes through this.
export async function withUser(db, userId, fn) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

// A pool of bluff_app connections for the API.
export function appPool() {
  for (const name of ['PGHOST', 'PGDATABASE', 'BLUFF_APP_DB_PASSWORD']) {
    if (!process.env[name]) throw new Error(`${name} is not set.`);
  }
  const pool = new pg.Pool({
    host: process.env.PGHOST,
    database: process.env.PGDATABASE,
    user: 'bluff_app',
    password: process.env.BLUFF_APP_DB_PASSWORD,
    ssl: { rejectUnauthorized: true },
    max: 5,
  });
  // An idle connection that drops raises an error on the pool; unhandled, it would end the process.
  pool.on('error', (error) => console.log(`database pool: ${error.message}`));
  return pool;
}

// withUser on a connection borrowed from the pool.
async function asUser(pool, userId, fn) {
  const db = await pool.connect();
  try {
    return await withUser(db, userId, fn);
  } finally {
    db.release();
  }
}

// Entitlement is read only from the database, which only the billing role (driven by Stripe webhooks, or
// for the test user the explicit db.sh entitle-test-user form) can change. The client never decides it.
export const ENTITLED_STATUSES = ['active', 'trialing'];
export async function isEntitled(pool, userId) {
  const { rows } = await asUser(pool, userId, (tx) => tx.query('SELECT status FROM subscriptions WHERE user_id = $1', [userId]));
  return rows.length === 1 && ENTITLED_STATUSES.includes(rows[0].status);
}

// Usage (plan task 6): seconds of audio sent to Scribe per user per period, as bluff_app under RLS.
export async function secondsUsed(pool, userId, period) {
  const { rows } = await asUser(pool, userId, (tx) => tx.query('SELECT seconds FROM usage WHERE user_id = $1 AND period_start = $2', [userId, period]));
  return rows[0]?.seconds ?? 0;
}

// Adds to the period's row, creating it on the first write. RLS's WITH CHECK refuses a row for anyone
// but the user set in app.user_id.
export const ADD_USAGE = `INSERT INTO usage (user_id, period_start, seconds) VALUES ($1, $2, $3)
  ON CONFLICT (user_id, period_start) DO UPDATE SET seconds = usage.seconds + EXCLUDED.seconds`;
export async function addSeconds(pool, userId, period, seconds) {
  await asUser(pool, userId, (tx) => tx.query(ADD_USAGE, [userId, period, seconds]));
}

// Consent (plan task 11; security item 7): which notice versions the user has accepted, as bluff_app under
// RLS, which has SELECT and INSERT on consents and nothing else. Recording again is harmless: the first
// acceptance of a version is kept, with its time, and a repeat inserts nothing.
export async function hasConsent(pool, userId, version) {
  const { rows } = await asUser(pool, userId, (tx) => tx.query('SELECT 1 FROM consents WHERE user_id = $1 AND version = $2', [userId, version]));
  return rows.length === 1;
}

export const RECORD_CONSENT = 'INSERT INTO consents (user_id, version) VALUES ($1, $2) ON CONFLICT (user_id, version) DO NOTHING';
export async function recordConsent(pool, userId, version) {
  await asUser(pool, userId, (tx) => tx.query(RECORD_CONSENT, [userId, version]));
}

// Billing, read as bluff_app (plan task 8). The customer to reuse for Checkout, and the Stripe billing
// period's start (as a UTC date), which is the usage period when there is one.
export async function stripeCustomerId(pool, userId) {
  const { rows } = await asUser(pool, userId, (tx) => tx.query('SELECT stripe_customer_id FROM subscriptions WHERE user_id = $1', [userId]));
  return rows[0]?.stripe_customer_id ?? null;
}

export async function billingPeriod(pool, userId) {
  const { rows } = await asUser(pool, userId, (tx) => tx.query(
    "SELECT to_char(current_period_start AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS period FROM subscriptions WHERE user_id = $1", [userId]));
  return rows[0]?.period ?? null;
}

// The user for a verified sign-in subject ('entra:<oid>'), created with a subscriptions row (status none) on
// first sign-in, through sign_in_user (migration 005), the only way bluff_app can find a user by subject.
// A subject whose account was deleted, while its sign-in account is not yet removed, is refused (006).
export class AccountDeleted extends Error {}

export async function signInUser(pool, subject) {
  try {
    const { rows } = await pool.query('SELECT sign_in_user($1) AS id', [subject]);
    return rows[0].id;
  } catch (error) {
    if (error?.message === 'account deleted') throw new AccountDeleted('account deleted');
    throw error;
  }
}

// Deletes the signed-in user's account (migration 006): records the sign-in subject for Lewis to remove by
// hand, then deletes the users row, whose cascade removes the subscription, usage and consents.
export async function deleteAccount(pool, userId) {
  await asUser(pool, userId, (tx) => tx.query('SELECT delete_account($1)', [userId]));
}
