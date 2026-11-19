// The brand in the extension and its store graphics (task P4-03, direction A): the panel's wordmark is the
// sans with the ochre rule, as on the site; the B's letter is the sans with its own ochre rule (the pulse
// keeps ::after); serif stays only for quoted speech; and the store graphics are at the Web Store's sizes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pngSize } from './package-extension.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const rule = (css, selector) => new RegExp(`(?:^|\\n)${selector.replace(/[.:()]/g, '\\$&')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';

test('the panel wordmark and the B use the sans with an ochre rule, and serif is only for speech', () => {
  const panel = read('../extension/panel.css');
  assert.match(rule(panel, '.wordmark'), /font-family: var\(--font-sans\)/);
  assert.match(rule(panel, '.wordmark::after'), /background-color: var\(--annotation\)/);
  const b = read('../extension/page-b.css');
  assert.match(rule(b, '.page-b__button'), /font-family: var\(--font-sans\)/);
  assert.match(rule(b, '.page-b__button::before'), /background-color: var\(--annotation\)/);
  assert.match(b, /\.page-b--pulse \.page-b__button::after/, 'the pulse ring is still ::after');
  for (const [name, css] of [['panel.css', panel], ['page-b.css', b]]) {
    for (const block of css.split('}').filter((r) => /--font-serif/.test(r))) {
      assert.match(block, /font-style: italic/, `${name}: serif only for quoted speech, in italic`);
    }
  }
});

test('the Web Store graphics are at the store\'s sizes', () => {
  const size = (name) => pngSize(readFileSync(new URL(`../design/store/${name}`, import.meta.url)).toString('latin1'));
  assert.deepEqual(size('store-icon-128.png'), { width: 128, height: 128 });
  assert.deepEqual(size('promo-small-440x280.png'), { width: 440, height: 280 });
  for (const theme of ['light', 'dark']) assert.deepEqual(size(`screenshot-1280x800-${theme}.png`), { width: 1280, height: 800 });
});
