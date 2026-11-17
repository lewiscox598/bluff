// Task P4-19 in the real side panel: moment cards and the summary, by keyboard alone. The panel runs from
// extension/ with the stand-in `chrome` and API of scripts/panel-screenshots.js, in the silent harness
// (headless, --mute-audio, the pmset watchdog). The harness browser's clipboard refuses an unfocused page,
// which is the case the fallback exists for; saved images go to a temporary folder. Skipped, with the reason,
// when no headless browser is installed.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { PANEL_STUB, serveExtension } from '../scripts/panel-screenshots.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }

let served;
let browser;
let saved;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  if (browserMissing) return;
  served = await serveExtension();
  browser = await openBrowser();
  saved = mkdtempSync(join(tmpdir(), 'bluff-share-'));
  await browser.page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: saved });
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 866, deviceScaleFactor: 1, mobile: false });
  await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: PANEL_STUB });
});
after(() => { browser?.close(); served?.server.close(); if (saved) rmSync(saved, { recursive: true, force: true }); });

const value = async (expression) => {
  const { result, exceptionDetails } = await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const go = async (url) => { const loaded = browser.page.once('Page.loadEventFired'); await browser.page.send('Page.navigate', { url }); await loaded; await wait(300); };
const enter = async () => {
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};
const until = async (expression, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await value(expression)) return true; await wait(100); }
  return false;
};
// Sharing on, for the rest of a page's life: the stand-in's storage, plus shareCards.
const SHARE_ON = `(() => { const get = chrome.storage.local.get; chrome.storage.local.get = async (k) => ({ ...(await get(k)), shareCards: true }); })()`;

async function openFlag(shareOn) {
  const added = shareOn ? await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: SHARE_ON }) : null;
  await go(`${served.base}/panel.html?tab=1&scenario=explain`);
  if (added) await browser.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier });
  await value("document.querySelector('.flag .button--small').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.explain__fair')"), 'the explanation is open');
}

test('sharing is off unless shareCards is set', { skip: browserMissing }, async () => {
  await openFlag(false);
  assert.equal(await value("document.querySelectorAll('.share').length"), 0);
});

test('a moment card by keyboard: the menu, the text fallback when copying is refused, and a saved image', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  await openFlag(true);
  assert.ok(await until("document.querySelector('.share__toggle')"), 'Share this moment shows');
  await value("document.querySelector('.share__toggle').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.share__toggle')?.getAttribute('aria-expanded') === 'true'"));
  assert.deepEqual(await value("[...document.querySelectorAll('.share__actions button')].map((b) => b.textContent)"), ['Copy text', 'Copy image', 'Save image']);
  assert.equal(await value("document.activeElement.textContent"), 'Copy text', 'focus moves into the menu');

  await enter(); // Copy text: the harness's clipboard refuses, so the text is shown to copy by hand
  assert.ok(await until("document.querySelector('.share__fallback')"), 'the fallback appears');
  const fallback = await value("(() => { const a = document.querySelector('.share__fallback'); return { focused: document.activeElement === a, selected: a.selectionEnd - a.selectionStart === a.value.length, text: a.value }; })()");
  assert.equal(fallback.focused, true, 'focus moves to it');
  assert.equal(fallback.selected, true, 'and it is selected');
  assert.match(fallback.text, /^“So they want every car off the road by next summer\.”\nAutomatic transcript, may contain errors\.\n\nPossible straw man \(Fairly sure, 86%\)\nAt 12:04 in the video on stream\.example\nhttps:\/\/stream\.example\/meeting/);
  assert.match(fallback.text, /At its strongest: .+\n\nA question to ask: .+\?/);
  assert.match(await value("document.querySelector('.share__status').textContent"), /Copying was not allowed here/);

  await value("[...document.querySelectorAll('.share__actions button')].find((b) => b.textContent === 'Save image').focus()");
  await enter();
  const end = Date.now() + 5000;
  while (!readdirSync(saved).some((f) => f.endsWith('.png')) && Date.now() < end) await wait(100);
  const file = readdirSync(saved).find((f) => f.endsWith('.png'));
  assert.equal(file, 'bluff-moment-8.png');
  const png = readFileSync(join(saved, file));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200, 'the card is 1200 px wide');
  assert.equal(png.subarray(37, 41).toString(), 'iTXt', 'the AI marking comes straight after the header (task L-02)');
  assert.ok(png.includes('trainedAlgorithmicMedia'));
  assert.ok(png.readUInt32BE(20) >= 630, 'and at least 630 px tall');
  assert.match(await value("document.querySelector('.share__status').textContent"), /Saved the image/);
  assert.deepEqual(browser.errors, []);
});

test('the summary by keyboard, after "Let\'s break it down"', { skip: browserMissing }, async () => {
  const added = await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: SHARE_ON });
  await go(`${served.base}/panel.html?tab=1&scenario=breakdown`);
  await browser.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier });
  await value('__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })');
  await wait(300);
  await value("document.getElementById('breakdown').focus()");
  await enter();
  assert.ok(await until("document.querySelector('#summary-share .share__toggle')"), 'Share the summary shows once the overview is written');
  await value("document.querySelector('#summary-share .share__toggle').focus()");
  await enter();
  assert.ok(await until("document.activeElement?.textContent === 'Copy text'"));
  await enter();
  assert.ok(await until("document.querySelector('#summary-share .share__fallback')"));
  const text = await value("document.querySelector('#summary-share .share__fallback').value");
  assert.match(text, /^Bluff’s notes on stream\.example: 3 possible fallacies\n\nBluff noticed three possible fallacies/);
  assert.deepEqual([...text.matchAll(/^\d\. (Possible [a-z ]+) \(/gm)].map((m) => m[1]), ['Possible appeal to authority', 'Possible false dilemma', 'Possible straw man'], 'in time order');
  assert.match(text, /Bluff suggests; it does not judge\./);
});
