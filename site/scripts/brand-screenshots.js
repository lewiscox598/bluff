// Screenshots of the brand directions mockup (task P4-02, design/mockups/12-brand-directions.html): each
// direction at 1440, 768 and 390 px wide, light and dark, written to design/mockups/12-brand-<d>-<theme>-<width>.png.
// Per shot it reports the measurable checklist items of docs/DESIGN_RULES.md:
// - the lowest text contrast;
// - horizontal scroll;
// - the number of font sizes in the page (the board label excluded);
// - controls under 44 px;
// - console errors.
//
//   node scripts/brand-screenshots.js      (from site/; serves design/ on 127.0.0.1 only)
//
// The browser and its silence safeguards (headless, --mute-audio, the pmset watchdog) are in browser.js. The
// mockup has no media and nothing is clicked.
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { CONTRAST, openBrowser } from './browser.js';

const DESIGN = join(SITE_DIR, '../design');
const TYPES = { '.html': 'text/html', '.css': 'text/css' };
const WIDTHS = [1440, 768, 390];

const MEASURE = `(() => {
  const page = document.querySelector('.board:not([hidden])');
  const label = page.querySelector('.board__label');
  const sizes = new Set();
  for (const el of page.querySelectorAll('*')) {
    if (label.contains(el)) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    sizes.add(getComputedStyle(el).fontSize);
  }
  const small = [...page.querySelectorAll('a, button')].filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width && (b.height < 44 || b.width < 24);
  }).map((el) => el.textContent.trim().slice(0, 20));
  return { sizes: [...sizes].sort((a, b) => parseFloat(b) - parseFloat(a)), scroll: document.documentElement.scrollWidth - window.innerWidth, small };
})()`;

const server = http.createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(readFileSync(join(DESIGN, path)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/mockups/12-brand-directions.html`;
const { page, errors, close } = await openBrowser();
const rows = [];
try {
  const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  for (const d of ['a', 'b', 'c']) {
    for (const theme of ['light', 'dark']) {
      for (const width of WIDTHS) {
        errors.length = 0;
        await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
        const loaded = page.once('Page.loadEventFired');
        await page.send('Page.navigate', { url: `${base}?d=${d}&theme=${theme}` });
        await loaded;
        await value('document.fonts.ready.then(() => true)');
        const full = await value('document.documentElement.scrollHeight');
        await page.send('Emulation.setDeviceMetricsOverride', { width, height: full, deviceScaleFactor: 1, mobile: width < 500 });
        const m = await value(MEASURE);
        const contrast = await value(CONTRAST);
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        const file = `12-brand-${d}-${theme}-${width}.png`;
        writeFileSync(join(DESIGN, 'mockups', file), Buffer.from(data, 'base64'));
        rows.push({ file, ...m, contrast, errors: [...errors] });
      }
    }
  }
} finally {
  close();
  server.close();
}
for (const r of rows) {
  console.log(`${r.file.padEnd(28)} contrast ${r.contrast.ratio}:1 (${r.contrast.element})  sizes ${r.sizes.length} [${r.sizes.join(' ')}]  h-scroll ${r.scroll}px  small targets ${r.small.length ? r.small.join(', ') : 0}  errors ${r.errors.length}`);
}
const bad = rows.filter((r) => r.contrast.ratio < 4.5 || r.scroll > 0 || r.sizes.length > 5 || r.small.length || r.errors.length);
console.log(`${rows.length} shots; ${bad.length} with problems`);
process.exit(bad.length ? 1 : 0);
