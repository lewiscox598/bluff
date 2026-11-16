// The Web Store listing draft (docs/WEB_STORE_LISTING.md, task P3-12s; security item 6): one justification
// for every permission the published manifest asks for, and none for a permission it does not.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { publishedFiles } from './extension-package.js';

const listing = readFileSync(new URL('../docs/WEB_STORE_LISTING.md', import.meta.url), 'utf8');

test('the listing draft justifies every published permission, and only those', () => {
  const manifest = JSON.parse(publishedFiles().get('manifest.json'));
  const table = listing.split('## Permission justifications')[1].split('\n## ')[0];
  const rows = [...table.matchAll(/^\| `([A-Za-z]+)` \| (.+) \|$/gm)].map(([, name, text]) => [name, text]);
  assert.deepEqual(rows.map(([name]) => name).sort(), [...manifest.permissions].sort());
  for (const [name, text] of rows) assert.ok(text.length > 60, `${name}: a real justification`);
  assert.match(listing, /## Single purpose\n\n> Bluff has one purpose:/);
  assert.match(listing, /Limited Use requirements/);
  assert.match(listing, /^\*\*Status: draft[^\n]*For Lewis/m, 'marked as a draft for Lewis');
  const short = listing.match(/\*\*Short description\*\*[^\n]*\n\n> ([^\n]+)/)[1];
  assert.ok(short.length <= 132, `short description is ${short.length} characters`);
  assert.doesNotMatch(listing, /—/, 'no em dashes');
});
