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
