// The site's sign-in session (task P3-09b; security items 4 and 5).
//
// The session cookie holds only the user's internal ID and its expiry, signed with HMAC-SHA256 under
// SESSION_KEY (32 random bytes, base64, from Key Vault). It is HttpOnly, Secure, SameSite=Lax and named
// with the __Host- prefix, so the browser keeps it to this exact host and path / and never sends it over
// plain HTTP or to scripts. Nothing else about the user (no email, no token) is kept in it.
//
// During sign-in a second short-lived cookie, __Host-bluff-auth, holds the request's state, nonce and PKCE
// verifier, signed the same way, so the callback can check the answer belongs to this browser's request.
//
// CSRF: every POST must carry a token derived from the session (HMAC of its contents) and come from this
// site's own origin. SameSite=Lax already stops cross-site POSTs carrying the cookie; the token and the
// origin check are the second and third layers (OWASP CSRF prevention).
import crypto from 'node:crypto';

export const SESSION_COOKIE = '__Host-bluff-session';
export const AUTH_COOKIE = '__Host-bluff-auth';
export const SESSION_SECONDS = 8 * 3600;
export const AUTH_SECONDS = 10 * 60;

function keyFrom(base64) {
  // An unresolved Key Vault reference arrives as its own text, which would otherwise decode to "enough" bytes.
  if (String(base64 ?? '').startsWith('@Microsoft.KeyVault')) throw new Error('SESSION_KEY is an unresolved Key Vault reference.');
  const key = Buffer.from(base64 ?? '', 'base64');
  if (key.length < 32) throw new Error('SESSION_KEY must be at least 32 random bytes, base64.');
  return key;
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const mac = (key, text) => crypto.createHmac('sha256', key).update(text).digest();

// A signed value: base64url(JSON) "." base64url(HMAC). Only the server can make one.
export function seal(value, keyBase64) {
  const body = b64u(JSON.stringify(value));
  return `${body}.${b64u(mac(keyFrom(keyBase64), body))}`;
}

// The value, or null if the signature is wrong, the shape is wrong or it has expired.
export function unseal(text, keyBase64, now = Date.now()) {
  if (typeof text !== 'string') return null;
  const [body, signature, extra] = text.split('.');
  if (!body || !signature || extra !== undefined) return null;
  const expected = mac(keyFrom(keyBase64), body);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let value;
  try { value = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
  if (!value || typeof value.exp !== 'number' || value.exp * 1000 <= now) return null;
  return value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// The session for a user: { uid, exp } only.
export function newSession(uid, now = Date.now()) {
  if (!UUID.test(uid)) throw new Error('not a user ID');
  return { uid, exp: Math.floor(now / 1000) + SESSION_SECONDS };
}

// The signed-in user's ID from the cookie, or null.
export function sessionUser(cookieValue, keyBase64, now = Date.now()) {
  const value = unseal(cookieValue, keyBase64, now);
  return value && UUID.test(value.uid) && Object.keys(value).length === 2 ? value.uid : null;
}

// Set-Cookie attributes. maxAge 0 deletes.
export function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

// The CSRF token for a session: tied to the session, so it is useless with any other.
export function csrfToken(cookieValue, keyBase64) {
  return b64u(mac(keyFrom(keyBase64), `csrf:${cookieValue}`));
}

// A POST is allowed only from this site's origin, with the session's CSRF token.
export function postAllowed({ origin, siteOrigin, cookieValue, token, keyBase64 }) {
  if (!origin || origin !== siteOrigin) return false;
  if (!cookieValue || typeof token !== 'string') return false;
  const expected = Buffer.from(csrfToken(cookieValue, keyBase64));
  const given = Buffer.from(token);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}
