// Signing the extension in to Bluff's External ID tenant (plan task 2; task P3-09b): the authorisation code
// flow with PKCE in Chrome's sign-in window, proven on the test page. Only the access token and its expiry
// are kept, in chrome.storage.session (memory only, cleared when Chrome closes). Accounts are created on
// the website in a normal tab, not here: sign-up inside Chrome's sign-in window lost the email between steps
// (DECISIONS.md, P3-02d). The token signs in to the API (task P3-14, credentials.js); a development copy's
// test pass, if set, is used instead.
import { AUTH, isConfigured } from './auth-config.js';
import { accountOf } from './credentials.js';
import { authorizeUrl, challengeFor, codeFromRedirect, endpointsFor, randomString, tokenRequestBody, webAuthFlowDetails } from './pkce.js';

// The scopes asked for: the API's, and openid and profile, so the token answer carries an ID token whose
// claims hold the address shown in the panel's account line (task P3-16). The site asks this tenant for
// openid and profile already. If the tenant refuses them for the extension (consent or scope errors), sign-in
// is tried again with the API scope alone, as before P3-16, and that is remembered for the browser session.
export const SCOPES_WITH_ACCOUNT = `${AUTH.apiScope} openid profile`;
const REFUSED_SCOPES = /invalid_scope|consent_required|AADSTS65001|AADSTS70011|AADSTS650\d\d/;

// Signs in (interactive) or renews silently, stores the token (and the account's address, if there is one),
// and returns { expiresIn, refreshToken } and the access token's claims for the test page. Throws with a
// plain reason. The address is kept only in chrome.storage.session: never sent to the API, never logged.
export async function signIn(interactive) {
  const { apiScopeOnly } = await chrome.storage.session.get('apiScopeOnly');
  try {
    return await signInWith(interactive, apiScopeOnly ? AUTH.apiScope : SCOPES_WITH_ACCOUNT);
  } catch (error) {
    if (apiScopeOnly || !REFUSED_SCOPES.test(error.message)) throw error;
    await chrome.storage.session.set({ apiScopeOnly: true });
    return signInWith(interactive, AUTH.apiScope);
  }
}

async function signInWith(interactive, scope) {
  if (!isConfigured()) throw new Error('auth-config.js still has placeholders.');
  const { authorizationEndpoint, tokenEndpoint } = endpointsFor(AUTH.authority);
  const redirectUri = chrome.identity.getRedirectURL();
  if (redirectUri !== AUTH.redirectUri) throw new Error(`This copy of Bluff has the ID for ${redirectUri}, not the registered ${AUTH.redirectUri}. Reload the unpacked extension.`);
  const verifier = randomString();
  const state = randomString(16);
  const url = authorizeUrl({
    authorizationEndpoint, clientId: AUTH.clientId, scope, redirectUri,
    challenge: await challengeFor(verifier), state, prompt: interactive ? undefined : 'none',
  });
  let redirect;
  try {
    redirect = await chrome.identity.launchWebAuthFlow(webAuthFlowDetails(url, interactive));
  } catch (error) {
    throw new Error(`launchWebAuthFlow failed: ${error.message}`);
  }
  const code = codeFromRedirect(redirect, state, redirectUri);
  let response;
  try {
    response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenRequestBody({ clientId: AUTH.clientId, scope, redirectUri, code, verifier }),
    });
  } catch (error) {
    // A CORS refusal from the token endpoint shows up here, as a network error with no status.
    throw new Error(`Token request was blocked before a response (likely CORS): ${error.message}`);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Token request refused: HTTP ${response.status} ${body.error ?? ''} ${body.error_description?.split('\r\n')[0] ?? ''}`);
  // The ID token came straight from the tenant's token endpoint over TLS, and is read only for display.
  let account = null;
  try { account = body.id_token ? accountOf(claimsOf(body.id_token)) : null; } catch { account = null; }
  await chrome.storage.session.set({ accessToken: body.access_token, expiresAt: Date.now() + body.expires_in * 1000, account });
  return { expiresIn: body.expires_in, refreshToken: Boolean(body.refresh_token), claims: claimsOf(body.access_token) };
}

export function claimsOf(token) {
  const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(part));
}

// True while a token that has not expired is held.
export async function isSignedIn(now = Date.now()) {
  const { accessToken, expiresAt } = await chrome.storage.session.get(['accessToken', 'expiresAt']);
  return Boolean(accessToken) && expiresAt > now;
}

// Signs out of the extension only: the stored token and address go, so nothing renews it silently and the
// panel shows the signed-out view. Microsoft's own sign-in session is not ended (local only, task P3-16), so
// pressing Sign in again may not ask for the password.
export async function signOut() {
  await chrome.storage.session.remove(['accessToken', 'expiresAt', 'account']);
}
