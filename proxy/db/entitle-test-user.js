// Sets the fixed test user's subscription to active (plan task 5). Run only through
// `bash infra/db.sh entitle-test-user <database>`. It connects as bluff_billing, the role that Stripe's
// webhook will use, and changes exactly one row: nothing else, and no other user.
import { TEST_USER_ID } from '../api.js';
import { client } from './connect.js';

const db = client('bluff_billing', process.env.BLUFF_BILLING_DB_PASSWORD);
try {
  await db.connect();
  const result = await db.query("UPDATE subscriptions SET status = 'active', updated_at = now() WHERE user_id = $1", [TEST_USER_ID]);
  if (result.rowCount !== 1) throw new Error(`expected to change 1 row, changed ${result.rowCount}`);
  console.log(`The test user's subscription in ${process.env.PGDATABASE} is now active.`);
} catch (error) {
  console.log(`STOP: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
