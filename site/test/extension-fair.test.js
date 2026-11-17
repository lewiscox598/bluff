// Task P4-18 in the real extension pages: the fair version and the question to ask, in the side panel (an
// opened flag, and "Let's break it down") and in the on-page B, each reached by keyboard alone. The panel and
// the B run from extension/ with the stand-in `chrome` and API of scripts/panel-screenshots.js, in the silent
// harness (headless, --mute-audio, the pmset watchdog; the B's video has no source). Skipped, with the reason,
// when no headless browser is installed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { EXPLAIN, EXTENSION, FAIR, FLAGS, PANEL_STUB, serveExtension } from '../scripts/panel-screenshots.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }

let served;
let browser;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  if (browserMissing) return;
  served = await serveExtension();
  browser = await openBrowser();
});
after(() => { browser?.close(); served?.server.close(); });

const value = async (expression) => {
  const { result, exceptionDetails } = await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const go = async (url) => { const loaded = browser.page.once('Page.loadEventFired'); await browser.page.send('Page.navigate', { url }); await loaded; };
const press = async (key, code, windowsVirtualKeyCode, text) => {
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode, ...(text ? { text } : {}) });
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
};
const enter = () => press('Enter', 'Enter', 13, '\r');
const until = async (expression, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await value(expression)) return true; await wait(100); }
  return false;
};

test('the side panel shows the fair version and the question, reached by keyboard', { skip: browserMissing }, async () => {
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 866, deviceScaleFactor: 1, mobile: false });
  const stub = await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: PANEL_STUB });
  try {
    // An opened flag: Enter on its Jump button opens the explanation, with both new parts as text.
    browser.errors.length = 0;
    await go(`${served.base}/panel.html?tab=1&scenario=explain`);
    await wait(300);
    await value("document.querySelector('.flag .button--small').focus()");
    await enter();
    assert.ok(await until("document.querySelector('.explain__fair')"), 'the fair version appears');
    const newest = FLAGS.at(-1).id; // the panel lists the newest first
    assert.deepEqual(await value("[...document.querySelectorAll('.explain .explain__heading')].map((h) => h.textContent)"), ['What this means', 'At its strongest', 'A question to ask']);
    assert.equal(await value("document.querySelector('.explain__fair').textContent"), FAIR[newest][0]);
    assert.equal(await value("document.querySelector('.explain__question').textContent"), FAIR[newest][1]);
    assert.equal(await value("document.querySelector('.explain__text').textContent"), EXPLAIN[newest]);
    assert.match(await value("document.querySelector('.explain .note').textContent"), /A possible fallacy, not a ruling/, 'the "possible" note stays');
    assert.equal(await value("document.querySelector('.explain .ai-label')?.textContent"), 'Made by AI (Bluff)', 'labelled as AI (task L-02)');
    assert.match(await value("document.querySelector('#flags-section .ai-label').textContent"), /^Flags and their notes are made by AI \(Bluff\)/);

    // After Stop, Enter on "Let's break it down": every flag gets both parts.
    await go(`${served.base}/panel.html?tab=1&scenario=breakdown`);
    await wait(300);
    await value('__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })');
    await wait(300);
    await value("document.getElementById('breakdown').focus()");
    await enter();
    assert.ok(await until(`document.querySelectorAll('.group__item .explain__question').length === ${FLAGS.length}`), 'a question under every flag');
    assert.equal(await value("document.querySelectorAll('.group__item .explain__fair').length"), FLAGS.length);
    assert.deepEqual(browser.errors, []);
  } finally {
    await browser.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: stub.identifier });
  }
});

// The B lives in a closed shadow root; the DevTools protocol reads it with pierce, as assistive technology can.
async function bParts() {
  const { root } = await browser.page.send('DOM.getDocument', { depth: -1, pierce: true });
  const found = {};
  const walk = (node) => {
    const attrs = Object.fromEntries((node.attributes ?? []).reduce((pairs, v, i, all) => (i % 2 ? pairs : [...pairs, [v, all[i + 1]]]), []));
    for (const name of ['explain__fair', 'explain__question', 'explain__text']) {
      if ((attrs.class ?? '').split(' ').includes(name)) found[name] = { hidden: 'hidden' in attrs, text: (node.children ?? []).map((c) => c.nodeValue ?? '').join('') };
    }
    for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) walk(child);
  };
  walk(root);
  return found;
}

test('the on-page B shows the fair version and the question, opened by keyboard', { skip: browserMissing }, async () => {
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 914, deviceScaleFactor: 1, mobile: false });
  browser.errors.length = 0;
  await go(`${served.base}/b-page.html`);
  const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
  await value(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
  const at = await value('__bluffClock.at');
  const flag = FLAGS.at(-1);
  const { video, ...rest } = flag;
  await value(`__bluffSend({ type: 'flags', flags: [${JSON.stringify({ ...rest, startWall: at + 500, endWall: at + 2500 })}] })`);
  await wait(500);
  assert.equal((await bParts()).explain__fair?.hidden, true, 'hidden before any explanation');
  await press('Tab', 'Tab', 9); // the B is the page's first control
  await enter();
  const end = Date.now() + 5000;
  let parts = await bParts();
  while (parts.explain__fair?.hidden !== false && Date.now() < end) { await wait(150); parts = await bParts(); }
  assert.deepEqual(parts.explain__fair, { hidden: false, text: FAIR[flag.id][0] });
  assert.deepEqual(parts.explain__question, { hidden: false, text: FAIR[flag.id][1] });
  assert.equal(parts.explain__text.text, EXPLAIN[flag.id]);
  assert.deepEqual(browser.errors, []);
});
