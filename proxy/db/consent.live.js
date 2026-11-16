// Live consent tests (plan task 11; security item 7). They run against bluff_test only, through
// `bash infra/db.sh test bluff_test`, never in the offline `npm test`.
// Two users A and B with random IDs are created as bluff_app, exactly as usage.live.js does, and deleted
// afterwards (the delete cascades to their consents). Consent is written with the API's own functions.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { CONSENT_VERSION } from '../consent-version.js';
import { RECORD_CONSENT, appPool, client, hasConsent, recordConsent, withUser } from './connect.js';

if (process.env.PGDATABASE !== 'bluff_test') throw new Error('The live tests run only against bluff_test.');

const A = crypto.randomUUID();
const B = crypto.randomUUID();
const app = client('bluff_app', process.env.BLUFF_APP_DB_PASSWORD);
const rows = (userId, owner) => withUser(app, userId, (db) => db.query('SELECT version, accepted_at FROM consents WHERE user_id = $1', [owner])).then((r) => r.rows);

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

test('consent is recorded as bluff_app under row-level security, and a repeat keeps the first time', async () => {
  const pool = appPool();
  try {
    assert.equal(await hasConsent(pool, A, CONSENT_VERSION), false);
    await recordConsent(pool, A, CONSENT_VERSION);
    const [first] = await rows(A, A);
    await recordConsent(pool, A, CONSENT_VERSION); // the repeat: no error, no second row, same time
    assert.deepEqual(await rows(A, A), [first]);
    assert.equal(first.version, CONSENT_VERSION);
    assert.equal(await hasConsent(pool, A, CONSENT_VERSION), true);
    assert.equal(await hasConsent(pool, A, 'draft-1999-01-01'), false);
  } finally {
    await pool.end();
  }
});

test('A cannot read B\'s consent, or record one for B', async () => {
  const pool = appPool();
  try {
    await recordConsent(pool, B, CONSENT_VERSION);
    assert.equal((await rows(B, B)).length, 1, 'B sees its own row');
    assert.deepEqual(await rows(A, B), [], 'A sees none of B\'s rows');
    // The API's own insert, run with app.user_id set to A but aimed at B, for a version B has not accepted.
    await assert.rejects(withUser(app, A, (db) => db.query(RECORD_CONSENT, [B, 'draft-1999-01-01'])), /row-level security/);
    assert.equal(await hasConsent(pool, B, 'draft-1999-01-01'), false);
  } finally {
    await pool.end();
  }
});
