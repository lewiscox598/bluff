// The accounts deleted on the site whose sign-in account Lewis still has to remove by hand (task P3-10c,
// decision 7; migration 006). Run only through infra/db.sh, as the database admin, which alone can read or
// clear deletion_requests:
//   deletion-requests <database>          lists each pending sign-in object ID and when it was asked for
//   deletion-done <database> <oid>        clears one, once its sign-in account is removed in the tenant
// The object ID is what infra/delete-signin-account.sh takes. Nothing else about the person is held.
import { client } from './connect.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const [action, oid] = process.argv.slice(2);

const db = client(process.env.BLUFF_DB_ADMIN_USER, process.env.BLUFF_DB_ADMIN_PASSWORD);
try {
  if (action === 'done' && !UUID.test(oid ?? '')) throw new Error('give the sign-in object ID (a UUID) to clear.');
  await db.connect();
  if (action === 'list') {
    const { rows } = await db.query(`SELECT substr(subject, 7) AS oid, requested_at, floor(extract(epoch FROM now() - requested_at) / 86400)::int AS days
      FROM deletion_requests ORDER BY requested_at`);
    if (rows.length === 0) console.log(`No pending deletions in ${process.env.PGDATABASE}.`);
    for (const r of rows) {
      console.log(`${r.oid}  asked ${r.requested_at.toISOString().slice(0, 10)} (${r.days} days ago${r.days >= 25 ? ', due within the month' : ''})`);
    }
  } else if (action === 'done') {
    const result = await db.query('DELETE FROM deletion_requests WHERE subject = $1', [`entra:${oid}`]);
    if (result.rowCount !== 1) throw new Error(`no pending deletion for ${oid} in ${process.env.PGDATABASE}.`);
    console.log(`Cleared ${oid} in ${process.env.PGDATABASE}: that person can now create a new account.`);
  } else {
    throw new Error('use list or done <oid>.');
  }
} catch (error) {
  console.log(`STOP: ${error.message}`);
  process.exitCode = 1;
} finally {
  await db.end().catch(() => {});
}
