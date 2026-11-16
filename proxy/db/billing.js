// The Stripe webhook's writes (plan task 8; security item 3), as bluff_billing. Each event is recorded in
// stripe_events first, in the same transaction as its change, so a replayed event (same ID) changes nothing:
// its insert fails the primary key and the transaction is rolled back. If the change fails, the record is
// rolled back with it and Stripe's retry processes the event again.
import pg from 'pg';

export function billingPool() {
  for (const name of ['PGHOST', 'PGDATABASE', 'BLUFF_BILLING_DB_PASSWORD']) {
    if (!process.env[name]) throw new Error(`${name} is not set.`);
  }
  const pool = new pg.Pool({
    host: process.env.PGHOST,
    database: process.env.PGDATABASE,
    user: 'bluff_billing',
    password: process.env.BLUFF_BILLING_DB_PASSWORD,
    ssl: { rejectUnauthorized: true },
    max: 2,
  });
  pool.on('error', (error) => console.log(`billing database pool: ${error.message}`));
  return pool;
}

// Checkout completed: the user (from client_reference_id) gets their customer, subscription and its state.
const LINK = `INSERT INTO subscriptions
    (user_id, status, stripe_customer_id, stripe_subscription_id, current_period_start, current_period_end, updated_at)
  VALUES ($1, $2, $3, $4, $5, $6, now())
  ON CONFLICT (user_id) DO UPDATE SET
    status = EXCLUDED.status, stripe_customer_id = EXCLUDED.stripe_customer_id,
    stripe_subscription_id = EXCLUDED.stripe_subscription_id, current_period_start = EXCLUDED.current_period_start,
    current_period_end = EXCLUDED.current_period_end, updated_at = now()`;

// A subscription event: found by its subscription ID, or by its customer while no subscription is linked yet.
const UPDATE = `UPDATE subscriptions SET
    status = $2, stripe_subscription_id = $1, current_period_start = $3, current_period_end = $4, updated_at = now()
  WHERE stripe_subscription_id = $1 OR (stripe_subscription_id IS NULL AND stripe_customer_id = $5)`;

const UNIQUE = '23505';
const FOREIGN_KEY = '23503';

// change: null (record only), { kind: 'link', userId, fields } or { kind: 'update', fields }, where fields is
// { status, customerId, subscriptionId, periodStart, periodEnd } (dates or null).
// Resolves with the outcome, a short non-secret phrase for the log.
export function createBillingStore(pool) {
  return {
    async apply(event, change) {
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        try {
          await db.query('INSERT INTO stripe_events (id, type) VALUES ($1, $2)', [event.id, event.type]);
        } catch (error) {
          await db.query('ROLLBACK');
          if (error.code === UNIQUE) return 'duplicate, already processed';
          throw error;
        }
        let outcome = 'recorded, no change';
        if (change?.kind === 'link') {
          const f = change.fields;
          await db.query('SAVEPOINT link');
          try {
            await db.query(LINK, [change.userId, f.status, f.customerId, f.subscriptionId, f.periodStart, f.periodEnd]);
            outcome = `linked, status ${f.status}`;
          } catch (error) {
            if (![FOREIGN_KEY, UNIQUE].includes(error.code)) throw error;
            await db.query('ROLLBACK TO SAVEPOINT link');
            // If both apply, PostgreSQL reports the unique violation: it checks unique indexes as the row is
            // inserted, and the foreign key only at the end of the statement.
            outcome = error.code === FOREIGN_KEY ? 'ignored: unknown user' : 'ignored: customer or subscription belongs to another user';
          }
        } else if (change?.kind === 'update') {
          const f = change.fields;
          const { rowCount } = await db.query(UPDATE, [f.subscriptionId, f.status, f.periodStart, f.periodEnd, f.customerId]);
          outcome = rowCount ? `updated, status ${f.status}` : 'ignored: no matching subscription';
        }
        await db.query('COMMIT');
        return outcome;
      } catch (error) {
        await db.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        db.release();
      }
    },
  };
}
