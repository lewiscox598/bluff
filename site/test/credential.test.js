// The site's client assertion (task P3-09b, option (c)), offline: a stand-in Key Vault signs with a local
// RSA key exactly as the real one would (PS256 over the SHA-256 digest), and the result must verify with
// the certificate's public key and carry the header and claims Microsoft documents
// (https://learn.microsoft.com/en-us/entra/identity-platform/certificate-credentials).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { assertionToSign, keyVaultAssertion } from '../lib/credential.js';

const KEY_ID = 'https://kv-bluff-3e5ed6.vault.azure.net/keys/bluff-site-signin/0123456789abcdef0123456789abcdef';
const CLIENT_ID = '5baf5887-ae14-49c3-9b2b-9a47fb71ad1f';
const TOKEN_ENDPOINT = 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/oauth2/v2.0/token';
const X5T = crypto.createHash('sha256').update('stand-in certificate DER').digest('base64url');
const NOW = Date.parse('2026-11-17T02:00:00Z');

// Key Vault's Sign: RSASSA-PSS with SHA-256 and MGF1 SHA-256, over a digest it is given.
function standInVault() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.startsWith('http://127.0.0.1:41000/msi/token')) {
      return { ok: true, json: async () => ({ access_token: 'vault-token', expires_on: String(NOW / 1000 + 3600) }) };
    }
    const { alg, value } = JSON.parse(options.body);
    assert.equal(alg, 'PS256');
    // Sign the digest as-is (no second hash): the Node equivalent of Key Vault's sign-a-digest.
    const signature = signDigest(privateKey, Buffer.from(value, 'base64url'));
    return { ok: true, json: async () => ({ kid: KEY_ID, value: signature.toString('base64url') }) };
  };
  return { publicKey, fetchImpl, calls };
}

// PSS over a precomputed SHA-256 digest: Node signs a message, so use a raw RSA operation on an
// EMSA-PSS encoding built here (RFC 8017 9.1.1), salt length 32 as Key Vault and JWS PS256 use.
function signDigest(privateKey, digest) {
  const modBits = privateKey.asymmetricKeyDetails.modulusLength;
  const emLen = Math.ceil((modBits - 1) / 8);
  const salt = crypto.randomBytes(32);
  const mPrime = Buffer.concat([Buffer.alloc(8), digest, salt]);
  const h = crypto.createHash('sha256').update(mPrime).digest();
  const ps = Buffer.alloc(emLen - salt.length - h.length - 2);
  const db = Buffer.concat([ps, Buffer.from([1]), salt]);
  const mask = mgf1(h, emLen - h.length - 1);
  const maskedDb = Buffer.from(db.map((b, i) => b ^ mask[i]));
  maskedDb[0] &= 0xff >> (8 * emLen - (modBits - 1));
  const em = Buffer.concat([maskedDb, h, Buffer.from([0xbc])]);
  return crypto.privateEncrypt({ key: privateKey, padding: crypto.constants.RSA_NO_PADDING }, Buffer.concat([Buffer.alloc((modBits + 7) / 8 - em.length), em]));
}

function mgf1(seed, length) {
  const out = [];
  for (let counter = 0; Buffer.concat(out).length < length; counter += 1) {
    const c = Buffer.alloc(4);
    c.writeUInt32BE(counter);
    out.push(crypto.createHash('sha256').update(Buffer.concat([seed, c])).digest());
  }
  return Buffer.concat(out).subarray(0, length);
}

const env = { IDENTITY_ENDPOINT: 'http://127.0.0.1:41000/msi/token', IDENTITY_HEADER: 'stand-in-header' };

test('the assertion has the documented header and claims, signed by Key Vault with PS256', async () => {
  const vault = standInVault();
  const callback = keyVaultAssertion({ keyId: KEY_ID, x5tS256: X5T, fetchImpl: vault.fetchImpl, env, now: () => NOW });
  const jwt = await callback({ clientId: CLIENT_ID, tokenEndpoint: TOKEN_ENDPOINT });
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'PS256', typ: 'JWT', 'x5t#S256': X5T });
  const claims = JSON.parse(Buffer.from(c, 'base64url'));
  assert.deepEqual(Object.keys(claims).sort(), ['aud', 'exp', 'iat', 'iss', 'jti', 'nbf', 'sub']);
  assert.equal(claims.aud, TOKEN_ENDPOINT);
  assert.equal(claims.iss, CLIENT_ID);
  assert.equal(claims.sub, CLIENT_ID);
  assert.match(claims.jti, /^[0-9a-f-]{36}$/);
  assert.equal(claims.nbf, NOW / 1000);
  assert.ok(claims.exp - claims.nbf <= 600 && claims.exp > claims.nbf, 'short-lived: at most 10 minutes');
  // It verifies as a PS256 JWS with the certificate's public key.
  const ok = crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: vault.publicKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, Buffer.from(s, 'base64url'));
  assert.equal(ok, true);
  // Key Vault was called with its token, at the key's own sign URL.
  const [msi, sign] = vault.calls;
  assert.equal(msi.url, 'http://127.0.0.1:41000/msi/token?resource=https%3A%2F%2Fvault.azure.net&api-version=2019-08-01');
  assert.equal(msi.options.headers['X-IDENTITY-HEADER'], 'stand-in-header');
  assert.equal(sign.url, `${KEY_ID}/sign?api-version=2025-07-01`);
  assert.equal(sign.options.headers.Authorization, 'Bearer vault-token');
  // A second assertion is new (fresh jti) and reuses the identity token.
  const again = await callback({ clientId: CLIENT_ID, tokenEndpoint: TOKEN_ENDPOINT });
  assert.notEqual(JSON.parse(Buffer.from(again.split('.')[1], 'base64url')).jti, claims.jti);
  assert.equal(vault.calls.filter((x) => x.url.includes('/msi/')).length, 1);
});

test('bad settings, no managed identity, or a refusal fail without signing anything', async () => {
  assert.throws(() => keyVaultAssertion({ keyId: 'https://kv.vault.azure.net/keys/k', x5tS256: X5T }), /with its version/);
  assert.throws(() => keyVaultAssertion({ keyId: KEY_ID, x5tS256: 'abc' }), /thumbprint/);
  await assert.rejects(keyVaultAssertion({ keyId: KEY_ID, x5tS256: X5T, env: {} })({ clientId: CLIENT_ID, tokenEndpoint: TOKEN_ENDPOINT }), /No managed identity/);
  const refusing = async (url) => ({ ok: !url.includes('/sign'), status: 403, json: async () => ({ access_token: 't', expires_on: String(NOW / 1000 + 3600) }) });
  await assert.rejects(keyVaultAssertion({ keyId: KEY_ID, x5tS256: X5T, env, fetchImpl: refusing, now: () => NOW })({ clientId: CLIENT_ID, tokenEndpoint: TOKEN_ENDPOINT }), /did not sign: HTTP 403/);
  const { digest, signingInput } = assertionToSign({ clientId: CLIENT_ID, tokenEndpoint: TOKEN_ENDPOINT, x5tS256: X5T, now: NOW, jti: 'j' });
  assert.deepEqual(digest, crypto.createHash('sha256').update(signingInput).digest());
});
