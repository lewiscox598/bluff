// Security item 4 (task P3-12s): the API refuses to start when a secret or setting it needs is missing,
// before it connects anywhere, and says which one without printing any value.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const SERVER = new URL('./server.js', import.meta.url).pathname;
const FULL = { ELEVENLABS_API_KEY: 'value-el', ANTHROPIC_API_KEY: 'value-an', PGHOST: 'db.invalid', PGDATABASE: 'bluff_x', BLUFF_APP_DB_PASSWORD: 'value-pw' };

test('each missing secret or database setting stops the API at start, naming it and no value', () => {
  for (const missing of Object.keys(FULL)) {
    const env = { PATH: process.env.PATH, ...FULL };
    delete env[missing];
    const r = spawnSync(process.execPath, [SERVER], { env, encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 1, `${missing}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, new RegExp(`^${missing} is not set\\.`, 'm'), missing);
    assert.doesNotMatch(r.stdout + r.stderr, /value-(el|an|pw)/, 'a value was printed');
  }
});

test('a bad verifier setting, or a low floor without a verifier, stops the API at start (task P3-13d)', () => {
  for (const [extra, message] of [
    [{ BLUFF_VERIFIER: 'haiku' }, /BLUFF_VERIFIER must be off, sonnet or opus/],
    [{ BLUFF_PROPOSER_FLOOR: '0.55' }, /needs BLUFF_VERIFIER on/],
  ]) {
    const r = spawnSync(process.execPath, [SERVER], { env: { PATH: process.env.PATH, ...FULL, ...extra }, encoding: 'utf8', timeout: 20000 });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, message);
  }
});
