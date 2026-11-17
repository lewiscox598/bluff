// Other kinds of note in the real side panel (task P4-22): the filter appears once another kind has come and
// works by keyboard; unsupported claims never show live, only in "Let's break it down", in a quieter style.
// The panel runs from extension/ with the stand-ins of scripts/panel-screenshots.js, in the silent harness.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { PANEL_STUB, serveExtension } from '../scripts/panel-screenshots.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }
let served;
let browser;
before(async () => {
  if (browserMissing) return;
  served = await serveExtension();
  browser = await openBrowser();
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 866, deviceScaleFactor: 1, mobile: false });
  await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: PANEL_STUB });
});
after(() => { browser?.close(); served?.server.close(); });
const value = async (expression) => (await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const enter = async () => {
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await wait(250);
};
const KINDS = [
  { id: 20, quote: 'Well, what I would say is that our town deserves better.', fallacy: 'question dodging', family: 'dodging', explanation: 'The answer may not address the question asked.', confidence: 0.82, sinceStart: 800, video: { replayable: true, start: 800, end: 804 } },
  { id: 21, quote: 'Crime has doubled under this council.', fallacy: 'claim with no reason given', family: 'unsupported', explanation: 'No reason or source was given for this in what Bluff heard.', confidence: 0.8, sinceStart: 820, video: { replayable: true, start: 820, end: 823 } },
];
const titles = () => value("[...document.querySelectorAll('#flags .flag__name')].map((n) => n.textContent)");

test('the filter, and unsupported claims only in the breakdown', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/panel.html?tab=1&scenario=flags` });
  await loaded;
  await wait(300);
  assert.equal(await value("document.getElementById('flag-filter').hidden"), true, 'only the twelve so far: no filter');

  await value(`__bluffEnd({ ...__bluffStates.flags, flags: [...__bluffStates.flags.flags, ...${JSON.stringify(KINDS)}] })`);
  await wait(300);
  assert.equal(await value("document.getElementById('flag-filter').hidden"), false);
  const all = await titles();
  assert.ok(all.includes('question dodging'), 'the dodge shows live');
  assert.ok(!all.includes('claim with no reason given'), 'the unsupported claim does not');

  await value("[...document.querySelectorAll('#flag-filter button')].find((b) => b.textContent === 'Other notes').focus()");
  await enter();
  assert.deepEqual(await titles(), ['question dodging']);
  assert.equal(await value("document.activeElement.textContent + ':' + document.activeElement.getAttribute('aria-pressed')"), 'Other notes:true');
  await value("[...document.querySelectorAll('#flag-filter button')].find((b) => b.textContent === 'Fallacies').focus()");
  await enter();
  assert.ok(!(await titles()).includes('question dodging'));

  await value('__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })');
  await wait(300);
  await value("document.getElementById('breakdown').click()");
  await wait(600);
  const quiet = await value("[...document.querySelectorAll('.group__item.flag--quiet .flag__quote')].map((q) => q.textContent)");
  assert.deepEqual(quiet, ['“Crime has doubled under this council.”'], 'in the breakdown, quieter');
  assert.deepEqual(browser.errors, []);
});
