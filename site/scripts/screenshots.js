// Full-page screenshots of the site, light and dark, desktop (1440 px) and phone (390 px), named like the
// mockups so they can be compared side by side: screenshots/04-landing-dark-phone.png and so on. It also
// reports, per shot, any CSP violation, console error or page error, and the lowest text contrast ratio
// (WCAG formula, text colour against the nearest opaque background).
//
//   npm run screenshots      builds, then writes site/screenshots/ (gitignored) and screenshots/report.json
//
// The browser and its silence safeguards are in browser.js.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_DIR, startSite } from '../test/server.js';
import { CONTRAST, DIFF, openBrowser } from './browser.js';

const PAGES = [['04-landing', '/'], ['05-pricing', '/pricing'], ['08-install', '/install'], ['06-sign-up', '/sign-up'], ['06-log-in', '/log-in'], ['privacy', '/privacy'], ['terms', '/terms']];
const THEMES = ['light', 'dark'];
const DEVICES = [['desktop', 1440, 900, false], ['phone', 390, 844, true]];
const OUT = join(SITE_DIR, 'screenshots');
const MOCKUPS = join(SITE_DIR, '../design/mockups');

async function main() {
  const site = await startSite();
  const { page, errors, close } = await openBrowser();
  const results = [];
  try {
    mkdirSync(OUT, { recursive: true });

    for (const [name, path] of PAGES) {
      for (const theme of THEMES) {
        for (const [device, width, height, mobile] of DEVICES) {
          errors.length = 0;
          await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
          await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
          const loaded = page.once('Page.loadEventFired');
          await page.send('Page.navigate', { url: site.url + path });
          await loaded;
          const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
          await value('document.fonts.ready.then(() => true)');
          const full = await value('document.documentElement.scrollHeight');
          await page.send('Emulation.setDeviceMetricsOverride', { width, height: full, deviceScaleFactor: 1, mobile });
          const contrast = await value(CONTRAST);
          const csp = (await value('window.__csp ?? []')) ?? [];
          // Every data-draft="legal" element must actually be shown: a box on the page, visible, not transparent.
          const drafts = await value(`(() => { const all = [...document.querySelectorAll('[data-draft="legal"]')];
            const hidden = all.filter((el) => { const b = el.getBoundingClientRect(), s = getComputedStyle(el);
              return !b.width || !b.height || s.visibility !== 'visible' || Number(s.opacity) === 0; });
            return { count: all.length, hidden: hidden.length }; })()`);
          const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
          const file = `${name}-${theme}-${device}.png`;
          writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
          results.push({ file, size: `${width}x${full}`, contrast, csp, errors: [...errors], drafts });
        }
      }
    }
    // Pixel comparison with the mockup PNG of the same name, where there is one, on a blank page.
    await page.send('Page.navigate', { url: 'about:blank' });
    for (const r of results) {
      const mockup = join(MOCKUPS, r.file);
      if (!existsSync(mockup)) continue;
      const png = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;
      r.mockup = (await page.send('Runtime.evaluate', { returnByValue: true, awaitPromise: true, expression: `(${DIFF})(${JSON.stringify(png(join(OUT, r.file)))}, ${JSON.stringify(png(mockup))})` })).result.value;
    }
  } finally {
    close();
    await site.close();
  }
  writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2) + '\n');
  for (const r of results) {
    console.log(`${r.file.padEnd(30)} ${r.size.padEnd(10)} lowest text ${r.contrast.ratio}:1 (${r.contrast.element}, ${r.contrast.checked} checked, ${r.contrast.unparsed} unparsed)  CSP ${r.csp.length}  errors ${r.errors.length}  legal drafts ${r.drafts.count - r.drafts.hidden}/${r.drafts.count} shown  ${!r.mockup ? 'no mockup' : r.mockup.sameSize ? `mockup: ${r.mockup.differPercent}% of pixels differ` : `mockup is ${r.mockup.mockupSize}`}`);
  }
  const bad = results.filter((r) => r.csp.length || r.errors.length || r.drafts.hidden || r.contrast.unparsed || r.contrast.ratio < 4.5);
  for (const r of bad) console.log(`PROBLEM ${r.file}: ${JSON.stringify({ csp: r.csp, errors: r.errors, drafts: r.drafts, contrast: r.contrast }).slice(0, 400)}`);
  console.log(`${results.length} screenshots in ${OUT}; ${bad.length} with problems`);
  process.exit(bad.length ? 1 : 0);
}

main().catch((error) => { console.error(error); process.exit(1); });
