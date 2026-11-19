// The site's server side for sign-in and the account page (task P3-09b): settings, the database as
// bluff_app, Stripe, and the steps the route handlers share. Settings come from App Service app settings,
// the secret ones as Key Vault references (infra/site-settings.sh):
//   BLUFF_SITE_URL        the site's own origin, e.g. https://bluff-site-3e5ed6.azurewebsites.net
//   SESSION_KEY           32 random bytes, base64, made in Key Vault and never printed
//   SITE_KEY_ID, SITE_CERT_X5T_S256   the Key Vault signing key and its certificate's thumbprint (credential.js)
//   PGHOST, PGDATABASE, BLUFF_APP_DB_PASSWORD   the database, as bluff_app
//   STRIPE_RESTRICTED_KEY a restricted test-mode key (rk_test_), for Checkout and the customer portal
//   STRIPE_PRICE_ID       the subscription's price (price_...), the API's own; not secret (task P3-14)
// Nothing here logs a token, a code, a claim, an email address or a Stripe ID.
import pg from 'pg';
import { AUTH } from './auth-config.js';
import { createClient, finishWithReturn, start, SignInError } from './auth.js';
import { keyVaultAssertion } from './credential.js';
import { billingSession } from './billing.js';
import { deleteAccountSteps } from './deletion.js';
import { createLimiter, limited } from './rate-limit.js';
import { NEEDS_INTERACTION, PRACTISE_AUTH_COOKIE, PRACTISE_COOKIE, TOKEN_PAGES, beginToken, completeToken, openToken, practiseOn, tokenFlowOn, webappOn } from './practise.js';
import { AUTH_COOKIE, AUTH_SECONDS, SESSION_COOKIE, SESSION_SECONDS, cookie, newSession, postAllowed, seal, sessionUser } from './session.js';

const need = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
};

export const siteOrigin = () => need('BLUFF_SITE_URL').replace(/\/$/, '');

// BLUFF_SITE_URL is the address every absolute URL for the browser is built on (redirects, Stripe's return
// URLs, the sign-in redirect URI). It must be an origin: https, or http only for this Mac (127.0.0.1 or
// localhost), with no path. Checked when the server starts (instrumentation.js).
export function checkSiteUrl(value = process.env.BLUFF_SITE_URL) {
  let url;
  try { url = new URL(value ?? ''); } catch { throw new Error('BLUFF_SITE_URL is not set to a URL: the site cannot build its links.'); }
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('BLUFF_SITE_URL must be https (http only for 127.0.0.1 or localhost).');
  if (url.pathname !== '/' || url.search || url.hash) throw new Error('BLUFF_SITE_URL must be an origin, with no path.');
  if (['0.0.0.0', '::'].includes(url.hostname)) throw new Error('BLUFF_SITE_URL must be the public address, not 0.0.0.0.');
}
export const sessionKey = () => need('SESSION_KEY');
export const redirectUri = () => `${siteOrigin()}/auth/callback`;

let clientPromise = null;
export function authClient() {
  clientPromise ??= createClient({
    clientAssertion: keyVaultAssertion({
      keyId: need('SITE_KEY_ID'), x5tS256: need('SITE_CERT_X5T_S256'), fallbackTokenEndpoint: `${AUTH.authority}oauth2/v2.0/token`,
    }),
  });
  return clientPromise;
}

let pool = null;
function db() {
  if (!pool) {
    pool = new pg.Pool({
      host: need('PGHOST'), database: need('PGDATABASE'), user: 'bluff_app', password: need('BLUFF_APP_DB_PASSWORD'),
      ssl: { rejectUnauthorized: true }, max: 5,
    });
    pool.on('error', (error) => console.log(`site database pool: ${error.message}`));
  }
  return pool;
}

// The user for a verified subject, created with a subscription (status none) on first sign-in, through
// sign_in_user (migration 005), the only way bluff_app can find a user by subject.
export async function userFor(subject, database = db()) {
  const { rows } = await database.query('SELECT sign_in_user($1) AS id', [subject]);
  return rows[0].id;
}

// The signed-in user's subscription, read under row-level security as that user only.
export async function subscriptionOf(uid, database = db()) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [uid]);
    const { rows } = await client.query('SELECT status, stripe_customer_id, stripe_subscription_id, current_period_end FROM subscriptions WHERE user_id = $1', [uid]);
    await client.query('COMMIT');
    return rows[0] ?? null;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// The signed-in user's ID from the request's cookie, or null.
export function currentUser(cookieValue) {
  try { return sessionUser(cookieValue, sessionKey()); } catch { return null; }
}

// Where sign-in may return to (task P4-17): a fixed list chosen by a short key, never a URL or path from the
// request. The key is sealed in the sign-in cookie; an unknown or missing key returns to /account.
export const SIGN_IN_RETURNS = Object.freeze({ delete: '/delete-account' });
export const returnKey = (key) => (typeof key === 'string' && Object.hasOwn(SIGN_IN_RETURNS, key) ? key : undefined);
export const returnPath = (key) => (returnKey(key) ? SIGN_IN_RETURNS[key] : '/account');

// GET /auth/sign-up and /auth/log-in: off to the tenant, with this browser's sign-in cookie.
export async function beginSignIn(signUp, deps = {}, next) {
  const client = await (deps.client ?? authClient());
  const { url, cookieValue } = await start(client, { redirectUri: deps.redirectUri ?? redirectUri(), signUp, keyBase64: deps.key ?? sessionKey(), next: returnKey(next) });
  return { location: url, setCookies: [cookie(AUTH_COOKIE, cookieValue, AUTH_SECONDS)] };
}

// GET /auth/callback: the session for this browser, or back to the log-in page with a problem. The reason
// logged is the SignInError's own words, which hold no token or user detail.
export async function completeSignIn(query, authCookie, deps = {}) {
  const clear = cookie(AUTH_COOKIE, '', 0);
  const log = deps.log ?? console.log;
  try {
    const client = await (deps.client ?? authClient());
    const key = deps.key ?? sessionKey();
    const { subject, next } = await finishWithReturn(client, { query, cookieValue: authCookie, redirectUri: deps.redirectUri ?? redirectUri(), keyBase64: key, log });
    const uid = await (deps.userFor ?? userFor)(subject);
    log('sign-in: signed in');
    return { location: returnPath(next), setCookies: [clear, cookie(SESSION_COOKIE, seal(newSession(uid), key), SESSION_SECONDS)] };
  } catch (error) {
    // A deleted account whose sign-in account is not removed yet: sign_in_user refuses it (migration 006).
    if (error?.message === 'account deleted') {
      log('sign-in: refused: account deleted');
      return { location: '/log-in?problem=deleted', setCookies: [clear] };
    }
    log(error instanceof SignInError ? `sign-in: refused: ${error.message}` : `sign-in: failed: ${error.constructor?.name ?? 'Error'}`);
    return { location: '/log-in?problem=sign-in', setCookies: [clear] };
  }
}

// POST /account/checkout and /account/portal (lib/billing.js): only from this site, with the session's CSRF
// token, for the signed-in user. Stripe is test mode only: a key that is not rk_test_ turns billing off.
const json = (status, body, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// The signed-in user behind a POST from this site with the session's CSRF token, or null.
function postingUser(request) {
  const cookieValue = request.cookies.get(SESSION_COOKIE)?.value;
  const allowed = postAllowed({
    origin: request.headers.get('origin'), siteOrigin: siteOrigin(), cookieValue, token: request.headers.get('x-csrf-token') ?? undefined, keyBase64: sessionKey(),
  });
  return allowed ? currentUser(cookieValue) : null;
}

// One limiter for the process (lib/rate-limit.js). The 429 response, or null to go on.
const limiter = createLimiter();
export function rateLimited(route, request, uid = null) {
  return limited(limiter, route, request.headers, uid);
}

// Stripe with the restricted test-mode key, or null when billing is off.
export async function stripeClient() {
  const key = process.env.STRIPE_RESTRICTED_KEY ?? '';
  if (!/^rk_test_/.test(key)) return null;
  const { default: Stripe } = await import('stripe');
  return new Stripe(key, { apiVersion: '2026-10-28.endive' });
}

export async function billingRoute(kind, request, deps = {}) {
  const uid = postingUser(request);
  const tooMany = rateLimited(kind, request, uid); // every attempt counts against its address, and its user if signed in
  if (tooMany) return tooMany;
  if (!uid) return json(403, { error: 'forbidden' });
  const stripe = deps.stripe ?? await stripeClient();
  if (!stripe) return json(503, { error: 'billing is off' });
  let subscription;
  try { subscription = await (deps.subscriptionOf ?? subscriptionOf)(uid); } catch (error) {
    console.log(`account: ${kind} failed: ${error.constructor?.name ?? 'Error'}`);
    return json(500, { error: 'failed' });
  }
  const { status, body } = await billingSession(kind, { uid, subscription, stripe, priceId: process.env.STRIPE_PRICE_ID, origin: siteOrigin(), log: deps.log });
  return json(status, body);
}

// The signed-in user's account goes (migration 006), under row-level security as that user only.
export async function deleteAccountRow(uid, database = db()) {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [uid]);
    await client.query('SELECT delete_account($1)', [uid]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// POST /account/delete (task P3-10c, lib/deletion.js): this site's origin, the session's CSRF token, and the
// body {"confirm":"DELETE"}, which the page sends only after the user types DELETE. On success the session
// cookie is cleared.
export async function deleteAccountRoute(request, deps = {}) {
  const uid = postingUser(request);
  const tooMany = rateLimited('delete', request, uid);
  if (tooMany) return tooMany;
  if (!uid) return json(403, { error: 'forbidden' });
  const body = await request.json().catch(() => null);
  if (body?.confirm !== 'DELETE') return json(400, { error: 'not confirmed' });
  let subscription;
  try { subscription = await (deps.subscriptionOf ?? subscriptionOf)(uid); } catch (error) {
    console.log(`account: deletion failed: ${error.constructor?.name ?? 'Error'}`);
    return json(500, { error: 'could not finish' });
  }
  const stripe = deps.stripe !== undefined ? deps.stripe : await stripeClient();
  const { status, body: answer } = await deleteAccountSteps({
    uid, subscription, stripe, deleteRow: deps.deleteRow ?? deleteAccountRow, log: deps.log,
  });
  return json(status, answer, status === 200 ? { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) } : {});
}

// ---- Practise mode's token (task P4-21; lib/practise.js). Every step answers 404 while BLUFF_PRACTISE is off.
const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
export const practiseRedirectUri = () => `${siteOrigin()}/practise/token/callback`;

// GET /practise/token/start[?next=listen]: the signed-in user, off to the tenant for the API's scope. The
// in-progress cookie says whether this attempt is the interactive one (s or i), so a silent attempt falls back
// to it once, never more, and which page to return to (p for /practise, l for /listen, task P4-09).
const pageKey = (next, env) => (next === 'listen' && webappOn(env) ? 'l' : practiseOn(env) ? 'p' : 'l');
export async function beginPractiseToken(request, deps = {}) {
  if (!tokenFlowOn(deps.env)) return { notFound: true };
  if (!currentUser(request.cookies.get(SESSION_COOKIE)?.value)) return { location: '/log-in', setCookies: [] };
  const interactive = request.nextUrl.searchParams.get('interactive') === '1';
  const page = pageKey(request.nextUrl.searchParams.get('next'), deps.env);
  const client = await (deps.client ?? authClient());
  const { url, cookieValue } = await beginToken(client, { redirectUri: deps.redirectUri ?? practiseRedirectUri(), keyBase64: deps.key ?? sessionKey(), interactive });
  return { location: url, setCookies: [cookie(PRACTISE_AUTH_COOKIE, `${interactive ? 'i' : 's'}${page}.${cookieValue}`, AUTH_SECONDS)] };
}

// GET /practise/token/callback: the token kept for the page, or back to /practise with a problem.
export async function completePractiseToken(request, deps = {}) {
  if (!tokenFlowOn(deps.env)) return { notFound: true };
  const log = deps.log ?? console.log;
  const clear = cookie(PRACTISE_AUTH_COOKIE, '', 0);
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const saved = request.cookies.get(PRACTISE_AUTH_COOKIE)?.value ?? '';
  const [modeAndPage, ...rest] = saved.split('.');
  const mode = modeAndPage.charAt(0);
  const back = TOKEN_PAGES[modeAndPage.charAt(1)] ?? '/practise';
  if (mode === 's' && NEEDS_INTERACTION.has(query.error)) {
    log('practise: token needs an interactive sign-in');
    return { location: `/practise/token/start?interactive=1${back === '/listen' ? '&next=listen' : ''}`, setCookies: [clear] };
  }
  try {
    const client = await (deps.client ?? authClient());
    const { sealed, maxAge } = await completeToken(client, {
      query, cookieValue: rest.join('.'), redirectUri: deps.redirectUri ?? practiseRedirectUri(), keyBase64: deps.key ?? sessionKey(),
      sessionUid: currentUser(request.cookies.get(SESSION_COOKIE)?.value), userFor: deps.userFor ?? userFor, log,
    });
    log('practise: token kept');
    return { location: back, setCookies: [clear, cookie(PRACTISE_COOKIE, sealed, maxAge)] };
  } catch (error) {
    log(error instanceof SignInError ? `practise: token refused: ${error.message}` : `practise: token failed: ${error.constructor?.name ?? 'Error'}`);
    return { location: `${back}?problem=token`, setCookies: [clear] };
  }
}

// POST /practise/token: { token, expiresAt } for the page, or { needsToken: true } when it must fetch one.
export function practiseTokenRoute(request, deps = {}) {
  if (!tokenFlowOn(deps.env)) return notFound();
  const uid = postingUser(request);
  const tooMany = rateLimited('practise-token', request, uid);
  if (tooMany) return tooMany;
  if (!uid) return json(403, { error: 'forbidden' });
  const kept = openToken(request.cookies.get(PRACTISE_COOKIE)?.value, deps.key ?? sessionKey());
  if (!kept || kept.uid !== uid) return json(200, { needsToken: true });
  return json(200, { token: kept.token, expiresAt: kept.exp * 1000 });
}
