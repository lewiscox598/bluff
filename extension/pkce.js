// Authorisation code with PKCE for chrome.identity.launchWebAuthFlow (plan task 2).
// Pure functions only, so they can be unit tested without Chrome or the network.

function base64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// 32 random bytes give a 43-character verifier, within PKCE's 43 to 128 (RFC 7636).
export function randomString(byteLength = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function challengeFor(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

// The authorise and token endpoints under an External ID authority, https://<subdomain>.ciamlogin.com/<tenant ID>/,
// as the tenant's metadata document lists them.
export function endpointsFor(authority) {
  const base = authority.endsWith('/') ? authority : `${authority}/`;
  return { authorizationEndpoint: `${base}oauth2/v2.0/authorize`, tokenEndpoint: `${base}oauth2/v2.0/token` };
}

// The details for chrome.identity.launchWebAuthFlow. Only the documented WebAuthFlowDetails properties
// (https://developer.chrome.com/docs/extensions/reference/api/identity): url, interactive, and, for a silent
// renewal, abortOnLoadForNonInteractive and timeoutMsForNonInteractive (both Chrome 113+). Silent renewal
// keeps the window from closing as soon as the first page loads, so the provider's redirects can finish,
// and gives the whole attempt at most timeoutMs.
export const WEB_AUTH_FLOW_PROPERTIES = ['url', 'interactive', 'abortOnLoadForNonInteractive', 'timeoutMsForNonInteractive'];
export function webAuthFlowDetails(url, interactive, timeoutMs = 10000) {
  return interactive
    ? { url, interactive: true }
    : { url, interactive: false, abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: timeoutMs };
}

export function authorizeUrl({ authorizationEndpoint, clientId, scope, redirectUri, challenge, state, prompt }) {
  const url = new URL(authorizationEndpoint);
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...(prompt ? { prompt } : {}),
  }).toString();
  return url.toString();
}

// The URL Chrome hands back when the provider redirects to https://<id>.chromiumapp.org/.
// Returns the code, or throws with the provider's error. A state mismatch is always refused.
export function codeFromRedirect(redirectUrl, expectedState, redirectUri) {
  const url = new URL(redirectUrl);
  if (`${url.origin}${url.pathname}` !== redirectUri) throw new Error('Sign-in returned to an unexpected address.');
  const params = url.searchParams;
  if (params.get('state') !== expectedState) throw new Error('Sign-in state did not match, so the response was refused.');
  if (params.has('error')) throw new Error(`Sign-in failed: ${params.get('error')}: ${params.get('error_description') ?? ''}`.trim());
  const code = params.get('code');
  if (!code) throw new Error('Sign-in returned no code.');
  return code;
}

export function tokenRequestBody({ clientId, scope, redirectUri, code, verifier }) {
  return new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    scope,
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
}
