// The API's deploy package (plan task 7; security item 1): only run-time files, never tests, live tests,
// tools or .env, and every file the code reads at run time is in it. Offline: reads files only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUNTIME_ASSETS, deployFiles } from './deploy-files.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('the deploy package holds server.js and what it needs at run time, and nothing else', () => {
  const files = deployFiles();
  for (const file of files) assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is missing`);
  for (const needed of ['proxy/server.js', 'proxy/api.js', 'proxy/session.js', 'proxy/limits.js', 'proxy/db/connect.js', 'proxy/package-lock.json']) {
    assert.ok(files.includes(needed), `${needed} is not in the package`);
  }
  for (const file of files) {
    assert.doesNotMatch(file, /\.(test|live)\.js$|(^|\/)\.env|node_modules|deploy-files|extension-package|migrate|check-|soak-/, `${file} should not be deployed`);
  }
  // Every file read through new URL('…', import.meta.url) must be shipped.
  for (const file of files.filter((f) => f.endsWith('.js'))) {
    for (const match of fs.readFileSync(path.join(ROOT, file), 'utf8').matchAll(/new URL\(\s*'([^']+)',\s*import\.meta\.url\s*\)/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
      assert.ok(files.includes(target), `${file} reads ${target}, which is not in the package`);
      assert.ok(RUNTIME_ASSETS.includes(target) || /\.js$|\/package\.json$/.test(target), `${target}: add it to RUNTIME_ASSETS`);
    }
  }
});
