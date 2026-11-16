// Signing the extension in to Bluff's External ID tenant (plan task 2; task P3-09b): the authorisation code
// flow with PKCE in Chrome's sign-in window, proven on the test page. Only the access token and its expiry
// are kept, in chrome.storage.session (memory only, cleared when Chrome closes). Accounts are created on
// the website in a normal tab, not here: sign-up inside Chrome's sign-in window lost the email between steps
// (DECISIONS.md, P3-02d). The token signs in to the API (task P3-14, credentials.js); a development copy's
// test pass, if set, is used instead.
import { AUTH, isConfigured } from './auth-config.js';
import { authorizeUrl, challengeFor, codeFromRedirect, endpointsFor, randomString, tokenRequestBody, webAuthFlowDetails } from './pkce.js';

// Signs in (interactive) or renews silently, stores the token, and returns { expiresIn, refreshToken } and
// the token's claims for the test page. Throws with a plain reason.
export async function signIn(interactive) {
  if (!isConfigured()) throw new Error('auth-config.js still has placeholders.');
  const { authorizationEndpoint, tokenEndpoint } = endpointsFor(AUTH.authority);
  const redirectUri = chrome.identity.getRedirectURL();
  if (redirectUri !== AUTH.redirectUri) throw new Error(`This copy of Bluff has the ID for ${redirectUri}, not the registered ${AUTH.redirectUri}. Reload the unpacked extension.`);
  const verifier = randomString();
  const state = randomString(16);
  const url = authorizeUrl({
    authorizationEndpoint, clientId: AUTH.clientId, scope: AUTH.apiScope, redirectUri,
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
      body: tokenRequestBody({ clientId: AUTH.clientId, scope: AUTH.apiScope, redirectUri, code, verifier }),
    });
  } catch (error) {
    // A CORS refusal from the token endpoint shows up here, as a network error with no status.
    throw new Error(`Token request was blocked before a response (likely CORS): ${error.message}`);
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Token request refused: HTTP ${response.status} ${body.error ?? ''} ${body.error_description?.split('\r\n')[0] ?? ''}`);
  await chrome.storage.session.set({ accessToken: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 });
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

export async function signOut() {
  await chrome.storage.session.remove(['accessToken', 'expiresAt']);
}
