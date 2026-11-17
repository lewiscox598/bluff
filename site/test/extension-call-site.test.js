// Live calls and meetings in the real side panel (task L-01): on a call site the panel says why Bluff won't
// start, and Start stays off; on any other page it is as before. The panel runs from extension/ with the
// stand-ins of scripts/panel-screenshots.js, in the silent harness. Skipped when no headless browser is installed.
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

test('on a call site the panel explains and keeps Start off; elsewhere Start is on', { skip: browserMissing }, async () => {
  browser.errors.length = 0;
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${served.base}/panel.html?tab=1&scenario=ready` });
  await loaded;
  await wait(300);
  assert.equal(await value("document.getElementById('start').disabled"), false, 'an ordinary page');
  assert.equal(await value("document.getElementById('call-site').hidden"), true);

  await value("__bluffEnd({ ...__bluffStates.ready, tab: { title: 'Weekly sync', url: 'https://meet.google.com/abc-defg-hij' } })");
  await wait(300);
  assert.equal(await value("document.getElementById('start').disabled"), true, 'Start is off');
  assert.equal(await value("document.getElementById('call-site').hidden"), false);
  assert.match(await value("document.getElementById('call-site').textContent"), /^Bluff doesn’t listen to live calls, where everyone would need to agree to being recorded\. This tab is a call or meeting site/);

  await value("__bluffEnd({ ...__bluffStates.ready, tab: { title: 'Debate', url: 'https://www.youtube.com/watch?v=1' } })");
  await wait(300);
  assert.equal(await value("document.getElementById('start').disabled"), false, 'back to normal');
  assert.deepEqual(browser.errors, []);
});
