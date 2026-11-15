// Live usage tests (plan task 6; security item 8). They run against bluff_test only, through
// `bash infra/db.sh test bluff_test`, never in the offline `npm test`.
// Two users A and B with random IDs are created as bluff_app, exactly as rls.live.js does, and deleted
// afterwards. Usage is written with the API's own functions.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { periodStart } from '../limits.js';
import { ADD_USAGE, addSeconds, appPool, client, secondsUsed, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const A = crypto.randomUUID();
const B = crypto.randomUUID();
const PERIOD = periodStart(Date.now());
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);

before(async () => {
  await app.connect();
  for (const id of [A, B]) {
    await withUser(app, id, (db) => db.query('INSERT INTO users (id, external_id) VALUES ($1, $2)', [id, `live-test-${id}`]));
  }
});

after(async () => {
  for (const id of [A, B]) await withUser(app, id, (db) => db.query('DELETE FROM users WHERE id = $1', [id])).catch(() => {});
  await app.end();
});

test('usage adds up and survives an API restart', async () => {
  const first = appPool();
  await addSeconds(first, A, PERIOD, 30); // creates the row
  await addSeconds(first, A, PERIOD, 45); // adds to it
  await first.end(); // the API stops
  const second = appPool(); // and starts again, with nothing in memory
  try {
    assert.equal(await secondsUsed(second, A, PERIOD), 75);
    assert.equal(await secondsUsed(second, B, PERIOD), 0);
  } finally {
    await second.end();
  }
});

test('usage writes obey row-level security: A cannot add to B\'s row, or create one for B', async () => {
  const pool = appPool();
  try {
    await addSeconds(pool, B, PERIOD, 10);
    // The API's own upsert, run with app.user_id set to A but aimed at B: on B's existing row, and on a
    // row B does not have yet.
    for (const period of [PERIOD, '2000-01-01']) {
      await assert.rejects(withUser(app, A, (db) => db.query(ADD_USAGE, [B, period, 999])), /row-level security/, period);
    }
    assert.equal(await secondsUsed(pool, B, PERIOD), 10);
    assert.equal(await secondsUsed(pool, B, '2000-01-01'), 0);
  } finally {
    await pool.end();
  }
});
