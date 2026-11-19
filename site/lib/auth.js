// Sign-up and sign-in for the site through Bluff's External ID tenant (task P3-09b), with @azure/msal-node as
// a confidential client and the authorisation code flow with PKCE.
//
// start(): a fresh state, nonce and PKCE verifier are sealed into the short-lived __Host-bluff-auth cookie,
// and the browser goes to the tenant's authorise page; sign-up adds prompt=create, which Microsoft documents
// for External ID sign-up.
// finish(): the callback is accepted only if its state matches the cookie's; the code is exchanged with the
// cookie's verifier; msal-node rejects an ID token whose nonce is not the cookie's; and the token must be
// for this app and this tenant, with an object ID. The user is then known by 'entra:<oid>': the oid is the
// same for the site and the extension, while sub differs per app.
//
// Nothing here logs a token, a code, a claim or an email address.
import crypto from 'node:crypto';
import { AUTH } from './auth-config.js';
import { AUTH_SECONDS, seal, unseal } from './session.js';

export const SCOPES = ['openid', 'profile'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const random = () => crypto.randomBytes(32).toString('base64url');

// The verifier and its S256 challenge (RFC 7636).
export function pkce() {
  const verifier = random();
  return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') };
}

// The msal-node client, made once per process. credential: { clientSecret } | { clientCertificate } |
// { clientAssertion }, chosen by the deployment (credential.js). Logging is off: msal's messages could
// carry account details.
export async function createClient(credential) {
  const { ConfidentialClientApplication, LogLevel } = await import('@azure/msal-node');
  return new ConfidentialClientApplication({
    auth: { clientId: AUTH.siteClientId, authority: AUTH.authority, ...credential },
    system: { loggerOptions: { logLevel: LogLevel.Error, piiLoggingEnabled: false, loggerCallback: () => {} } },
  });
}

// The address to send the browser to, and the sealed cookie value for the callback.
// scopes and prompt (task P4-21): practise mode asks for the API's scope too, silently (prompt=none) when the
// tenant still knows the browser. Sign-in itself keeps SCOPES and no prompt, as before.
// next (task P4-17): a key from server.js's fixed SIGN_IN_RETURNS, sealed with the rest so it can't be changed
// on the way; never a URL or path.
export async function start(client, { redirectUri, signUp, keyBase64, now = Date.now(), scopes = SCOPES, prompt, next }) {
  const { verifier, challenge } = pkce();
  const state = random();
  const nonce = random();
  const url = await client.getAuthCodeUrl({
    scopes, redirectUri, state, nonce, codeChallenge: challenge, codeChallengeMethod: 'S256', responseMode: 'query',
    ...(signUp ? { prompt: 'create' } : prompt ? { prompt } : {}),
  });
  const cookieValue = seal({ state, nonce, verifier, exp: Math.floor(now / 1000) + AUTH_SECONDS, ...(next ? { next } : {}) }, keyBase64);
  return { url, cookieValue };
}

export class SignInError extends Error {}

// The signed-in subject, 'entra:<oid>', or a SignInError saying why not (the reason is safe to log).
// The token exchange's outcome is logged once as "auth: token exchange ok" or "auth: token exchange failed (<code>)",
// so the first real sign-in shows whether the tenant accepted the Key Vault client assertion (task P3-15). The
// code is msal's error code and any AADSTS number (for example invalid_client AADSTS700027), never a token.
export function exchangeFailure(error) {
  const code = /^[a-z0-9_]{1,60}$/i.test(error?.errorCode ?? '') ? error.errorCode : (error?.name ?? 'Error').replace(/[^A-Za-z]/g, '').slice(0, 40);
  const aadsts = String(error?.errorMessage ?? error?.message ?? '').match(/AADSTS\d{5,7}/)?.[0];
  return aadsts ? `${code} ${aadsts}` : code;
}

export async function finish(client, options) {
  return (await exchange(client, options)).subject;
}

// The same, with the return key sealed at the start (task P4-17): { subject, next }.
export async function finishWithReturn(client, options) {
  const { subject, saved } = await exchange(client, options);
  return { subject, next: saved.next };
}

// The same checks, keeping the access token for the API (task P4-21): { subject, accessToken, expiresAt }.
export async function finishWithToken(client, options) {
  const { subject, result } = await exchange(client, options);
  if (typeof result?.accessToken !== 'string' || !result.accessToken) throw new SignInError('no access token');
  const expiresAt = result.expiresOn instanceof Date ? result.expiresOn.getTime() : NaN;
  if (!Number.isFinite(expiresAt)) throw new SignInError('the access token has no expiry');
  return { subject, accessToken: result.accessToken, expiresAt };
}

async function exchange(client, { query, cookieValue, redirectUri, keyBase64, now = Date.now(), log = console.log, scopes = SCOPES }) {
  const saved = unseal(cookieValue, keyBase64, now);
  if (!saved) throw new SignInError('no sign-in in progress in this browser, or it expired');
  if (typeof query.state !== 'string' || query.state !== saved.state) throw new SignInError('state did not match');
  if (query.error) throw new SignInError(`the tenant refused: ${String(query.error).slice(0, 60)}`);
  if (typeof query.code !== 'string' || !query.code) throw new SignInError('no code');
  let result;
  try {
    result = await client.acquireTokenByCode({
      code: query.code, scopes, redirectUri, codeVerifier: saved.verifier, nonce: saved.nonce, state: saved.state,
    });
  } catch (error) {
    log(`auth: token exchange failed (${exchangeFailure(error)})`);
    throw new SignInError(`the code exchange failed: ${exchangeFailure(error)}`);
  }
  log('auth: token exchange ok');
  const claims = result?.idTokenClaims ?? {};
  if (claims.nonce !== saved.nonce) throw new SignInError('nonce did not match');
  if (claims.aud !== AUTH.siteClientId) throw new SignInError('the token is not for this site');
  if (claims.tid !== AUTH.tenantId) throw new SignInError('the token is from another tenant');
  if (claims.iss !== AUTH.issuer) throw new SignInError('the token has another issuer');
  if (!UUID.test(claims.oid ?? '')) throw new SignInError('the token has no object ID');
  return { subject: `entra:${claims.oid}`, result, saved };
}
