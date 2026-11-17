// The panel's account line (task P3-16): the address from the ID token, the footer's states, sign-in asking
// for openid and profile with a fallback to the API scope alone, sign-out clearing what is stored, and the
// address never reaching the API, a message or a console call.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { accountOf, authMessage, credentialFrom } from '../extension/credentials.js';
import { accountLine } from '../extension/panel-view.js';
import { AUTH } from '../extension/auth-config.js';

const read = (name) => readFileSync(new URL(`../extension/${name}`, import.meta.url), 'utf8');

test('the address is the email claim, else preferred_username if it is an address, else none', () => {
  assert.equal(accountOf({ email: 'lewis@example.com', preferred_username: 'other@example.com' }), 'lewis@example.com');
  assert.equal(accountOf({ preferred_username: 'lewis@example.com' }), 'lewis@example.com');
  assert.equal(accountOf({ preferred_username: 'lewis' }), null);
  assert.equal(accountOf({ email: 'not an address' }), null);
  assert.equal(accountOf({ email: `${'a'.repeat(250)}@example.com` }), null, 'too long');
  assert.equal(accountOf({}), null);
  assert.equal(accountOf(), null);
});

test('the footer shows the address, or just "Signed in", and only when signed in with a token', () => {
  assert.deepEqual(accountLine({ signedInWithToken: true, account: 'lewis@example.com' }), { hidden: false, text: 'Signed in as lewis@example.com' });
  assert.deepEqual(accountLine({ signedInWithToken: true, account: null }), { hidden: false, text: 'Signed in' });
  assert.deepEqual(accountLine({ signedInWithToken: false, account: 'lewis@example.com' }), { hidden: true, text: '' }, 'signed out, or a test pass');
  const html = read('panel.html');
  assert.match(html, /<div class="panel__footer" id="account-line" hidden>/);
  assert.match(html, /<a class="link" id="account-link" href="#" target="_blank" rel="noopener">Account<\/a>/);
  assert.match(html, /<button class="link link--button" id="sign-out" type="button">Sign out<\/button>/);
  assert.match(read('panel.js'), /\$\('account-link'\)\.href = `\$\{SITE_URL\}\/account`;/, 'Account opens the site in a normal tab');
});

// A stand-in chrome and fetch for sign-in.js: storage.session in memory, the sign-in window, the token endpoint.
function stubs({ tokenAnswer }) {
  const session = {};
  const calls = { authorize: [], token: [], removed: [] };
  globalThis.chrome = {
    identity: {
      getRedirectURL: () => AUTH.redirectUri,
      launchWebAuthFlow: async ({ url }) => {
        const u = new URL(url);
        calls.authorize.push(u.searchParams.get('scope'));
        return `${AUTH.redirectUri}?code=c&state=${u.searchParams.get('state')}`;
      },
    },
    storage: { session: {
      get: async (keys) => Object.fromEntries([keys].flat().filter((k) => k in session).map((k) => [k, session[k]])),
      set: async (v) => { Object.assign(session, v); },
      remove: async (keys) => { calls.removed.push(...keys); for (const k of keys) delete session[k]; },
    } },
  };
  globalThis.fetch = async (_url, { body }) => {
    const scope = new URLSearchParams(String(body)).get('scope');
    calls.token.push(scope);
    const answer = tokenAnswer(scope);
    return { ok: !answer.error, status: answer.error ? 400 : 200, json: async () => answer };
  };
  return { session, calls };
}
const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

test('sign-in asks for openid and profile, keeps the address from the ID token, and sign-out clears it all', async () => {
  const { session, calls } = stubs({ tokenAnswer: () => ({ access_token: jwt({ aud: 'api' }), id_token: jwt({ email: 'lewis@example.com' }), expires_in: 3600 }) });
  const { signIn, signOut, SCOPES_WITH_ACCOUNT } = await import(`../extension/sign-in.js?${Date.now()}`);
  assert.equal(SCOPES_WITH_ACCOUNT, `${AUTH.apiScope} openid profile`);
  await signIn(true);
  assert.deepEqual(calls.authorize, [SCOPES_WITH_ACCOUNT]);
  assert.deepEqual(calls.token, [SCOPES_WITH_ACCOUNT]);
  assert.equal(session.account, 'lewis@example.com');
  assert.ok(session.accessToken);
  await signOut();
  assert.deepEqual(calls.removed, ['accessToken', 'expiresAt', 'account']);
  assert.deepEqual(Object.keys(session), []);
});

test('if the tenant refuses the extra scopes, sign-in falls back to the API scope alone and remembers it', async () => {
  const { session, calls } = stubs({
    tokenAnswer: (scope) => (scope.includes('openid')
      ? { error: 'invalid_scope', error_description: 'AADSTS70011: The provided value for scope openid is not valid.' }
      : { access_token: jwt({ aud: 'api' }), expires_in: 3600 }),
  });
  const { signIn } = await import(`../extension/sign-in.js?${Date.now()}`);
  await signIn(false);
  assert.deepEqual(calls.token, [`${AUTH.apiScope} openid profile`, AUTH.apiScope]);
  assert.equal(session.apiScopeOnly, true);
  assert.equal(session.account, null, 'no ID token, so "Signed in" without an address');
  await signIn(false);
  assert.deepEqual(calls.token.slice(2), [AUTH.apiScope], 'later renewals go straight to the API scope');
  // Any other failure is not retried.
  const other = stubs({ tokenAnswer: () => ({ error: 'invalid_grant', error_description: 'expired code' }) });
  const again = await import(`../extension/sign-in.js?${Date.now() + 1}`);
  await assert.rejects(again.signIn(false), /invalid_grant/);
  assert.equal(other.calls.token.length, 1);
});

test('the address never reaches the API, a message to another part of the extension, or a console call', () => {
  const session = { accessToken: 'tok', expiresAt: Date.now() + 3600000, account: 'lewis@example.com' };
  assert.equal(JSON.stringify(authMessage(credentialFrom({}, session))).includes('lewis'), false, 'not in the auth message');
  // Only the panel's own files and sign-in read it; the files that talk to the API or the service worker do not.
  for (const file of ['offscreen.js', 'review-client.js', 'background.js', 'page-b.js']) {
    // `account` as a name in code (a property, key or variable), not the word in messages such as
    // "this account has no active subscription", or the API's refusal reason 'account deleted' (P3-10c).
    assert.doesNotMatch(read(file).replace(/^\s*\/\/.*$/gm, ''), /[.'"{,]\s*account\b(?! deleted)|\baccount\s*[:=,}]|\bemail\b|preferred_username/, file);
  }
  for (const file of ['panel.js', 'sign-in.js', 'credentials.js', 'panel-view.js', 'background.js', 'offscreen.js']) {
    for (const call of read(file).match(/console\.\w+\([^;]*\)/g) ?? []) assert.doesNotMatch(call, /account|email/i, `${file}: ${call}`);
  }
  // After Sign out the service worker does not renew silently, which would sign the user back in.
  const renew = read('background.js').split('async function renewedToken() {')[1].split('\n}\n')[0];
  assert.ok(renew.indexOf("if (!accessToken) return null;") > -1 && renew.indexOf("if (!accessToken) return null;") < renew.indexOf('signIn(false)'));
});
