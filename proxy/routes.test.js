// Security item 2's route test (task P3-12s): the route lists (proxy/routes.js, site/lib/routes.js) are
// complete, and no route takes a user ID from its input, so user A cannot ask any route for user B's data:
// each acts only for the user its own token, pass or session names.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { HTTP_ROUTES, WS_MESSAGES } from './routes.js';
import { SITE_ROUTES } from '../site/lib/routes.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
// Reading a user from the client's input, in any of the shapes the code uses for input.
const USER_FROM_INPUT = /(message|body|query|params|searchParams|nextUrl\.searchParams)(\?\.|\.|\.get\(['"])(uid|userId|user_id|user|subject|externalId|external_id|oid)\b/;

test('the API handles exactly the listed paths and message types, and none reads a user from the client', () => {
  const api = read('proxy/api.js');
  const billing = read('proxy/billing.js');
  const paths = new Set([...`${api}\n${billing}`.matchAll(/(?:path|request\.url) === '(\/[^']*)'/g)].map((m) => m[1]));
  assert.deepEqual([...paths].sort(), HTTP_ROUTES.map((r) => r.path).sort());
  const types = new Set([
    ...[...`${api}\n${read('proxy/review.js')}`.matchAll(/message\??\.type === '(\w+)'/g)].map((m) => m[1]),
    ...[...api.matchAll(/\[((?:'\w+', )*'\w+')\]\.includes\(message\.type\)/g)].flatMap((m) => m[1].split(', ').map((t) => t.slice(1, -1))),
  ]);
  assert.deepEqual([...types].sort(), WS_MESSAGES.map((m) => m.type).sort());
  for (const file of ['proxy/api.js', 'proxy/billing.js', 'proxy/review.js', 'proxy/session.js', 'proxy/stripe-events.js']) {
    assert.doesNotMatch(read(file), USER_FROM_INPUT, `${file} reads a user from the client`);
  }
  // The only user named by input is Stripe's client_reference_id, inside an event whose signature was checked.
  assert.match(read('proxy/billing.js'), /constructEvent/);
});

test('the site has exactly the listed pages and routes, and none reads a user from its input', () => {
  const app = path.join(ROOT, 'site/app');
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const found = walk(app).filter((f) => /\/(page\.jsx|route\.js)$/.test(f)).map((f) => {
    const rel = path.relative(app, path.dirname(f));
    return { path: rel ? `/${rel}` : '/', kind: f.endsWith('page.jsx') ? 'page' : 'route', file: f };
  });
  assert.deepEqual(found.map((r) => `${r.kind} ${r.path}`).sort(), SITE_ROUTES.map((r) => `${r.kind} ${r.path}`).sort());
  for (const r of found) assert.doesNotMatch(fs.readFileSync(r.file, 'utf8'), USER_FROM_INPUT, `${r.path} reads a user from its input`);
  // The handlers the routes call: the user is the session's (currentUser / postingUser), never the request's.
  const server = read('site/lib/server.js');
  assert.doesNotMatch(server, USER_FROM_INPUT);
  for (const fn of ['billingRoute', 'deleteAccountRoute']) {
    const body = server.split(`export async function ${fn}(`)[1].split('\n}\n')[0];
    assert.match(body, /const uid = postingUser\(request\);/, `${fn} takes the user from the session`);
  }
  assert.match(read('site/app/account/page.jsx'), /const uid = currentUser\(cookieValue\);/);
});

test('the checker itself catches a route that reads a user from its input', () => {
  for (const bad of ["const id = message.userId;", "searchParams.get('uid')", 'const { uid } = body; body.uid', "request.nextUrl.searchParams.get('user')"]) {
    assert.match(bad, USER_FROM_INPUT, bad);
  }
  for (const fine of ['const uid = postingUser(request);', "searchParams.get('problem')", 'message.type', 'message.flags']) {
    assert.doesNotMatch(fine, USER_FROM_INPUT, fine);
  }
});

test('the site success URL (/account?subscribed=1) only reads: the account page writes nothing (security item 3)', () => {
  const page = read('site/app/account/page.jsx');
  assert.match(page, /await subscriptionOf\(uid\)/);
  assert.doesNotMatch(page, /searchParams|subscribed|INSERT|UPDATE|DELETE|\.query\(|fetch\(|method: 'POST'/, 'the page reads its query or writes');
});
