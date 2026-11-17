// Task P4-20 in the real side panel, by keyboard alone: "I heard one" while listening, the kind picker, "You
// and Bluff" after listening, the pattern counts in storage, the patterns view and Clear. Also: off unless
// spotItFirst is set, and nothing about marks or patterns in any message the panel sends. The panel runs from
// extension/ with the stand-ins of scripts/panel-screenshots.js, plus an in-memory chrome.storage.local, in the
// silent harness. Skipped, with the reason, when no headless browser is installed.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { PANEL_STUB, serveExtension } from '../scripts/panel-screenshots.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }

let served;
let browser;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  if (browserMissing) return;
  served = await serveExtension();
  browser = await openBrowser();
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 866, deviceScaleFactor: 1, mobile: false });
  await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: PANEL_STUB });
});
after(() => { browser?.close(); served?.server.close(); });

const value = async (expression) => {
  const { result, exceptionDetails } = await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const key = async (k, code, vk, text) => {
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  await wait(150);
};
const enter = () => key('Enter', 'Enter', 13, '\r');
const until = async (expression, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await value(expression)) return true; await wait(100); }
  return false;
};
// An in-memory chrome.storage.local over the stand-in's answers, with spotItFirst as given; and a record of every
// message the panel sends to the service worker or over a websocket.
const SETUP = (on) => `(() => {
  const store = { ${on ? 'spotItFirst: true' : ''} };
  window.__bluffStore = store;
  const local = chrome.storage.local;
  const base = local.get;
  local.get = async (keys) => { const b = await base(keys); const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(store);
    const out = { ...b }; for (const k of list) if (k in store) out[k] = store[k]; return out; };
  local.set = async (items) => { Object.assign(store, JSON.parse(JSON.stringify(items))); };
  local.remove = async (keys) => { for (const k of [].concat(keys)) delete store[k]; };
  window.__bluffSent = [];
  const send = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = (m) => { window.__bluffSent.push(JSON.stringify(m)); return send(m); };
  const WS = window.WebSocket;
  window.WebSocket = class extends WS { send(text) { window.__bluffSent.push(text); return super.send(text); } };
})()`;
async function open(on) {
  const added = await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: SETUP(on) });
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/panel.html?tab=1&scenario=listening` });
  await loaded;
  await browser.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier });
  await wait(300);
}
const at = (state) => value(`__bluffEnd(${state})`).then(() => wait(250));
const flagsUpTo = (n) => `__bluffStates.flags.flags.slice().sort((a, b) => a.sinceStart - b.sinceStart).slice(0, ${n})`;

test('spot it first is off unless spotItFirst is set', { skip: browserMissing }, async () => {
  await open(false);
  assert.equal(await value("document.getElementById('spot').hidden"), true);
  assert.equal(await value("document.querySelectorAll('.spot__mark').length"), 0);
});

test('mark moments by keyboard, compare after listening, keep only counts, and clear them', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  await open(true);
  // 6:10 into listening: a mark, with its kind picked from the list.
  await at('{ ...__bluffStates.listening, elapsed: 370 }');
  await value("document.querySelector('.spot__mark').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.spot__kinds')"), 'the kind picker opens');
  assert.equal(await value('document.activeElement.textContent'), 'I heard one', 'focus stays on the button');
  await value("[...document.querySelectorAll('.spot__kinds button')].find((b) => b.textContent === 'appeal to authority').focus()");
  await enter();
  assert.equal(await value("document.querySelector('.spot__note').textContent"), 'Marked at 6:10: possible appeal to authority.');
  // The first note arrives (its words at 6:12); then at 10:00 a mark with no kind (Esc closes the picker).
  await at(`{ ...__bluffStates.listening, elapsed: 380, flags: ${flagsUpTo(1)} }`);
  await at(`{ ...__bluffStates.listening, elapsed: 600, flags: ${flagsUpTo(2)} }`);
  await value("document.querySelector('.spot__mark').focus()");
  await enter();
  await value("document.querySelector('.spot__kinds button').focus()");
  await key('Escape', 'Escape', 27);
  assert.equal(await value("document.querySelectorAll('.spot__kinds').length"), 0, 'Esc closes the picker');
  // The last note arrives, and listening stops.
  await at(`{ ...__bluffStates.listening, elapsed: 730, flags: ${flagsUpTo(3)} }`);
  await at('{ ...__bluffStates.ready, capturedTabId: null }');

  await value("document.getElementById('breakdown').focus()");
  await enter();
  assert.ok(await until("document.querySelectorAll('.spot__line').length === 4"), 'You and Bluff');
  assert.deepEqual(await value("[...document.querySelectorAll('.spot__line')].map((l) => l.textContent)"), [
    'You and Bluff both noticed the moment at 6:10. You both heard a possible appeal to authority.',
    'Bluff noted a possible false dilemma at 9:47. You didn\'t mark it.',
    'You marked 10:00. Bluff didn\'t flag it. Bluff can miss things too: listen again if you like.',
    'Bluff noted a possible straw man at 12:04. You didn\'t mark it.',
  ]);

  const store = await value('window.__bluffStore.spotPatterns');
  const week = Object.values(store.weeks)[0];
  assert.deepEqual(week, { kinds: { 'appeal to authority': { noted: 1, first: 1, same: 1 }, 'false dilemma': { noted: 1, first: 0, same: 0 }, 'straw man': { noted: 1, first: 0, same: 0 } }, extra: 1 });
  const everything = await value('window.__bluffStore');
  assert.deepEqual(Object.keys(everything).sort(), ['spotItFirst', 'spotPatterns'], 'nothing else is kept');
  assert.doesNotMatch(JSON.stringify(everything), /famous chef|bridge|every car|stream\.example|Harbour/, 'counts only');
  const sent = (await value('window.__bluffSent')).join('\n');
  assert.ok(sent.length > 0, 'messages were recorded');
  assert.doesNotMatch(sent, /spotPatterns|arrivedAt|"marks"|I heard one|Marked at/, 'no mark or pattern leaves the panel');

  // Your patterns: open from the stopped view, then Clear, with its confirmation.
  await value("document.getElementById('back').click()");
  await wait(200);
  await value("document.querySelector('[data-open-patterns]').focus()");
  await enter();
  assert.ok(await until("!document.getElementById('patterns-view').hidden && document.querySelectorAll('.patterns__line').length === 4"));
  assert.equal(await value('document.activeElement.id'), 'patterns-back', 'focus moves to the view');
  assert.deepEqual(await value("[...document.querySelectorAll('.patterns__line')].map((l) => l.textContent)"), [
    'Possible straw man: not enough yet.', 'Possible false dilemma: not enough yet.', 'Possible appeal to authority: not enough yet.', // ties: the twelve's order
    'You also marked 1 moment Bluff didn\'t flag.',
  ]);
  await value("[...document.querySelectorAll('#patterns-actions button')].find((b) => b.textContent === 'Clear my patterns').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.patterns__confirm')"), 'it asks first');
  assert.equal(await value('document.activeElement.textContent'), 'Keep them', 'focus on the safe choice');
  assert.ok(await value("'spotPatterns' in window.__bluffStore"), 'nothing cleared yet');
  await value("[...document.querySelectorAll('#patterns-actions button')].find((b) => b.textContent === 'Yes, clear them').focus()");
  await enter();
  assert.ok(await until("!('spotPatterns' in window.__bluffStore)"), 'cleared');
  assert.ok(await until("document.querySelector('.patterns__line')?.textContent.startsWith('Nothing yet')"));
  assert.deepEqual(browser.errors, []);
});

test('the keyboard shortcut marks the moment, leaves the focus where it is, and does nothing while off (task P4-20d)', { skip: browserMissing }, async () => {
  await open(true);
  await at('{ ...__bluffStates.listening, elapsed: 125 }');
  await value("document.getElementById('stop').focus()");
  await value("__bluffMessage({ type: 'spot-mark' })");
  assert.ok(await until("document.querySelector('.spot__note')?.textContent === 'Marked at 2:05. Which kind, if you know?'"));
  assert.equal(await value('document.activeElement.id'), 'stop', 'the focus stays put');
  assert.equal(await value("document.querySelector('.spot__mark').getAttribute('aria-keyshortcuts')"), 'Alt+Shift+B');

  await open(false);
  await at('{ ...__bluffStates.listening, elapsed: 125 }');
  await value("__bluffMessage({ type: 'spot-mark' })");
  await wait(300);
  assert.equal(await value("document.querySelectorAll('.spot__note').length"), 0, 'off: nothing happens');
});
