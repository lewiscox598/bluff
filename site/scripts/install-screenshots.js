// Screenshots of the real built side panel for the install guide (task P4-05), light and dark, made in the
// silent harness (browser.js: headless, --mute-audio, the pmset watchdog). The panel is extension/panel.html
// as built, with the stand-in service worker and API of panel-screenshots.js; the notes in it are invented.
//
//   node scripts/install-screenshots.js      (from site/)
//   -> public/install/<step>-<theme>.png, 360 px wide
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { CONTRAST, openBrowser } from './browser.js';
import { PANEL_STUB, serveExtension } from './panel-screenshots.js';

export const OUT = join(SITE_DIR, 'public/install');
// The guide's steps that show the panel: the file name and the panel's scenario. Each is cut just below
// the panel's last visible part.
export const SHOTS = [
  ['sign-in', 'signed-out'],
  ['notice', 'consent'],
  ['start', 'ready'],
  ['notes', 'flags'],
];
const BOTTOM = `Math.ceil(Math.max(...[...document.body.querySelectorAll('*')].filter((e) => e.offsetParent !== null || e.tagName === 'BODY').map((e) => e.getBoundingClientRect().bottom).filter((b) => b < 866)) + 16)`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { server, base } = await serveExtension();
  const { page, errors, close } = await openBrowser();
  const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const problems = [];
  try {
    mkdirSync(OUT, { recursive: true });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PANEL_STUB });
    await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 866, deviceScaleFactor: 2, mobile: false });
    for (const theme of ['light', 'dark']) {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      for (const [name, scenario] of SHOTS) {
        errors.length = 0;
        const loaded = page.once('Page.loadEventFired');
        await page.send('Page.navigate', { url: `${base}/panel.html?tab=1&scenario=${scenario}` });
        await loaded;
        await sleep(300);
        const contrast = await value(CONTRAST);
        const height = Math.min(866, await value(BOTTOM));
        const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 360, height, scale: 1 } });
        writeFileSync(join(OUT, `${name}-${theme}.png`), Buffer.from(data, 'base64'));
        console.log(`${name}-${theme}.png  lowest text ${contrast.ratio}:1  errors ${errors.length}`);
        if (errors.length || contrast.ratio < 4.5) problems.push(name);
      }
    }
  } finally {
    close();
    server.close();
  }
  if (problems.length) { console.log(`PROBLEM: ${problems.join(', ')}`); process.exit(1); }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error); process.exit(1); });
