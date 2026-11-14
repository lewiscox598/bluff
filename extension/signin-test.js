// Test-only page for plan task 2: proves launchWebAuthFlow with PKCE against the External ID tenant.
// Lewis opens chrome-extension://<id>/signin-test.html and signs in himself. The page shows only
// non-secret claims, never the token itself. "Copy access token" is for infra/README.md step 2's
// local check, which also never prints it.
import { AUTH, isConfigured } from './auth-config.js';
import { authorizeUrl, challengeFor, codeFromRedirect, randomString, tokenRequestBody } from './pkce.js';

const out = document.getElementById('out');
const show = (lines) => { out.textContent = lines.join('\n'); };

function claimsOf(token) {
  const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(part));
}

async function endpoints() {
  const response = await fetch(AUTH.metadataUrl);
  if (!response.ok) throw new Error(`Could not read the tenant's metadata: HTTP ${response.status}`);
  const metadata = await response.json();
  return { authorizationEndpoint: metadata.authorization_endpoint, tokenEndpoint: metadata.token_endpoint };
}

async function signIn(interactive) {
  if (!isConfigured()) throw new Error('auth-config.js still has placeholders. Paste the values from step 2 first.');
  const { authorizationEndpoint, tokenEndpoint } = await endpoints();
  const redirectUri = chrome.identity.getRedirectURL();
  const verifier = randomString();
  const state = randomString(16);
  const url = authorizeUrl({
    authorizationEndpoint, clientId: AUTH.clientId, scope: AUTH.apiScope, redirectUri,
    challenge: await challengeFor(verifier), state, prompt: interactive ? undefined : 'none',
  });

  let redirect;
  try {
    redirect = await chrome.identity.launchWebAuthFlow(interactive
      ? { url, interactive: true }
      : { url, interactive: false, abortOnLoadForNonInteractive: false, timeoutMsAfterLoad: 10000 });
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

  const expiresAt = Date.now() + body.expires_in * 1000;
  await chrome.storage.session.set({ accessToken: body.access_token, expiresAt });
  const c = claimsOf(body.access_token);
  show([
    `${interactive ? 'Signed in' : 'Renewed silently'} at ${new Date().toLocaleTimeString('en-GB')}.`,
    `Refresh token returned: ${body.refresh_token ? 'yes (not kept)' : 'no'}`,
    `Token lasts: ${Math.round(body.expires_in / 60)} minutes`,
    `Claims: ver ${c.ver}, aud ${c.aud}, scp ${c.scp}, iss ${c.iss}`,
  ]);
}

const run = (fn) => () => fn().catch((error) => show([`Failed: ${error.message}`]));

document.getElementById('sign-in').addEventListener('click', run(() => signIn(true)));
document.getElementById('renew').addEventListener('click', run(() => signIn(false)));
document.getElementById('copy').addEventListener('click', run(async () => {
  const { accessToken } = await chrome.storage.session.get('accessToken');
  if (!accessToken) throw new Error('No token yet. Sign in first.');
  await navigator.clipboard.writeText(accessToken);
  show(['Access token copied. Run the check in step 2, then copy something else to clear the clipboard.']);
}));
document.getElementById('sign-out').addEventListener('click', run(async () => {
  await chrome.storage.session.remove(['accessToken', 'expiresAt']);
  show(['Token forgotten.']);
}));
