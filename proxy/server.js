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
//   STRIPE_RESTRICTED_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_ID, BLUFF_PUBLIC_URL, BLUFF_BILLING_DB_PASSWORD
//                                           billing in Stripe test mode (plan task 8); if any is missing, or the
//                                           key is not a restricted test key (rk_test_), billing is off
//   USAGE_CAP_SECONDS (72000), MAX_SESSIONS (15), MAX_SESSION_SECONDS (10800)  the limits (plan task 6)
import { readFileSync } from 'node:fs';
import { DEFAULT_RETRY_MS, MIN_INTERVAL_MS, analyserPrompt, kindsSettings, namesFor } from './analyser.js';
import Stripe from 'stripe';
import { createApi, createRateLimiter, siteOrigin } from './api.js';
import { createBilling } from './billing.js';
import { billingPool, createBillingStore } from './db/billing.js';
import { DEFAULT_LIMITS } from './limits.js';
import { addSeconds, appPool, billingPeriod, hasConsent, isEntitled, recordConsent, secondsUsed, signInUser, stripeCustomerId } from './db/connect.js';
import { createTokenVerifier } from './token.js';
import { loggingMode, startSession } from './session.js';
import { createVerifier, verifierSettings } from './verifier.js';
import { fairSettings } from './review.js';
import { createOutliner, mapSettings } from './outline.js';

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
const limiter = createRateLimiter(); // wrong passes, shared by the websocket and the billing routes

// Stripe, test mode only. The API version is pinned to the one stripe 23.1.0 was built for.
const STRIPE_API_VERSION = '2026-10-28.endive';
const billingEnv = ['STRIPE_RESTRICTED_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_ID', 'BLUFF_PUBLIC_URL', 'BLUFF_BILLING_DB_PASSWORD'];
const missing = billingEnv.filter((name) => !process.env[name]);
let billingState;
let configured = false;
if (missing.length) {
  billingState = `off (not set: ${missing.join(', ')})`;
} else if (!/^rk_test_/.test(process.env.STRIPE_RESTRICTED_KEY) || !/^whsec_/.test(process.env.STRIPE_WEBHOOK_SECRET)) {
  // Also what happens when a Key Vault reference has not resolved yet: the setting is the literal
  // @Microsoft.KeyVault(...) text. deploy.sh restarts the app once if billing is off.
  billingState = 'off (the Stripe key must be a restricted test key, rk_test_, and the webhook secret whsec_)';
} else {
  billingState = 'on (Stripe test mode)';
  configured = true;
}
// The billing routes exist either way; while billing is off they answer 503.
const billing = createBilling({
  stripe: configured ? new Stripe(process.env.STRIPE_RESTRICTED_KEY, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 2, timeout: 20000 }) : null,
  webhookSecret: configured ? process.env.STRIPE_WEBHOOK_SECRET : null,
  priceId: process.env.STRIPE_PRICE_ID,
  publicUrl: process.env.BLUFF_PUBLIC_URL?.replace(/\/$/, ''),
  testPass: process.env.BLUFF_TEST_PASS,
  limiter,
  trustProxy: process.env.BLUFF_TRUST_PROXY === '1',
  store: configured ? createBillingStore(billingPool()) : null,
  customerId: (userId) => stripeCustomerId(pool, userId),
});
// The second stage (task P3-13d): off unless BLUFF_VERIFIER is sonnet or opus. A bad value stops the start.
// The fair version and a question to ask (task P4-18): off unless BLUFF_FAIR=on. A bad value stops the start.
// The website's origin (task P4-21), for practise mode: unset, only the extension may connect.
let verification;
let fair;
let site;
let kinds;
let mapOn;
let webapp;
let phone;
try {
  verification = verifierSettings(process.env);
  fair = fairSettings(process.env);
  site = siteOrigin(process.env.BLUFF_SITE_ORIGIN);
  // Other kinds of note (task P4-22), by family; none by default.
  kinds = kindsSettings(process.env);
  // The argument map (task P4-22d): off unless BLUFF_MAP=on.
  mapOn = mapSettings(process.env);
  // The web app (task P4-09): with BLUFF_WEBAPP=on the website may also listen and review, by token.
  if (!['on', 'off', undefined].includes(process.env.BLUFF_WEBAPP)) throw new Error(`BLUFF_WEBAPP must be on or off, not "${process.env.BLUFF_WEBAPP}".`);
  webapp = process.env.BLUFF_WEBAPP === 'on';
  // The phone app (task P4-14): with BLUFF_PHONE=on a connection with no Origin may listen and review, by token.
  if (!['on', 'off', undefined].includes(process.env.BLUFF_PHONE)) throw new Error(`BLUFF_PHONE must be on or off, not "${process.env.BLUFF_PHONE}".`);
  phone = process.env.BLUFF_PHONE === 'on';
} catch (error) {
  console.log(error.message);
  process.exit(1);
}
const verifier = verification.model ? createVerifier({ model: verification.model }) : null;
const settings = { intervalMs: INTERVAL_MS, retryAfterMs: RETRY_AFTER_MS, holdMs: HOLD_MS, showText: mode.showText, apiKey: process.env.ELEVENLABS_API_KEY };
const server = createApi({
  review: { fair, map: mapOn },
  testPass: process.env.BLUFF_TEST_PASS,
  siteOrigin: site,
  webapp,
  phone,
  isEntitled: (userId) => isEntitled(pool, userId),
  billingPeriod: (userId) => billingPeriod(pool, userId),
  http: billing,
  limiter,
  usage: {
    secondsUsed: (userId, period) => secondsUsed(pool, userId, period),
    add: (userId, period, seconds) => addSeconds(pool, userId, period, seconds),
  },
  consent: {
    has: (userId, version) => hasConsent(pool, userId, version),
    record: (userId, version) => recordConsent(pool, userId, version),
  },
  startSession: (client, id, { onForwarded, userId, practise = false }) => startSession(client, id, {
    settings, onForwarded, floor: verification.floor,
    ...((families) => ({ prompt: analyserPrompt(families, { practise }), names: namesFor(families) }))(practise ? kinds.practise : kinds.listening),
    ...(mapOn && !practise ? { outliner: createOutliner } : {}), verify: verifier ? (flag, context) => verifier(flag, context, userId) : null,
  }),
  // Sign-in (task P3-14): tokens from Bluff's External ID tenant (auth-config.js), users by object ID.
  verifyToken: createTokenVerifier(),
  users: { forSubject: (subject) => signInUser(pool, subject) },
  limits: LIMITS,
  trustProxy: process.env.BLUFF_TRUST_PROXY === '1',
  build: BUILD,
});

server.listen(PORT, HOST, () => {
  // Short lines: App Service's log cuts each line at about 255 characters, so nothing that carries state may
  // sit at the end of a long one (task P3-08).
  console.log(`Listening on ${HOST}:${PORT}; build ${BUILD}`);
  console.log(`Analyser: cap ${INTERVAL_MS} ms, retry ${RETRY_AFTER_MS ? `after ${RETRY_AFTER_MS} ms` : 'off'}, hold ${HOLD_MS ? `${HOLD_MS} ms` : 'off'}`);
  console.log(`Access: sign-in tokens on; test pass ${process.env.BLUFF_TEST_PASS ? 'configured (development)' : 'not configured (pass refused)'}; `
    + `client address from ${process.env.BLUFF_TRUST_PROXY === '1' ? 'X-Forwarded-For (rightmost)' : 'the socket'}`);
  console.log(`Practise mode: ${site ? 'website origin accepted' : 'off (no BLUFF_SITE_ORIGIN)'}`);
  console.log(`Argument map: ${mapOn ? 'on' : 'off'}; web app: ${webapp ? 'on' : 'off'}; phone app: ${phone ? 'on' : 'off'}`);
  console.log(`Other kinds: listening ${kinds.listening.join(', ') || 'none'}; practise ${kinds.practise.join(', ') || 'none'}`);
  console.log(`Limits: ${LIMITS.capSeconds} s a month, ${LIMITS.maxSessions} sessions at once, ${LIMITS.maxSessionSeconds} s a session`);
  console.log(`Logging: transcript text ${mode.showText ? 'ON (local debug)' : 'off'}`);
  console.log(`Verifier: ${verification.model ? `${verification.model}, first-stage floor ${verification.floor}` : `off (floor ${verification.floor})`}`);
  console.log(`Billing ${billingState}`);
});
