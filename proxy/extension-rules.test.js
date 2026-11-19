// Extension rules that can be checked offline from the files (plan task 5; security item 6).
// - The test pass is never logged or shown: no console call mentions it, and the options page never puts a
//   saved value back into the page.
// - The permissions are exactly the planned set, with no host permissions.
// - The published build (extension-package.js) talks only to the hosted API: no local address in any
//   file, and a connect-src of the extension itself and the hosted wss URL only (plan task 7).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEV_CONNECT_SOURCES, publishedFiles } from './extension-package.js';

const EXTENSION = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension');
const read = (name) => fs.readFileSync(path.join(EXTENSION, name), 'utf8');
const scripts = fs.readdirSync(EXTENSION).filter((f) => f.endsWith('.js'));

test('the test pass is never logged, and the options page never shows a saved pass', () => {
  for (const file of scripts) {
    const consoleCalls = read(file).match(/console\.\w+\([^;]*\)/g) ?? [];
    // Nor the sign-in token or its credential (task P3-14).
    for (const call of consoleCalls) assert.doesNotMatch(call, /pass|token|credential|accessToken/i, `${file}: ${call}`);
  }
  const options = read('options.js');
  assert.doesNotMatch(options, /\.value\s*=(?!=)(?!\s*'')/, 'options.js writes something other than an empty string into an input');
  assert.doesNotMatch(options, /textContent\s*=.*testPass(?!\s*\?)/, 'options.js shows the pass');
  assert.match(read('options.html'), /type="password"/);
});

test('the one keyboard shortcut is spot it first\'s, and it adds no permission (task P4-20d)', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.commands, { 'mark-moment': { suggested_key: { default: 'Alt+Shift+B' }, description: 'Spot it first: mark a moment you think a step may be weak' } });
  const background = fs.readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8');
  assert.match(background, /chrome\.commands\.onCommand\.addListener\(async \(command, tab\) => \{\n  if \(command !== 'mark-moment'\) return;/);
  assert.match(background, /chrome\.runtime\.sendMessage\(\{ target: 'panel', type: 'spot-mark', tabId \}\)/, 'only to the panel, nothing else');
});

test('the manifest asks for exactly the planned permissions and no host access', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.deepEqual(manifest.permissions, ['tabCapture', 'offscreen', 'activeTab', 'scripting', 'identity', 'storage', 'sidePanel']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
});

const HOSTED_API = 'wss://bluff-api-3e5ed6.azurewebsites.net';
const LOCAL = /ws:\/\/|127\.0\.0\.1|localhost|\[::1\]/i;

test('the published build talks only to the hosted API, and the local address lives only in dev/ and the dev CSP', () => {
  const published = publishedFiles();
  assert.ok(published.has('offscreen.js') && published.has('manifest.json'));
  for (const [name, content] of published) {
    assert.ok(!name.startsWith('dev/'), `${name} is dev-only`);
    assert.doesNotMatch(content.toString('utf8'), LOCAL, `${name} holds a local address`);
    assert.doesNotMatch(content.toString('utf8'), /\/billing\/|Bearer /, `${name} holds the dev-only billing buttons`);
  }
  const manifest = JSON.parse(published.get('manifest.json'));
  // The tenant's sign-in host, for the token request (plan task 2).
  assert.equal(manifest.content_security_policy.extension_pages, `script-src 'self'; object-src 'self'; connect-src 'self' ${HOSTED_API} https://bluffauth.ciamlogin.com`);
  assert.match(published.get('api-url.js').toString('utf8'), new RegExp(`export const API_URL = '${HOSTED_API}';`));
  for (const user of ['offscreen.js', 'panel.js']) assert.match(published.get(user).toString('utf8'), /from '\.\/api-url\.js'/, `${user} uses the shared address`);

  // In the development copy, the only places with a local address are dev/ and the CSP entries the build removes.
  for (const file of fs.readdirSync(EXTENSION, { withFileTypes: true }).filter((e) => e.isFile() && e.name !== 'manifest.json').map((e) => e.name)) {
    assert.doesNotMatch(read(file), LOCAL, `${file} holds a local address outside dev/`);
  }
  const devPolicy = JSON.parse(read('manifest.json')).content_security_policy.extension_pages;
  assert.equal(devPolicy, `${manifest.content_security_policy.extension_pages} ${DEV_CONNECT_SOURCES.join(' ')}`);
});
