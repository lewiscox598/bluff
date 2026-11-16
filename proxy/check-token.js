// Plan task 2: checks an access token from the sign-in test page against Bluff's External ID tenant.
// Lewis runs it himself (infra/README.md step 2j). It reads the token from standard input and never prints
// it; it prints only the verdict and non-secret claims. Its only network calls are to the tenant's public
// metadata and key addresses.
//
// Usage, from proxy/:  pbpaste | node check-token.js
// The tenant's values come from auth-config.js (an exact copy of the extension's).
//
// The token must be signed by a key from the metadata's jwks_uri, carry the issuer exactly as the metadata
// states it (for this tenant its host is the tenant ID, not "bluffauth"), be a version 2 token whose
// audience is exactly the Bluff API's client ID, and have audio.stream among its scopes.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { fileURLToPath } from 'node:url';
import { AUTH } from './auth-config.js';

// Checks one token. keys: a jose key set (remote in use, local in tests). Returns the lines to print and
// whether it passed. Throws nothing.
export async function checkToken(token, { metadata, keys, apiClientId = AUTH.apiClientId, scopeName = AUTH.scopeName, now }) {
  if (typeof token !== 'string' || token.split('.').length !== 3) {
    return { pass: false, lines: ['FAIL: the clipboard does not hold an access token. Use "Copy access token" on the test page first.'] };
  }
  if (metadata.issuer !== AUTH.issuer) {
    return { pass: false, lines: [`FAIL: the tenant's metadata names the issuer ${metadata.issuer}, not ${AUTH.issuer} as in auth-config.js.`] };
  }
  try {
    const { payload, protectedHeader } = await jwtVerify(token, keys, {
      issuer: metadata.issuer, audience: apiClientId, ...(now ? { currentDate: now } : {}),
    });
    const lines = [
      `Signature: valid (${protectedHeader.alg}, key ${protectedHeader.kid})`,
      `Issuer: ${payload.iss} (exactly as the tenant states)`,
      `Audience: ${payload.aud} (the Bluff API)`,
      `Token version: ${payload.ver}`,
      `Expires in: ${Math.round((payload.exp * 1000 - (now ?? new Date()).getTime()) / 60000)} minutes`,
    ];
    if (payload.ver !== '2.0') return { pass: false, lines: [...lines, 'FAIL: not a version 2 token. Check requestedAccessTokenVersion on the Bluff API registration.'] };
    const scopes = String(payload.scp ?? '').split(' ');
    const hasScope = scopes.includes(scopeName);
    lines.push(`Scope ${scopeName}: ${hasScope ? 'present' : 'MISSING'}`);
    lines.push(hasScope ? 'PASS' : 'FAIL: the token is valid but lacks the scope.');
    return { pass: hasScope, lines };
  } catch (error) {
    return { pass: false, lines: [`FAIL: ${error.code ?? error.name}: ${error.message}`] };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const token = Buffer.concat(chunks).toString('utf8').trim();
  const metadata = await (await fetch(AUTH.metadataUrl)).json();
  const { pass, lines } = await checkToken(token, { metadata, keys: createRemoteJWKSet(new URL(metadata.jwks_uri)) });
  for (const line of lines) console.log(line);
  process.exit(pass ? 0 : 1);
}
