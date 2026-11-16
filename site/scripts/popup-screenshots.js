// Screenshots of the extension's popup in its consent state (plan task 11), light and dark, at the popup's
// width (360 px): site/screenshots/popup-consent-light.png and popup-consent-dark.png. It reports, like
// screenshots.js, console errors, the lowest text contrast and whether every data-draft="legal" block shows.
//
//   node scripts/popup-screenshots.js      (from site/)
//
// The real extension is not loaded: extension/ is served on 127.0.0.1 and a stand-in `chrome` object says
// that no consent is recorded yet and gives a placeholder tab, so popup.js renders the consent view exactly
// as it would. Nothing is clicked, so nothing can start. The browser and its silence safeguards are in
// browser.js.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { CONTRAST, openBrowser } from './browser.js';

const EXTENSION = join(SITE_DIR, '../extension');
const OUT = join(SITE_DIR, 'screenshots');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

const CHROME_STUB = `Object.defineProperty(window, 'chrome', { value: {
  tabs: { query: async () => [{ id: 1, title: 'Harbour Street bypass: public meeting', url: 'https://stream.example/meeting' }] },
  storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } },
  runtime: { sendMessage: async () => ({ capturedTabId: null, problem: null }) },
} });`;

async function main() {
  const server = http.createServer((request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname).replace(/^\/+/, '');
    if (path.startsWith('..') || !TYPES[extname(path)]) { response.writeHead(404).end(); return; }
    try {
      const body = readFileSync(join(EXTENSION, path));
      response.writeHead(200, { 'Content-Type': TYPES[extname(path)] }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { page, errors, close } = await openBrowser();
  const results = [];
  try {
    mkdirSync(OUT, { recursive: true });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: CHROME_STUB });
    for (const theme of ['light', 'dark']) {
      errors.length = 0;
      await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 600, deviceScaleFactor: 2, mobile: false });
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      const loaded = page.once('Page.loadEventFired');
      await page.send('Page.navigate', { url: `${base}/popup.html` });
      await loaded;
      const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
      await value('new Promise((r) => setTimeout(r, 200))'); // popup.js renders after its async reads
      const state = await value(`({
        height: document.querySelector('.popup').getBoundingClientRect().height,
        shown: ['consent', 'idle', 'listening'].filter((id) => !document.getElementById(id).hidden),
        startDisabled: document.getElementById('start').disabled,
        drafts: [...document.querySelectorAll('[data-draft="legal"]')].filter((el) => el.getBoundingClientRect().height > 0).length,
        privacy: document.querySelector('#consent .privacy-link').href,
      })`);
      const contrast = await value(CONTRAST);
      const height = Math.ceil(state.height);
      const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 360, height, scale: 1 } });
      const file = `popup-consent-${theme}.png`;
      writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
      results.push({ file, size: `360x${height} (2x)`, ...state, contrast, errors: [...errors] });
    }
  } finally {
    close();
    server.close();
  }
  for (const r of results) {
    console.log(`${r.file.padEnd(26)} ${r.size}  view ${r.shown.join(',')}  start disabled ${r.startDisabled}  legal drafts shown ${r.drafts}  lowest text ${r.contrast.ratio}:1 (${r.contrast.element})  errors ${r.errors.length}  privacy link ${r.privacy}`);
  }
  const bad = results.filter((r) => r.errors.length || r.shown.join() !== 'consent' || !r.startDisabled || r.contrast.ratio < 4.5);
  for (const r of bad) console.log(`PROBLEM ${r.file}: ${JSON.stringify(r).slice(0, 400)}`);
  console.log(`${results.length} popup screenshots in ${OUT}; ${bad.length} with problems`);
  process.exit(bad.length ? 1 : 0);
}

main().catch((error) => { console.error(error); process.exit(1); });
