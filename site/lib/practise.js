// Practise mode on the website (task P4-21; design: docs/P4-21_PRACTISE_MODE.md): the settings, and the
// short-lived API token for the signed-in user.
//
// Settings (App Service app settings, plain values):
//   BLUFF_PRACTISE   "on" shows /practise and its routes; anything else hides them (404), the default until
//                    Lewis and the solicitor sign off the notice
//   BLUFF_API_URL    the API's websocket address (wss://...), for the page and its CSP connect-src
//
// The token: the page needs an External ID access token for the API (the same audience, issuer and checks as
// the extension's). The site's session keeps no token, so GET /practise/token/start runs the authorisation
// code flow for the API's scope, silently (prompt=none) while the tenant still knows the browser, and once
// interactively if it does not. The callback checks the answer is for the signed-in user and keeps the token
// in __Host-bluff-practise, encrypted (AES-256-GCM, a key derived from SESSION_KEY), HttpOnly, until it
// expires (an hour at most). POST /practise/token (this site's origin, the CSRF token, rate-limited) hands
// it to the page. Nothing here logs a token, a code, a claim or an ID.
import crypto from 'node:crypto';
import { AUTH } from './auth-config.js';
import { SignInError, finishWithToken, start } from './auth.js';

export const PRACTISE_COOKIE = '__Host-bluff-practise';
export const PRACTISE_AUTH_COOKIE = '__Host-bluff-practise-auth';
export const TOKEN_MAX_SECONDS = 3600;
export const TOKEN_SCOPES = ['openid', AUTH.apiScope];

export const practiseOn = (env = process.env) => env.BLUFF_PRACTISE === 'on';
// The web app (task P4-09): /listen, hidden unless BLUFF_WEBAPP is "on". It uses the same token flow.
export const webappOn = (env = process.env) => env.BLUFF_WEBAPP === 'on';
// The pages that use the token, and where the flow returns to.
export const TOKEN_PAGES = { p: '/practise', l: '/listen' };
export const tokenFlowOn = (env = process.env) => practiseOn(env) || webappOn(env);

// The API's websocket address: wss, or ws only for this Mac. Null when unset or not a websocket address.
export function apiUrl(value = process.env.BLUFF_API_URL) {
  let url;
  try { url = new URL(value ?? ''); } catch { return null; }
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if (url.protocol !== 'wss:' && !(local && url.protocol === 'ws:')) return null;
  if (url.pathname !== '/' || url.search || url.hash) return null;
  return url.origin.replace(/^http/, 'ws');
}

function tokenKey(keyBase64) {
  const base = Buffer.from(keyBase64 ?? '', 'base64');
  if (base.length < 32) throw new Error('SESSION_KEY must be at least 32 random bytes, base64.');
  return Buffer.from(crypto.hkdfSync('sha256', base, Buffer.alloc(0), 'bluff practise token', 32));
}

// { uid, token, exp } sealed with AES-256-GCM: iv, ciphertext and tag, base64url.
export function sealToken(value, keyBase64) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(keyBase64), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
}

// The value, or null if it was altered, is the wrong shape or has expired.
export function openToken(text, keyBase64, now = Date.now()) {
  if (typeof text !== 'string' || text.length > 12000) return null;
  try {
    const raw = Buffer.from(text, 'base64url');
    if (raw.length < 12 + 16 + 2) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(keyBase64), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    const value = JSON.parse(Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString('utf8'));
    if (typeof value?.uid !== 'string' || typeof value.token !== 'string' || typeof value.exp !== 'number' || value.exp * 1000 <= now) return null;
    return value;
  } catch { return null; }
}

// GET /practise/token/start: off to the tenant for the API's scope. Silent first; interactive once if asked.
export async function beginToken(client, { redirectUri, keyBase64, interactive = false, now = Date.now() }) {
  return start(client, { redirectUri, keyBase64, now, scopes: TOKEN_SCOPES, prompt: interactive ? undefined : 'none' });
}

// The errors that mean the tenant needs the person to sign in again (prompt=none could not be honoured).
export const NEEDS_INTERACTION = new Set(['login_required', 'interaction_required', 'consent_required']);

// GET /practise/token/callback: { uid, sealed, maxAge } for the signed-in user, or a SignInError.
// userFor: subject -> the internal user ID (the same lookup sign-in uses).
export async function completeToken(client, { query, cookieValue, redirectUri, keyBase64, sessionUid, userFor, now = Date.now(), log = console.log }) {
  if (!sessionUid) throw new SignInError('not signed in');
  const { subject, accessToken, expiresAt } = await finishWithToken(client, { query, cookieValue, redirectUri, keyBase64, now, log, scopes: TOKEN_SCOPES });
  const uid = await userFor(subject);
  if (uid !== sessionUid) throw new SignInError('the token is for another account');
  const exp = Math.floor(Math.min(expiresAt, now + TOKEN_MAX_SECONDS * 1000) / 1000);
  const maxAge = exp - Math.floor(now / 1000);
  if (maxAge < 60) throw new SignInError('the token is about to expire');
  return { sealed: sealToken({ uid, token: accessToken, exp }, keyBase64), maxAge };
}
