// The P4-03 prototype (design/prototype/), in the silent harness:
// 1. A frame sequence of the scroll-driven demo at 1440 x 900, light, written to design/prototype/frames/.
// 2. Each section at 1440, 768 and 390 px wide (900 tall) in light and dark, and the demo still with reduced
//    motion, written to site/screenshots/prototype-*.png (gitignored).
// Each shot reports the measured checklist items:
// - the lowest text contrast;
// - horizontal scroll;
// - controls under 44 px;
// - console errors.
//
//   node scripts/prototype-frames.js      (from site/; serves design/ on 127.0.0.1 only)
//
// Silent (browser.js): headless, --mute-audio, the pmset watchdog. The page has no media. Nothing is clicked.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { CONTRAST, openBrowser } from './browser.js';

const DESIGN = join(SITE_DIR, '../design');
const FRAMES = join(DESIGN, 'prototype/frames');
const SHOTS = join(SITE_DIR, 'screenshots');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const MEASURE = `(() => ({
  scroll: document.documentElement.scrollWidth - window.innerWidth,
  wide: [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
    .map((el) => el.tagName.toLowerCase() + '.' + String(el.className.baseVal ?? el.className).split(' ')[0] + ' ' + Math.round(el.getBoundingClientRect().right)).slice(0, 6),
  small: [...document.querySelectorAll('a, button')].filter((el) => {
    const b = el.getBoundingClientRect(), s = getComputedStyle(el);
    return b.width && s.visibility !== 'hidden' && !el.closest('.visually-hidden') && el.className !== 'skip' && (b.height < 44 || b.width < 24);
  }).map((el) => el.textContent.trim().slice(0, 24)),
}))()`;

const server = http.createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = path.endsWith('/') ? `${path}index.html` : path;
  try {
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(join(DESIGN, file)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/prototype/`;
mkdirSync(FRAMES, { recursive: true });
mkdirSync(SHOTS, { recursive: true });
const { page, errors, close } = await openBrowser();
const rows = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const load = async (width, height, theme, reduced = false) => {
    errors.length = 0;
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
    const loaded = page.once('Page.loadEventFired');
    await page.send('Page.navigate', { url });
    await loaded;
    await value('document.fonts.ready.then(() => true)');
    await wait(2600); // the opening's mark, leader and note finish drawing
  };
  const shot = async (file) => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(data, 'base64'));
  };

  // 1. The scroll demo, frame by frame.
  await load(1440, 900, 'light');
  const supported = await value("CSS.supports('animation-timeline: view()')");
  const demo = await value(`(() => { const d = document.getElementById('demo'); return { top: d.getBoundingClientRect().top + scrollY, span: d.offsetHeight - innerHeight }; })()`);
  const points = [['00-opening', null], ['01-listen', 0.12], ['02-flag', 0.3], ['03-flag-note', 0.44], ['04-jump', 0.6], ['05-explain', 0.88], ['06-explain-end', 0.98]];
  for (const [name, p] of points) {
    await value(`scrollTo(0, ${p === null ? 0 : Math.round(demo.top + demo.span * p)})`);
    await value('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    await wait(150);
    await shot(join(FRAMES, `demo-${name}.png`));
    const current = await value("document.querySelector('.chapters a[aria-current]')?.textContent ?? 'none'");
    rows.push({ file: `frames/demo-${name}.png`, note: `chapter ${current}`, errors: [...errors] });
  }

  // 1b. The interactions, shown working: hold the note, choose a phrase, flick the deck, focus a passage and a hotspot.
  const at = async (expression) => { await value(expression); await value('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))'); await wait(450); };
  await at("scrollTo(0, 0); document.getElementById('hold').dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true }))");
  await shot(join(FRAMES, 'try-1-hold-less-sure.png'));
  await at("document.getElementById('hold').dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }))");
  await at("document.querySelector('[data-pick=b]').click(); scrollTo(0, document.getElementById('try').getBoundingClientRect().top + scrollY)");
  await wait(700);
  await shot(join(FRAMES, 'try-2-marked-and-inked.png'));
  await at("document.getElementById('deck-next').click(); document.getElementById('deck-next').click(); scrollTo(0, document.getElementById('types').getBoundingClientRect().top + scrollY)");
  await shot(join(FRAMES, 'try-3-deck-third-card.png'));
  await at("const l = document.querySelector('.layer'); l.focus({ preventScroll: true }); scrollTo(0, document.querySelector('.layered-section').getBoundingClientRect().top + scrollY)");
  await shot(join(FRAMES, 'try-4-hidden-layer-lifted.png'));
  await at(`scrollTo(0, ${Math.round(demo.top + demo.span * 0.95)}); document.querySelector('.hotspot').focus({ preventScroll: true })`);
  await shot(join(FRAMES, 'try-5-hotspot-on-the-b.png'));
  rows.push({ file: 'frames/try-*.png', note: `hold shows: ${await value("document.getElementById('hero-note').dataset.sure")} after release; deck at ${await value("document.getElementById('deck-count').textContent")}`, errors: [...errors] });

  // 2. Full pages, both themes, three widths; then the demo still with reduced motion.
  for (const theme of ['light', 'dark']) {
    for (const width of [1440, 768, 390]) {
      // A real viewport, scrolled to each section in turn: stretching the viewport to the page's height would make
      // the demo's 400vh enormous and push everything after it out of the shot.
      await load(width, 900, theme);
      const m = await value(MEASURE);
      const contrast = await value(CONTRAST);
      await shot(join(SHOTS, `prototype-${theme}-${width}-0-opening.png`));
      await value(`(() => { const d = document.getElementById('demo'); scrollTo(0, d.getBoundingClientRect().top + scrollY + (d.offsetHeight - innerHeight) * 0.9); })()`);
      await value('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
      await wait(200);
      await shot(join(SHOTS, `prototype-${theme}-${width}-0b-demo-explain.png`));
      for (const [i, sel] of [[1, '#try'], [2, '#types'], [3, '.layered-section'], [4, '#price']]) {
        await value(`scrollTo(0, document.querySelector('${sel}').getBoundingClientRect().top + scrollY)`);
        await value('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
        await wait(200);
        await shot(join(SHOTS, `prototype-${theme}-${width}-${i}-${sel.replace(/[#.]/g, '')}.png`));
      }
      rows.push({ file: `prototype-${theme}-${width}-*.png`, contrast, ...m, errors: [...errors] });
    }
  }
  await load(1440, 900, 'light', true);
  const demoTop = await value("document.getElementById('demo').getBoundingClientRect().top + scrollY");
  await value(`scrollTo(0, ${Math.round(demoTop)})`);
  await wait(200);
  await shot(join(FRAMES, 'demo-still-reduced-motion.png'));
  rows.push({ file: 'frames/demo-still-reduced-motion.png', note: `demo height ${await value("document.getElementById('demo').offsetHeight")} px (still)`, errors: [...errors] });
  console.log(`scroll-driven animations supported in the harness browser: ${supported}`);
} finally {
  close();
  server.close();
}
for (const r of rows) {
  const parts = [r.file.padEnd(40)];
  if (r.contrast) parts.push(`contrast ${r.contrast.ratio}:1 (${r.contrast.element})`, `h-scroll ${r.scroll}px`, `small targets ${r.small.length ? r.small.join(' | ') : 0}`, r.scroll ? `wide: ${r.wide.join(', ')}` : '');
  if (r.note) parts.push(r.note);
  parts.push(`errors ${r.errors.length}${r.errors.length ? `: ${r.errors[0].slice(0, 120)}` : ''}`);
  console.log(parts.join('  '));
}
