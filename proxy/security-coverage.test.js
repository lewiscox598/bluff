// The security coverage map (security-coverage.js, task P3-12s) names only tests that exist, covers all eight
// items of the plan's security table, and gives every check without a test a status and a note.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ITEMS } from './security-coverage.js';

const ROOT = new URL('..', import.meta.url);
const titles = new Map();
function titlesOf(file) {
  if (!titles.has(file)) {
    const text = readFileSync(new URL(file, ROOT), 'utf8');
    titles.set(file, new Set([...text.matchAll(/^test\('((?:[^'\\]|\\.)*)'/gm)].map((m) => m[1].replace(/\\'/g, "'"))));
  }
  return titles.get(file);
}

test('every named test exists, all eight items are mapped, and every check has a status (and a note if not fully tested)', () => {
  assert.deepEqual(ITEMS.map((i) => i.item), [1, 2, 3, 4, 5, 6, 7, 8]);
  const plan = readFileSync(new URL('docs/PHASE3_PLAN.md', ROOT), 'utf8');
  for (const { item, name, checks } of ITEMS) {
    assert.ok(plan.includes(`| ${item} | ${name} |`), `item ${item} is "${name}" in the plan`);
    assert.ok(checks.length > 0);
    for (const { check, status, tests, note } of checks) {
      assert.ok(['covered', 'partial', 'gap', 'manual'].includes(status), `${item}: ${check}`);
      if (status !== 'covered' || tests.length === 0) assert.ok(note && note.length > 20, `${item}: ${check} needs a note`);
      if (status === 'covered' || status === 'partial') assert.ok(tests.length > 0 || note, `${item}: ${check}`);
      for (const ref of tests) {
        const [file, title] = ref.split(/: (.*)/s);
        assert.ok(titlesOf(file).has(title), `${item}: no test "${title}" in ${file}`);
      }
    }
  }
});
