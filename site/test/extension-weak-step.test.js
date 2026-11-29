// Task P4-22g: the real on-page B (extension/page-b.js) says "A possible weak step" for a note of another kind
// and keeps "A possible fallacy" for the twelve, with "Made by AI (Bluff)" either way (L-02). The B runs on the
// demo's placeholder page (scripts/demo-video.js) in the silent harness; its shadow root is closed, so the
// note is read through the DevTools DOM tree, which can see into it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { serve } from '../scripts/demo-video.js';
import { EXTENSION } from '../scripts/panel-screenshots.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }
let served;
let browser;
before(async () => {
  if (browserMissing) return;
  served = await serve();
  browser = await openBrowser();
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
});
after(() => { browser?.close(); served?.server.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const value = async (expression) => (await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

// The text of the element with class "note", wherever it is, closed shadow roots included.
async function noteText() {
  const { root } = await browser.page.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = (node) => {
    const cls = node.attributes?.[node.attributes.indexOf('class') + 1];
    if (node.attributes?.includes('class') && cls === 'note') return (node.children ?? []).filter((c) => c.nodeType === 3).map((c) => c.nodeValue).join('');
    for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? []), ...(node.contentDocument ? [node.contentDocument] : [])]) {
      const found = find(child);
      if (found !== null) return found;
    }
    return null;
  };
  return find(root);
}

async function openB(flag) {
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/demo-b.html` });
  await loaded;
  await wait(400);
  const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
  await value(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
  await value(`chrome.runtime.sendMessage = async (m) => (m?.type === 'explain' ? { text: 'A plain explanation.' } : {})`);
  await value('Object.assign(__bluffClock, { base: 606, at: Date.now(), paused: false })');
  const now = await value('Date.now()');
  await value(`__bluffSend({ type: 'flags', flags: [${JSON.stringify({ ...flag, sinceStart: 600, startWall: now - 2600, endWall: now - 200 })}] })`);
  await wait(300);
  const box = await value("(() => { const r = document.querySelector('bluff-b').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; })()");
  const at = { x: Math.round(box.x + box.w - 20), y: Math.round(box.y + 20), button: 'left', clickCount: 1 };
  await browser.page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
  await browser.page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
  await wait(500);
  return noteText();
}

test('the on-page B says "possible weak step" for a dodging note and "possible fallacy" for a straw man', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  const base = { quote: 'Well, what I would say is that our town deserves better.', explanation: 'x', confidence: 0.82 };
  assert.equal(await openB({ ...base, id: 901, fallacy: 'question dodging', family: 'dodging' }), 'A possible weak step, not a ruling on who is right. Made by AI (Bluff).');
  assert.equal(await openB({ ...base, id: 902, fallacy: 'straw man' }), 'A possible fallacy, not a ruling on who is right. Made by AI (Bluff).');
  assert.deepEqual(browser.errors, []);
});
