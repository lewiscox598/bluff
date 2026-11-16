// The API and the extension must agree on the consent notice's version, or nobody could ever start
// listening (or, worse, an old notice would count). Fix by copying proxy/consent-version.js over.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('extension/consent-version.js is an exact copy of proxy/consent-version.js', () => {
  const original = readFileSync(new URL('./consent-version.js', import.meta.url), 'utf8');
  const copy = readFileSync(new URL('../extension/consent-version.js', import.meta.url), 'utf8');
  assert.equal(copy, original);
});
