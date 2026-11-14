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

// Entitlement is read only from the database, which only the billing role (driven by Stripe webhooks, or
// for the test user the explicit db.sh entitle-test-user form) can change. The client never decides it.
export const ENTITLED_STATUSES = ['active', 'trialing'];
export async function isEntitled(pool, userId) {
  const db = await pool.connect();
  try {
    const { rows } = await withUser(db, userId, (tx) => tx.query('SELECT status FROM subscriptions WHERE user_id = $1', [userId]));
    return rows.length === 1 && ENTITLED_STATUSES.includes(rows[0].status);
  } finally {
    db.release();
  }
}
