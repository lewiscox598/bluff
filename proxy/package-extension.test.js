// The Web Store package (plan task 12, task P3-12s; security items 4 and 6): the zip as built passes every
// check, with only the launch-gate test pass item open; each check catches what it is for; and no published
// script can run text as code.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { publishedFiles } from './extension-package.js';
import { asText, buildZip, checkZip, readZip } from './package-extension.js';

const statusOf = (results) => Object.fromEntries(results.map(([name, status]) => [name, status]));

test('the packed zip passes every check, and only the test pass is open (until the launch gate)', () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bluff-zip-')), 'bluff.zip');
  buildZip(out);
  const files = readZip(out);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
  assert.deepEqual([...files.keys()].sort(), [...publishedFiles().keys()].sort(), 'the zip holds exactly the published files');
  const results = checkZip(files);
  const notOk = results.filter(([, status]) => status !== 'OK').map(([name, status]) => `${status} ${name}`);
  assert.deepEqual(notOk, ['OPEN no test pass code (launch gate: removed with the options page)']);
  assert.equal(statusOf(checkZip(files, { launch: true }))['no test pass code (launch gate: removed with the options page)'], 'FAIL', '--launch makes it a failure');
});

test('each check catches what it is for, and the secret scan reports counts only', () => {
  const clean = new Map([...publishedFiles()].map(([n, c]) => [n, asText(n, c)]));
  const manifest = JSON.parse(clean.get('manifest.json'));
  const planted = [
    ['no dev/ files', (f) => f.set('dev/local-api.js', '')],
    ['no sign-in test page', (f) => f.set('signin-test.html', '')],
    ['no local addresses (127.0.0.1, localhost, ws://)', (f) => f.set('api-url.js', "export const API_URL = 'ws://127.0.0.1:8787';")],
    ['permissions are exactly the planned seven', (f) => f.set('manifest.json', JSON.stringify({ ...manifest, permissions: [...manifest.permissions, 'tabs'] }))],
    ['no host permissions', (f) => f.set('manifest.json', JSON.stringify({ ...manifest, host_permissions: ['<all_urls>'] }))],
    ['CSP is the published one', (f) => f.set('manifest.json', JSON.stringify({ ...manifest, content_security_policy: { extension_pages: "script-src 'self' 'unsafe-eval'" } }))],
    ['icons are PNGs at their stated sizes', (f) => f.delete('icons/icon-48.png')],
    ['icons are PNGs at their stated sizes', (f) => f.set('icons/icon-128.png', f.get('icons/icon-16.png'))],
    ['icons are PNGs at their stated sizes', (f) => f.set('manifest.json', JSON.stringify({ ...manifest, icons: undefined, action: { default_title: 'Bluff' } }))],
    ['no remote scripts', (f) => f.set('panel.html', `${f.get('panel.html')}<script src="https://cdn.example/x.js"></script>`)],
    ['secret scan of every file in the zip', (f) => f.set('api-url.js', `const k = 'rk_test_${'A'.repeat(24)}';`)],
    ['secret scan of every file in the zip', (f) => f.set('options.js', `const pass = '${'ab'.repeat(32)}';`)],
  ];
  for (const [check, plant] of planted) {
    const files = new Map(clean);
    plant(files);
    const result = checkZip(files).find(([name]) => name === check);
    assert.equal(result[1], 'FAIL', check);
    if (check.startsWith('secret')) assert.match(result[2], /^1 hit\(s\): /, 'a count and a kind, never the match');
    assert.doesNotMatch(result[2], /rk_test_A|abab/, 'the secret itself is never shown');
  }
});

test('no published extension script or site client script can run text as code or write raw HTML', () => {
  const sources = [...publishedFiles()].filter(([n]) => /\.(js|html)$/.test(n)).map(([n, c]) => [`extension/${n}`, c.toString('utf8')]);
  const site = new URL('../site/app/', import.meta.url).pathname;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const file of walk(site).filter((f) => /\.(js|jsx)$/.test(f))) sources.push([path.relative(site, file), fs.readFileSync(file, 'utf8')]);
  assert.ok(sources.length > 40);
  for (const [name, text] of sources) {
    const code = text.replace(/^\s*\/\/.*$/gm, '');
    for (const banned of [/\beval\s*\(/, /new\s+Function\s*\(/, /\.innerHTML\s*=/, /\.outerHTML\s*=/, /insertAdjacentHTML/, /document\.write/, /dangerouslySetInnerHTML/, /setTimeout\s*\(\s*['"`]/]) {
      assert.doesNotMatch(code, banned, `${name}: ${banned}`);
    }
  }
});
