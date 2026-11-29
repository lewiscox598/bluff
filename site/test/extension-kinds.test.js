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

test('the argument map: the outline kept while listening, mapped in the breakdown, with missing reasons said', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/panel.html?tab=1&scenario=flags` });
  await loaded;
  await wait(300);
  await value(`__bluffMessage({ type: 'outline', claims: [{ claim: 'The town should build the bypass.', reasons: ['Lorries are cracking the old buildings.'], objections: ['The shops may lose passing trade.'] }] })`);
  await value(`__bluffMessage({ type: 'outline', claims: [{ claim: 'Crime has doubled.', reasons: [], objections: [] }] })`);
  await value('__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })');
  await wait(300);
  await value("document.getElementById('breakdown').click()");
  await wait(500);
  assert.equal(await value("document.getElementById('arg-map').hidden"), false, 'the map section shows');
  await value("document.getElementById('arg-map-make').focus()");
  await enter();
  await wait(400);
  const claims = await value("[...document.querySelectorAll('.arg-map__claim')].map((c) => c.textContent)");
  assert.equal(claims.length, 2);
  assert.match(claims[0], /The town should build the bypass\.Reasons givenLorries are cracking the old buildings\.Objections raisedThe shops may lose passing trade\./);
  assert.match(claims[1], /Crime has doubled\.Reasons givenNo reason given in what Bluff heard\./);
  assert.match(await value("document.querySelector('#arg-map .note').textContent"), /Made by AI \(Bluff\)/);
  assert.deepEqual(browser.errors, []);
});

test('with no outline (the map off) there is no map section', { skip: browserMissing }, async () => {
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/panel.html?tab=1&scenario=breakdown` });
  await loaded;
  await wait(300);
  await value('__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })');
  await wait(300);
  await value("document.getElementById('breakdown').click()");
  await wait(400);
  assert.equal(await value("document.getElementById('arg-map').hidden"), true);
});

// Task P4-22g: a note of another kind is a possible weak step, not a fallacy; the twelve keep their wording.
test('the panel says "possible weak step" for a dodging note and "possible fallacy" for a straw man', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/panel.html?tab=1&scenario=flags` });
  await loaded;
  await wait(300);
  assert.equal(await value("document.getElementById('flags-heading').textContent"), 'Possible fallacies', 'only the twelve so far');
  await value(`__bluffEnd({ ...__bluffStates.flags, flags: [...__bluffStates.flags.flags, ...${JSON.stringify(KINDS)}] })`);
  await wait(300);
  assert.equal(await value("document.getElementById('flags-heading').textContent"), 'Possible weak steps');
  const open = async (label) => {
    await value(`document.querySelector('[aria-label="${label}"]').click()`);
    await wait(300);
    return value("document.querySelector('#flags .explain .note').firstChild.textContent");
  };
  assert.equal(await open('Jump to 13:20 in the video'), 'A possible weak step, not a ruling on who is right. ', 'the dodge');
  assert.equal(await open('Jump to 12:04 in the video'), 'A possible fallacy, not a ruling on who is right. ', 'the straw man');
  assert.deepEqual(browser.errors, []);
});
