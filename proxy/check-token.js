// Plan task 2: checks an access token from the sign-in test page against the tenant's published keys.
// Lewis runs it himself (infra/README.md step 2). It reads the token from standard input and never
// prints it; it prints only the verdict and non-secret claims. Its only network calls are to the
// tenant's public metadata and key addresses.
//
// Usage, from proxy/:  pbpaste | node check-token.js <OpenID metadata URL> <API client ID> <API scope name>
import { createRemoteJWKSet, jwtVerify } from 'jose';

const [metadataUrl, apiClientId, scopeName = 'audio.stream'] = process.argv.slice(2);
if (!metadataUrl || !apiClientId) {
  console.log('Usage: pbpaste | node check-token.js <OpenID metadata URL> <API client ID> [scope name]');
  process.exit(1);
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const token = Buffer.concat(chunks).toString('utf8').trim();
if (token.split('.').length !== 3) {
  console.log('FAIL: the clipboard does not hold an access token. Use "Copy access token" on the test page first.');
  process.exit(1);
}

const metadata = await (await fetch(metadataUrl)).json();
try {
  // The audience is the API's client ID for v2 tokens, or its Application ID URI for v1 tokens.
  const { payload, protectedHeader } = await jwtVerify(token, createRemoteJWKSet(new URL(metadata.jwks_uri)), {
    issuer: metadata.issuer,
    audience: [apiClientId, `api://${apiClientId}`],
  });
  const scopes = String(payload.scp ?? '').split(' ');
  const minutesLeft = Math.round((payload.exp * 1000 - Date.now()) / 60000);
  console.log(`Signature: valid (${protectedHeader.alg}, key ${protectedHeader.kid})`);
  console.log(`Issuer: ${payload.iss} (matches the tenant)`);
  console.log(`Audience: ${payload.aud} (the API)`);
  console.log(`Token version: ${payload.ver}`);
  console.log(`Expires in: ${minutesLeft} minutes`);
  console.log(`Scope ${scopeName}: ${scopes.includes(scopeName) ? 'present' : 'MISSING'}`);
  console.log(scopes.includes(scopeName) ? 'PASS' : 'FAIL: the token is valid but lacks the scope.');
  process.exit(scopes.includes(scopeName) ? 0 : 1);
} catch (error) {
  console.log(`FAIL: ${error.code ?? error.name}: ${error.message}`);
  process.exit(1);
}
