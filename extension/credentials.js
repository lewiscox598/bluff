// What the extension signs in to the API with (task P3-14), and when it renews. Pure, so it is tested in
// Node (proxy/extension-credentials.test.js).
//
// A development copy can hold a test pass (in chrome.storage.local, from the options page); if one is set it
// wins, so testing does not depend on sign-in. Otherwise the signed-in user's access token is sent (from
// chrome.storage.session, memory only). Neither is ever logged.

// The token is renewed silently this long before it expires, and a failed renewal is tried again this often
// until it expires. The API closes a connection with 4401 if its token runs out.
export const RENEW_BEFORE_MS = 5 * 60_000;
export const RETRY_MS = 60_000;

// local: { testPass }, session: { accessToken, expiresAt }. Gives { testPass } or { token, expiresAt }, or null
// when there is nothing usable (no pass, and no token or one that has expired).
export function credentialFrom(local = {}, session = {}, now = Date.now()) {
  if (typeof local.testPass === 'string' && local.testPass) return { testPass: local.testPass };
  if (typeof session.accessToken === 'string' && session.accessToken && session.expiresAt > now) {
    return { token: session.accessToken, expiresAt: session.expiresAt };
  }
  return null;
}

// The first message on a socket for a credential. extra: for example { mode: 'review' }.
export function authMessage(credential, extra = {}) {
  if (credential?.testPass) return { type: 'auth', pass: credential.testPass, ...extra };
  if (credential?.token) return { type: 'auth', token: credential.token, ...extra };
  return null;
}

// Milliseconds until a token expiring at expiresAt should be renewed: RENEW_BEFORE_MS ahead, or at once.
export function renewDelay(expiresAt, now = Date.now()) {
  return Math.max(0, expiresAt - RENEW_BEFORE_MS - now);
}

// True if the token should be renewed before it is used to start something (it is within the window).
export function needsRenewal(expiresAt, now = Date.now()) {
  return renewDelay(expiresAt, now) === 0;
}

// The signed-in person's email address, from the ID token's claims (task P3-16), for the panel's account line
// only: never sent to the API, never logged. External ID gives `email` only if the account has one, so
// `preferred_username` is used when it is an address; otherwise null, and the panel says just "Signed in".
// https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference
export function accountOf(claims = {}) {
  const looksLikeEmail = (v) => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  if (looksLikeEmail(claims.email)) return claims.email;
  if (looksLikeEmail(claims.preferred_username)) return claims.preferred_username;
  return null;
}
