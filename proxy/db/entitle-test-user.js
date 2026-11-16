// Sets the fixed test user's subscription (plan tasks 5 and 8). Run only through infra/db.sh:
//   entitle-test-user <database>     status active (until Stripe test mode is in use)
//   reset-test-user <database>       status none, with no Stripe customer, subscription or period, so the
//                                    next test-mode Checkout starts clean and only the webhook entitles
// It connects as bluff_billing, the role that Stripe's webhook uses, and changes exactly one row: nothing
// else, and no other user.
import { TEST_USER_ID } from '../api.js';
import { client } from './connect.js';

const reset = process.argv[2] === 'reset';
const SQL = reset
  ? `UPDATE subscriptions SET status = 'none', stripe_customer_id = NULL, stripe_subscription_id = NULL,
       current_period_start = NULL, current_period_end = NULL, updated_at = now() WHERE user_id = $1`
  : "UPDATE subscriptions SET status = 'active', updated_at = now() WHERE user_id = $1";

const db = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
try {
  await db.connect();
  const result = await db.query(SQL, [TEST_USER_ID]);
  if (result.rowCount !== 1) throw new Error(`expected to change 1 row, changed ${result.rowCount}`);
  console.log(`The test user's subscription in ${process.env.PGDATABASE} is now ${reset ? 'reset (status none, no Stripe IDs)' : 'active'}.`);
} catch (error) {
  console.log(`STOP: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
