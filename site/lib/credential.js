// How the site proves itself to Bluff's External ID tenant when it exchanges a sign-in code (task P3-09b,
// option (c) of DECISIONS.md). There is no client secret and no private key in the app: a certificate's key
// lives in Key Vault, created non-exportable by infra/site-credential.sh, and Key Vault signs a short JWT
// client assertion for each code exchange. msal-node takes it as its clientAssertion callback.
//
// The pieces, each from Microsoft's documentation:
// - The assertion: header alg "Should be PS256", typ JWT, and x5t#S256, the "Base64url-encoded SHA-256
//   thumbprint of the X.509 certificate's DER encoding"; claims aud (the token endpoint), exp (5 to 10
//   minutes after nbf at most), iss and sub (the app's client ID), jti (a unique GUID), nbf and iat.
//   https://learn.microsoft.com/en-us/entra/identity-platform/certificate-credentials
// - The signature: Key Vault's Sign operation "Creates a signature from a digest", POST
//   {vault}/keys/{name}/{version}/sign with alg PS256 ("RSASSA-PSS using SHA-256 and MGF1 with SHA-256")
//   and the base64url digest. It needs the keys/sign permission (role Key Vault Crypto User).
//   https://learn.microsoft.com/en-us/rest/api/keyvault/keys/sign/sign
// - The token for Key Vault: the app's managed identity, GET {IDENTITY_ENDPOINT}?resource=https://vault.azure.net
//   &api-version=2019-08-01 with the X-IDENTITY-HEADER header; the answer has access_token and expires_on.
//   https://learn.microsoft.com/en-us/azure/app-service/overview-managed-identity
// - msal-node: clientAssertion is "an assertion string or a callback function", and callbacks are preferred
//   "because assertions expire". https://github.com/AzureAD/microsoft-authentication-library-for-js/blob/dev/lib/msal-node/docs/initialize-confidential-client-application.md
//
// Settings (app settings, none secret): SITE_KEY_ID, the Key Vault key's full ID with its version, and
// SITE_CERT_X5T_S256, the certificate's SHA-256 thumbprint, base64url. Both are printed by the script.
import crypto from 'node:crypto';

const KEY_VAULT_API = '2025-07-01';
const ASSERTION_SECONDS = 300;

const b64u = (value) => Buffer.from(value).toString('base64url');

// The unsigned assertion and the SHA-256 digest Key Vault signs.
export function assertionToSign({ clientId, tokenEndpoint, x5tS256, now = Date.now(), jti = crypto.randomUUID() }) {
  const at = Math.floor(now / 1000);
  const header = { alg: 'PS256', typ: 'JWT', 'x5t#S256': x5tS256 };
  const claims = { aud: tokenEndpoint, iss: clientId, sub: clientId, jti, nbf: at, iat: at, exp: at + ASSERTION_SECONDS };
  const signingInput = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(claims))}`;
  return { signingInput, digest: crypto.createHash('sha256').update(signingInput).digest() };
}

// The clientAssertion callback for msal-node. fetchImpl and env are replaced in tests.
export function keyVaultAssertion({ keyId, x5tS256, fallbackTokenEndpoint, fetchImpl = fetch, env = process.env, now = () => Date.now() }) {
  if (!/^https:\/\/[a-z0-9-]+\.vault\.azure\.net\/keys\/[A-Za-z0-9-]+\/[0-9a-f]{32}$/.test(keyId ?? '')) {
    throw new Error('SITE_KEY_ID must be a Key Vault key ID with its version.');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(x5tS256 ?? '')) throw new Error('SITE_CERT_X5T_S256 must be a base64url SHA-256 thumbprint.');
  let vaultToken = null; // { value, expiresAt }

  async function tokenForKeyVault() {
    if (vaultToken && vaultToken.expiresAt - 300_000 > now()) return vaultToken.value;
    if (!env.IDENTITY_ENDPOINT || !env.IDENTITY_HEADER) throw new Error('No managed identity here (IDENTITY_ENDPOINT is not set).');
    const url = `${env.IDENTITY_ENDPOINT}?resource=${encodeURIComponent('https://vault.azure.net')}&api-version=2019-08-01`;
    const response = await fetchImpl(url, { headers: { 'X-IDENTITY-HEADER': env.IDENTITY_HEADER } });
    if (!response.ok) throw new Error(`The managed identity refused a token: HTTP ${response.status}`);
    const body = await response.json();
    vaultToken = { value: body.access_token, expiresAt: Number(body.expires_on) * 1000 };
    return vaultToken.value;
  }

  return async ({ clientId, tokenEndpoint }) => {
    const { signingInput, digest } = assertionToSign({ clientId, tokenEndpoint: tokenEndpoint ?? fallbackTokenEndpoint, x5tS256, now: now() });
    const response = await fetchImpl(`${keyId}/sign?api-version=${KEY_VAULT_API}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await tokenForKeyVault()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ alg: 'PS256', value: b64u(digest) }),
    });
    if (!response.ok) throw new Error(`Key Vault did not sign: HTTP ${response.status}`);
    const { value } = await response.json();
    return `${signingInput}.${value}`;
  };
}
