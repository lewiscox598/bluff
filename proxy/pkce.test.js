// Unit tests for the extension's PKCE and state handling (plan task 2). No network, no Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeUrl, challengeFor, codeFromRedirect, randomString, tokenRequestBody } from '../extension/pkce.js';

const REDIRECT = 'https://ijmnaofgeenpabmhgglmpcibjnepacgf.chromiumapp.org/';

test('the verifier is a fresh 43-character URL-safe string and the challenge follows RFC 7636', async () => {
  assert.match(randomString(), /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(randomString(), randomString());
  // RFC 7636 appendix B.
  assert.equal(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('the authorise URL asks for a code with an S256 challenge, and prompt=none only when silent', () => {
  for (const prompt of [undefined, 'none']) {
    const url = new URL(authorizeUrl({
      authorizationEndpoint: 'https://example.ciamlogin.com/tenant/oauth2/v2.0/authorize',
      clientId: 'client', scope: 'api://api/audio.stream', redirectUri: REDIRECT, challenge: 'chal', state: 'st', prompt,
    }));
    const p = Object.fromEntries(url.searchParams);
    assert.deepEqual(
      { response_type: p.response_type, code_challenge: p.code_challenge, code_challenge_method: p.code_challenge_method, state: p.state, redirect_uri: p.redirect_uri, prompt: p.prompt },
      { response_type: 'code', code_challenge: 'chal', code_challenge_method: 'S256', state: 'st', redirect_uri: REDIRECT, prompt },
    );
  }
});

test('the redirect gives up its code only with the right state, address and no error', () => {
  assert.equal(codeFromRedirect(`${REDIRECT}?code=abc&state=st`, 'st', REDIRECT), 'abc');
  const refused = [
    [`${REDIRECT}?code=abc&state=other`, /state did not match/],
    [`${REDIRECT}?code=abc`, /state did not match/],
    [`${REDIRECT}?error=access_denied&error_description=No&state=st`, /access_denied: No/],
    ['https://evil.example/?code=abc&state=st', /unexpected address/],
    [`${REDIRECT}?state=st`, /no code/],
  ];
  for (const [url, error] of refused) assert.throws(() => codeFromRedirect(url, 'st', REDIRECT), error, url);
});

test('the token request sends the code and verifier, and never a client secret', () => {
  const body = tokenRequestBody({ clientId: 'c', scope: 's', redirectUri: REDIRECT, code: 'abc', verifier: 'v' });
  assert.equal(body.get('grant_type'), 'authorization_code');
  assert.equal(body.get('code'), 'abc');
  assert.equal(body.get('code_verifier'), 'v');
  assert.equal(body.has('client_secret'), false);
});
