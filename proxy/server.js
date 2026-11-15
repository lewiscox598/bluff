// The Bluff API (Phase 2's local proxy, behind authentication since task P3-05). It holds the API keys,
// so the extension never sees them. api.js decides who may connect; session.js does the listening.
//
// Run locally with `bash infra/api-local.sh`, which reads the test pass and the database password from
// Key Vault into this process's environment and the two API keys from ../.env.
//
// Environment:
//   ELEVENLABS_API_KEY, ANTHROPIC_API_KEY   the two vendor keys
//   BLUFF_TEST_PASS                         the test pass; if empty, every connection is refused
//   PGHOST, PGDATABASE, BLUFF_APP_DB_PASSWORD  the database, read as bluff_app
//   BLUFF_DEBUG_TRANSCRIPTS=1               local only: log transcript and quote text (refused in production)
//   BLUFF_ANALYSER_INTERVAL_MS, BLUFF_ANALYSER_RETRY_MS, BLUFF_READY_HOLD_MS  Lewis's settings
//   PORT, BLUFF_HOST                        where to listen (App Service sets PORT; deploy.sh sets 0.0.0.0)
//   BLUFF_TRUST_PROXY=1                     behind App Service: rate-limit by the address its front end adds
//   USAGE_CAP_SECONDS (72000), MAX_SESSIONS (15), MAX_SESSION_SECONDS (10800)  the limits (plan task 6)
import { readFileSync } from 'node:fs';
import { DEFAULT_RETRY_MS, MIN_INTERVAL_MS } from './analyser.js';
import { createApi } from './api.js';
import { DEFAULT_LIMITS } from './limits.js';
import { addSeconds, appPool, isEntitled, secondsUsed } from './db/connect.js';
import { loggingMode, startSession } from './session.js';

const HOST = process.env.BLUFF_HOST || '127.0.0.1';
// deploy.sh stamps the git commit into the packaged package.json as bluffBuild; a local run shows 'dev'.
const BUILD = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).bluffBuild ?? 'dev';
const PORT = Number(process.env.PORT || 8787);

// Settings (task P2-07d). Lewis owns their values; the defaults are the approved design, as of
// 2026-11-13: the 2 s cap, the retry after 2.5 s with no first token, no hold.
const setting = (name, fallback) => (process.env[name] === undefined || process.env[name] === '' ? fallback : Number(process.env[name]));
const INTERVAL_MS = setting('BLUFF_ANALYSER_INTERVAL_MS', MIN_INTERVAL_MS) || MIN_INTERVAL_MS; // Never 0: the cap stays.
const RETRY_AFTER_MS = setting('BLUFF_ANALYSER_RETRY_MS', DEFAULT_RETRY_MS);
const HOLD_MS = setting('BLUFF_READY_HOLD_MS', 0);

// The limits (plan task 6). Each must be a whole number above 0, or the API does not start.
const LIMITS = {
  capSeconds: setting('USAGE_CAP_SECONDS', DEFAULT_LIMITS.capSeconds),
  maxSessions: setting('MAX_SESSIONS', DEFAULT_LIMITS.maxSessions),
  maxSessionSeconds: setting('MAX_SESSION_SECONDS', DEFAULT_LIMITS.maxSessionSeconds),
};
for (const [name, value] of Object.entries(LIMITS)) {
  if (!Number.isInteger(value) || value <= 0) {
    console.log(`The ${name} limit must be a whole number above 0.`);
    process.exit(1);
  }
}

let mode;
try {
  mode = loggingMode(process.env);
} catch (error) {
  console.log(error.message);
  process.exit(1);
}
for (const name of ['ELEVENLABS_API_KEY', 'ANTHROPIC_API_KEY', 'PGHOST', 'PGDATABASE', 'BLUFF_APP_DB_PASSWORD']) {
  if (!process.env[name]) {
    console.log(`${name} is not set. Start the API with: bash infra/api-local.sh`);
    process.exit(1);
  }
}

const pool = appPool();
const settings = { intervalMs: INTERVAL_MS, retryAfterMs: RETRY_AFTER_MS, holdMs: HOLD_MS, showText: mode.showText, apiKey: process.env.ELEVENLABS_API_KEY };
const server = createApi({
  testPass: process.env.BLUFF_TEST_PASS,
  isEntitled: (userId) => isEntitled(pool, userId),
  usage: {
    secondsUsed: (userId, period) => secondsUsed(pool, userId, period),
    add: (userId, period, seconds) => addSeconds(pool, userId, period, seconds),
  },
  startSession: (client, id, { onForwarded }) => startSession(client, id, { settings, onForwarded }),
  limits: LIMITS,
  trustProxy: process.env.BLUFF_TRUST_PROXY === '1',
  build: BUILD,
});

server.listen(PORT, HOST, () => {
  console.log(`Listening on ${HOST}:${PORT}; build ${BUILD}; analyser cap ${INTERVAL_MS} ms, retry ${RETRY_AFTER_MS ? `after ${RETRY_AFTER_MS} ms` : 'off'}, `
    + `hold ${HOLD_MS ? `${HOLD_MS} ms` : 'off'}, test pass ${process.env.BLUFF_TEST_PASS ? 'configured' : 'NOT configured (all connections refused)'}, `
    + `transcript logging ${mode.showText ? 'ON (local debug)' : 'off'}; cap ${LIMITS.capSeconds} s a month, `
    + `${LIMITS.maxSessions} sessions at once, ${LIMITS.maxSessionSeconds} s a session; `
    + `client address from ${process.env.BLUFF_TRUST_PROXY === '1' ? 'X-Forwarded-For (rightmost)' : 'the socket'}`);
});
