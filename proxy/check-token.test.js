// check-token.js (plan task 2), offline: tokens signed here with a local key, in the tenant's issuer form.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { AUTH } from './auth-config.js';
import { checkToken } from './check-token.js';

const NOW = new Date('2026-11-16T22:00:00Z');
const metadata = { issuer: AUTH.issuer, jwks_uri: AUTH.jwksUri };

async function keyPair(kid) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: 'RS256', use: 'sig' };
  return { privateKey, jwk };
}

function sign(privateKey, claims = {}, kid = 'k1') {
  const { exp = Math.floor(NOW.getTime() / 1000) + 3600, ...rest } = claims;
  return new SignJWT({ ver: '2.0', scp: 'audio.stream', ...rest })
    .setProtectedHeader({ alg: 'RS256', kid })
    .setIssuer(claims.iss ?? AUTH.issuer)
    .setAudience(claims.aud ?? AUTH.apiClientId)
    .setIssuedAt(Math.floor(NOW.getTime() / 1000) - 60)
    .setExpirationTime(exp)
    .sign(privateKey);
}

test('a token from the tenant passes; anything else fails, and the token is never printed', async () => {
  const good = await keyPair('k1');
  const other = await keyPair('k1');
  const keys = createLocalJWKSet({ keys: [good.jwk] });
  const cases = [
    ['a valid v2 token for the API with audio.stream', await sign(good.privateKey), true, /^PASS$/],
    ['other scopes alongside', await sign(good.privateKey, { scp: 'openid audio.stream' }), true, /^PASS$/],
    ['issuer with the bluffauth host', await sign(good.privateKey, { iss: 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/v2.0' }), false, /ERR_JWT_CLAIM_VALIDATION_FAILED.*iss/],
    ['audience as the App ID URI', await sign(good.privateKey, { aud: `api://${AUTH.apiClientId}` }), false, /ERR_JWT_CLAIM_VALIDATION_FAILED.*aud/],
    ['the extension as audience', await sign(good.privateKey, { aud: AUTH.clientId }), false, /aud/],
    ['no audio.stream scope', await sign(good.privateKey, { scp: 'openid' }), false, /lacks the scope/],
    ['a version 1 token', await sign(good.privateKey, { ver: '1.0' }), false, /not a version 2 token/],
    ['expired', await sign(good.privateKey, { exp: Math.floor(NOW.getTime() / 1000) - 10 }), false, /ERR_JWT_EXPIRED/],
    ['signed by another key', await sign(other.privateKey), false, /ERR_JWS_SIGNATURE_VERIFICATION_FAILED/],
    ['not a token', 'hello', false, /does not hold an access token/],
  ];
  for (const [name, token, pass, last] of cases) {
    const result = await checkToken(token, { metadata, keys, now: NOW });
    assert.equal(result.pass, pass, `${name}: ${result.lines.join(' / ')}`);
    assert.match(result.lines.at(-1), last, name);
    for (const line of result.lines) assert.equal(line.includes(token) && token.length > 10, false, `${name}: the token was printed`);
  }
});

test('metadata naming a different issuer from auth-config.js fails before any check', async () => {
  const good = await keyPair('k1');
  const result = await checkToken(await sign(good.privateKey), { metadata: { ...metadata, issuer: 'https://evil.example/v2.0' }, keys: createLocalJWKSet({ keys: [good.jwk] }), now: NOW });
  assert.equal(result.pass, false);
  assert.match(result.lines[0], /not https:\/\/9d348d6b/);
});
