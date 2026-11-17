// Task P4-06: the site with the brand applied, in the silent harness. Every public page at 1440, 768 and 390 px
// wide (900 tall), light and dark, shot screen by screen with a real viewport (stretching it to the page's
// height would make the home page's 400vh demo enormous), into screenshots/brand-*.png (gitignored).
// Each page and size reports the measured checklist items: the lowest text contrast, horizontal scroll,
// controls under 44 px, CSP violations and console errors.
//
//   npm run build && node scripts/brand-site.js
//
// Silent (browser.js): headless, --mute-audio, the pmset watchdog. The pages have no media.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_DIR, startSite } from '../test/server.js';
import { CONTRAST, openBrowser } from './browser.js';

const PAGES = [['home', '/'], ['pricing', '/pricing'], ['install', '/install'], ['sign-up', '/sign-up'], ['log-in', '/log-in'], ['privacy', '/privacy'], ['terms', '/terms'], ['not-found', '/no-such-page']];
const OUT = join(SITE_DIR, 'screenshots');
// Horizontal scroll, the widest offenders, and links or buttons under 44 px tall (24 px wide), outside running text.
export const MEASURE = `(() => ({
  scroll: document.documentElement.scrollWidth - window.innerWidth,
  wide: [...document.querySelectorAll('body *')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
    .map((el) => el.tagName.toLowerCase() + '.' + String(el.className.baseVal ?? el.className).split(' ')[0]).slice(0, 4),
  small: [...document.querySelectorAll('a, button, summary')].filter((el) => {
    const b = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!b.width || s.visibility === 'hidden' || el.closest('.visually-hidden') || el.className === 'skip-link') return false;
    const inText = s.display === 'inline' && el.parentElement.closest('p, li, dd');
    return !inText && (b.height < 44 || b.width < 24);
  }).map((el) => el.textContent.trim().slice(0, 24)),
}))()`;

const site = await startSite();
const { page, errors, close } = await openBrowser();
const rows = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  mkdirSync(OUT, { recursive: true });
  const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const frame = () => value('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  for (const [name, path] of PAGES) {
    for (const theme of ['light', 'dark']) {
      for (const width of [1440, 768, 390]) {
        errors.length = 0;
        await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
        await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
        const loaded = page.once('Page.loadEventFired');
        await page.send('Page.navigate', { url: site.url + path });
        await loaded;
        await value('document.fonts.ready.then(() => true)');
        await wait(name === 'home' ? 8000 : 400); // home: the first quote has resolved, been marked and annotated
        const m = await value(MEASURE);
        const contrast = await value(CONTRAST);
        // Screen by screen; the home page by section, with the demo at its final step.
        const stops = name === 'home'
          ? await value(`[0, ...['#demo', '#try', '#types', '.layered-section', '.limits-section', '#price'].map((s) => {
              const el = document.querySelector(s); const top = el.getBoundingClientRect().top + scrollY;
              return s === '#demo' ? top + (el.offsetHeight - innerHeight) * 0.9 : top; })]`)
          : await value('Array.from({ length: Math.min(6, Math.ceil(document.documentElement.scrollHeight / innerHeight)) }, (_, i) => i * innerHeight)');
        for (const [i, y] of stops.entries()) {
          await value(`scrollTo(0, ${Math.round(y)})`);
          await frame();
          await wait(250);
          const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(join(OUT, `brand-${name}-${theme}-${width}-${i}.png`), Buffer.from(data, 'base64'));
        }
        const csp = (await value('window.__csp ?? []')) ?? [];
        // The not-found page's own 404 response is logged as a network error; that one is expected.
        const unexpected = errors.filter((e) => !(name === 'not-found' && /status of 404/.test(e)));
        rows.push({ page: `${name} ${theme} ${width}`, shots: stops.length, contrast, ...m, csp, errors: unexpected });
      }
    }
  }
} finally {
  close();
  await site.close();
}
let problems = 0;
for (const r of rows) {
  const bad = r.scroll > 0 || r.small.length || r.csp.length || r.errors.length || r.contrast.ratio < 4.5 || r.contrast.unparsed;
  if (bad) problems += 1;
  console.log([`${bad ? 'PROBLEM ' : ''}${r.page}`.padEnd(28), `contrast ${r.contrast.ratio}:1 (${r.contrast.element})`, `h-scroll ${r.scroll}px${r.scroll ? ` (${r.wide.join(', ')})` : ''}`,
    `small ${r.small.length ? r.small.join(' | ') : 0}`, `CSP ${r.csp.length}${r.csp.length ? `: ${r.csp[0]}` : ''}`, `errors ${r.errors.length}${r.errors.length ? `: ${r.errors[0].slice(0, 100)}` : ''}`, `${r.shots} shots`].join('  '));
}
console.log(`${rows.length} page sizes; ${problems} with problems`);
process.exit(problems ? 1 : 0);
