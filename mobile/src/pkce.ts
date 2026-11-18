// Authorisation code with PKCE in the system browser (task P4-14), as extension/pkce.js does it. Pure: the
// random bytes and SHA-256 are passed in (expo-crypto in the app, Node's crypto in the tests), so this runs
// without a phone or the network.

function base64url(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += alphabet[n >> 18] + alphabet[(n >> 12) & 63] + alphabet[(n >> 6) & 63] + alphabet[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) out += alphabet[bytes[i] >> 2] + alphabet[(bytes[i] & 3) << 4];
  if (rest === 2) {
    const n = (bytes[i] << 8) | bytes[i + 1];
    out += alphabet[n >> 10] + alphabet[(n >> 4) & 63] + alphabet[(n & 15) << 2];
  }
  return out;
}

// 32 random bytes give a 43-character verifier, within PKCE's 43 to 128 (RFC 7636).
export function randomString(randomBytes: (n: number) => Uint8Array, byteLength = 32): string {
  return base64url(randomBytes(byteLength));
}

export async function challengeFor(verifier: string, sha256: (bytes: Uint8Array) => Promise<Uint8Array>): Promise<string> {
  return base64url(await sha256(new TextEncoder().encode(verifier)));
}

type Authorize = { authorizationEndpoint: string; clientId: string; scope: string; redirectUri: string; challenge: string; state: string };
export function authorizeUrl({ authorizationEndpoint, clientId, scope, redirectUri, challenge, state }: Authorize): string {
  const query = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    response_mode: 'query',
    scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `${authorizationEndpoint}?${query.toString()}`;
}

// The address the browser returns to (bluff://auth?code=...&state=...). Returns the code, or throws with the
// provider's error. Another address, or a state that does not match, is always refused.
export function codeFromRedirect(redirectUrl: string, expectedState: string, redirectUri: string): string {
  const [base, query = ''] = redirectUrl.split('?');
  if (base !== redirectUri) throw new Error('Sign-in returned to an unexpected address.');
  const params = new URLSearchParams(query.split('#')[0]);
  if (params.get('state') !== expectedState) throw new Error('Sign-in state did not match, so the response was refused.');
  if (params.has('error')) throw new Error(`Sign-in failed: ${params.get('error')}: ${params.get('error_description') ?? ''}`.trim());
  const code = params.get('code');
  if (!code) throw new Error('Sign-in returned no code.');
  return code;
}

export function tokenRequestBody({ clientId, scope, redirectUri, code, verifier }: { clientId: string; scope: string; redirectUri: string; code: string; verifier: string }): string {
  return new URLSearchParams({ client_id: clientId, grant_type: 'authorization_code', scope, code, redirect_uri: redirectUri, code_verifier: verifier }).toString();
}

export function refreshRequestBody({ clientId, scope, refreshToken }: { clientId: string; scope: string; refreshToken: string }): string {
  return new URLSearchParams({ client_id: clientId, grant_type: 'refresh_token', scope, refresh_token: refreshToken }).toString();
}

// The tenant refusing the extra scopes (offline_access, openid), as extension/sign-in.js recognises it. Sign-in
// is then tried again with the API scope alone: no refresh token, so the person signs in again on expiry.
export const REFUSED_SCOPES = /invalid_scope|consent_required|AADSTS65001|AADSTS70011|AADSTS650\d\d/;
export const isScopeRefusal = (error: unknown) => REFUSED_SCOPES.test(String((error as Error)?.message ?? error));

export type Tokens = { accessToken: string; expiresAt: number; refreshToken: string | null };

// The token endpoint's answer: the access token, when it expires, and the refresh token if one came.
export function tokensFrom(body: unknown, now = Date.now()): Tokens {
  const b = body as { access_token?: unknown; expires_in?: unknown; refresh_token?: unknown; error?: unknown; error_description?: unknown };
  if (typeof b?.error === 'string') throw new Error(`Sign-in failed: ${b.error}: ${typeof b.error_description === 'string' ? b.error_description : ''}`.trim());
  if (typeof b?.access_token !== 'string' || !b.access_token || typeof b.expires_in !== 'number') throw new Error('Sign-in gave no usable token.');
  return { accessToken: b.access_token, expiresAt: now + b.expires_in * 1000, refreshToken: typeof b.refresh_token === 'string' && b.refresh_token ? b.refresh_token : null };
}
