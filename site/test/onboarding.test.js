// Onboarding and the install guide (task P4-05). One test per risk: a step telling people to press a button
// the extension doesn't have; a screenshot missing, the wrong size, or not from the real panel; and the
// checklist dropping one of its four steps.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHECKLIST } from '../app/account/checklist.js';
import { SHOTS } from '../scripts/install-screenshots.js';

const read = (path) => readFileSync(new URL(path, import.meta.url));
const panel = read('../../extension/panel.html').toString();
const pngSize = (bytes) => ({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) });

test('every button the guide and the checklist quote is one the built panel has', () => {
  const install = read('../app/install/page.jsx').toString();
  const quoted = [...`${install} ${CHECKLIST.map((c) => c.text).join(' ')}`.matchAll(/(?:press|Pressing) “([^”]+)”/gi)].map((m) => m[1]);
  assert.ok(quoted.length >= 5, `buttons quoted: ${quoted}`);
  for (const label of quoted.filter((l) => l !== 'Add to Chrome')) assert.match(panel, new RegExp(`>(<span[^>]*></span>)?${label}</button>`), label);
});

test('each guide screenshot exists in both themes, from the harness, at the size the page states', () => {
  const install = read('../app/install/page.jsx').toString();
  for (const [name] of SHOTS) {
    const stated = Number(install.match(new RegExp(`shot: '${name}', height: (\\d+)`))?.[1]);
    for (const theme of ['light', 'dark']) {
      const { width, height } = pngSize(read(`../public/install/${name}-${theme}.png`));
      assert.equal(width, 720, `${name}-${theme}: 360 CSS px at 2x`);
      assert.ok(Math.abs(height / 2 - stated) <= 1, `${name}-${theme}: ${height / 2} high, page says ${stated}`);
    }
  }
  assert.match(read('../scripts/install-screenshots.js').toString(), /import \{ CONTRAST, openBrowser \} from '\.\/browser\.js'/, 'the silent harness');
});

test('the checklist has its four steps in order: install, sign in, the notice, a video', () => {
  assert.deepEqual(CHECKLIST.map((c) => c.title), ['Install the extension', 'Sign in to the extension', 'Read the notice', 'Try a video']);
  assert.equal(CHECKLIST[0].href, '/install');
  const page = read('../app/account/page.jsx').toString();
  assert.match(page, /<details className="card checklist" open=\{newcomer\}>/, 'open until the plan is live');
});
