// The extension cannot load files outside its own folder, so it keeps a copy of the design tokens.
// This test fails if the copy and design/tokens.css drift apart. Fix by copying the design file over.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('extension/tokens.css is an exact copy of design/tokens.css', () => {
  const design = readFileSync(new URL('../design/tokens.css', import.meta.url), 'utf8');
  const extension = readFileSync(new URL('../extension/tokens.css', import.meta.url), 'utf8');
  assert.equal(extension, design);
});
