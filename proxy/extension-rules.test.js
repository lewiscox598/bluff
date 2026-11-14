// Extension rules that can be checked offline from the files (plan task 5; security item 6).
// - The test pass is never logged or shown: no console call mentions it, and the options page never puts a
//   saved value back into the page.
// - The permissions are exactly the planned set, with no host permissions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXTENSION = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension');
const read = (name) => fs.readFileSync(path.join(EXTENSION, name), 'utf8');
const scripts = fs.readdirSync(EXTENSION).filter((f) => f.endsWith('.js'));

test('the test pass is never logged, and the options page never shows a saved pass', () => {
  for (const file of scripts) {
    const consoleCalls = read(file).match(/console\.\w+\([^;]*\)/g) ?? [];
    for (const call of consoleCalls) assert.doesNotMatch(call, /pass/i, `${file}: ${call}`);
  }
  const options = read('options.js');
  assert.doesNotMatch(options, /\.value\s*=(?!=)(?!\s*'')/, 'options.js writes something other than an empty string into an input');
  assert.doesNotMatch(options, /textContent\s*=.*testPass(?!\s*\?)/, 'options.js shows the pass');
  assert.match(read('options.html'), /type="password"/);
});

test('the manifest asks for exactly the planned permissions and no host access', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.deepEqual(manifest.permissions, ['tabCapture', 'offscreen', 'activeTab', 'scripting', 'identity', 'storage']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
});
