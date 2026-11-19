// The extension's icons and the Chrome Web Store graphics in the approved brand (task P4-03, direction A:
// the sans B with its short ochre rule, as on the on-page B). Drawn with HTML and CSS from tokens.css and
// captured in the silent harness (browser.js: headless, --mute-audio, the pmset watchdog). No new
// dependency. The screenshots use the demo's page (demo-video.js): the real built panel and B, invented
// flags, and a placeholder video labelled as one.
//
//   node scripts/brand-assets.js      (from site/)
//   -> extension/icons/icon-<16|32|48|128>.png   (the manifest's icons and the toolbar's default_icon)
//   -> design/store/*.png                          (the Web Store icon, the small promo tile, screenshots)
//   -> infra/branding/*.png                        (the tenant sign-in page's banner and square logos, which
//                                                   infra/signin-branding.sh uploads through Graph)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { openBrowser } from './browser.js';
import { serve as serveDemo } from './demo-video.js';
import { EXTENSION, FLAGS } from './panel-screenshots.js';

export const ICONS_DIR = join(EXTENSION, 'icons');
export const STORE_DIR = join(SITE_DIR, '../design/store');
export const ICON_SIZES = [16, 32, 48, 128];
export const BRANDING_DIR = join(SITE_DIR, '../infra/branding');

// The mark: an ink disc, the B in the sans on it, and a short ochre rule under the B. The ink and paper are
// the light theme's --foreground and --card; on ink the rule uses the dark theme's --annotation, which keeps
// its contrast. `art` is the disc's size inside the square: Chrome's 128 px icon wants 96 px of artwork with
// 16 px clear around it; the small sizes use the whole square so the letter stays legible.
const INK = '#1f1c17';
const PAPER = '#fffdf9';
const OCHRE_ON_INK = '#e8a93c';
const art = (size) => (size === 128 ? 96 : size);
function mark(size) {
  const a = art(size);
  const font = Math.round(a * 0.62);
  const rule = Math.max(1, Math.round(a / 24));
  return `<div class="mark" style="--a:${a}px;--font:${font}px;--rule:${rule}px;--rule-w:${Math.round(a * 0.36)}px;--rule-b:${Math.round(a * 0.2)}px"><span>B</span></div>`;
}

const MARK_CSS = `
  .mark { position: relative; width: var(--a); height: var(--a); border-radius: 50%; background: ${INK}; color: ${PAPER};
    display: grid; place-items: center; font-family: var(--font-sans); font-size: var(--font); font-weight: var(--weight-semibold); line-height: 1; }
  .mark span { transform: translateY(-4%); }
  .mark::after { content: ''; position: absolute; left: calc(50% - var(--rule-w) / 2); width: var(--rule-w); bottom: var(--rule-b); height: var(--rule); background: ${OCHRE_ON_INK}; }`;

const page = (body, css) => `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Bluff graphic</title>
<link rel="stylesheet" href="tokens.css"><style>html, body { margin: 0; } ${MARK_CSS} ${css}</style></head><body>${body}</body></html>`;

const ICON_PAGE = (size) => page(`<div class="square">${mark(size)}</div>`,
  `html, body { background: transparent; } .square { width: ${size}px; height: ${size}px; display: grid; place-items: center; }`);

// The small promo tile: the mark, the wordmark with its ochre rule (as on the site), and the site's own line.
const PROMO_PAGE = page(`<div class="tile">${mark(112)}<div><p class="wordmark">Bluff</p><p class="line">Possible, never a verdict.</p></div></div>`, `
  body { color-scheme: light; background: var(--background); color: var(--foreground); font-family: var(--font-sans); }
  .tile { width: 440px; height: 280px; box-sizing: border-box; display: flex; align-items: center; gap: 28px; padding: 0 44px; }
  .wordmark { position: relative; display: inline-block; margin: 0; font-size: 56px; font-weight: var(--weight-semibold); line-height: 1.1; }
  .wordmark::after { content: ''; position: absolute; left: 1.1em; right: 0; bottom: -4px; height: 4px; background: var(--annotation); }
  .line { margin: 14px 0 0; color: var(--muted-foreground); font-size: 18px; }`);

// The sign-in page's banner logo (Graph: at most 245 by 36) is the wordmark with its ochre rule, on clear
// ground; its square logo (at most 240 by 240 and 10 KB) is the mark.
const BANNER_PAGE = page(`<p class="wordmark">Bluff</p>`, `
  html, body { background: transparent; } body { color-scheme: light; color: var(--foreground); font-family: var(--font-sans); }
  .wordmark { position: relative; display: inline-block; margin: 2px 0 0 2px; font-size: 26px; font-weight: var(--weight-semibold); line-height: 1.1; }
  .wordmark::after { content: ''; position: absolute; left: 1.1em; right: 0; bottom: -2px; height: 2px; background: var(--annotation); }`);
const SQUARE_PAGE = page(`<div class="square">${mark(240)}</div>`, `html, body { background: transparent; } .square { width: 240px; height: 240px; }`);

async function serveGraphics() {
  const server = http.createServer((request, response) => {
    const path = new URL(request.url, 'http://x').pathname;
    const send = (type, body) => response.writeHead(200, { 'Content-Type': type }).end(body);
    if (path === '/tokens.css') return send('text/css', readFileSync(join(EXTENSION, 'tokens.css')));
    if (path === '/promo.html') return send('text/html', PROMO_PAGE);
    if (path === '/banner.html') return send('text/html', BANNER_PAGE);
    if (path === '/square.html') return send('text/html', SQUARE_PAGE);
    const icon = /^\/icon-(\d+)\.html$/.exec(path);
    if (icon && ICON_SIZES.includes(Number(icon[1]))) return send('text/html', ICON_PAGE(Number(icon[1])));
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const graphics = await serveGraphics();
  const demo = await serveDemo();
  const { page: tab, errors, close } = await openBrowser();
  const value = async (expression) => {
    const { result, exceptionDetails } = await tab.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const go = async (url) => { const loaded = tab.once('Page.loadEventFired'); await tab.send('Page.navigate', { url }); await loaded; await sleep(300); };
  const shot = async (file, width, height, transparent = false) => {
    await tab.send('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
    const { data } = await tab.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`${file.replace(`${SITE_DIR}/../`, '')}  ${width}x${height}`);
  };
  try {
    mkdirSync(ICONS_DIR, { recursive: true });
    mkdirSync(STORE_DIR, { recursive: true });
    mkdirSync(BRANDING_DIR, { recursive: true });
    await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

    for (const size of ICON_SIZES) {
      await tab.send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
      await go(`${graphics.base}/icon-${size}.html`);
      await shot(join(ICONS_DIR, `icon-${size}.png`), size, size, true);
    }
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 128, height: 128, deviceScaleFactor: 1, mobile: false });
    await go(`${graphics.base}/icon-128.html`);
    await shot(join(STORE_DIR, 'store-icon-128.png'), 128, 128, true);

    await tab.send('Emulation.setDeviceMetricsOverride', { width: 440, height: 280, deviceScaleFactor: 1, mobile: false });
    await go(`${graphics.base}/promo.html`);
    await shot(join(STORE_DIR, 'promo-small-440x280.png'), 440, 280);

    for (const [name, width, height] of [['banner', 245, 36], ['square', 240, 240]]) {
      await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await go(`${graphics.base}/${name}.html`);
      await shot(join(BRANDING_DIR, `${name}-logo.png`), width, height, true);
    }

    // The screenshots: the demo's frame at 1280 by 800, two invented flags in the panel and on the B.
    const inPage = (js) => value(`document.getElementById('page').contentWindow.eval(${JSON.stringify(js)})`);
    const inPanel = (js) => value(`document.getElementById('panel').contentWindow.eval(${JSON.stringify(js)})`);
    const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
    for (const theme of ['light', 'dark']) {
      await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
      await tab.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await go(`${demo.base}/demo.html`);
      await value(`(() => { const s = document.createElement('style'); s.textContent = 'iframe { height: 800px; } #page { width: 919px; }'; document.head.append(s); })()`);
      await sleep(300);
      await inPage(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
      await inPage(`Object.assign(__bluffClock, { base: ${FLAGS[2].sinceStart + 2}, at: Date.now(), paused: true })`);
      await inPage(`document.getElementById('caption').textContent = ${JSON.stringify('“So they want every car off the road by next summer.”')}`);
      const shown = [FLAGS[1], FLAGS[2]].map(({ video, ...flag }) => flag);
      const now = await inPage('Date.now()');
      await inPage(`__bluffSend({ type: 'flags', flags: ${JSON.stringify(shown.map((f) => ({ ...f, startWall: now - 2600, endWall: now - 200 })))} })`);
      await inPanel(`__bluffEnd({ ...__bluffStates.listening, flags: ${JSON.stringify(shown)}, elapsed: ${FLAGS[2].sinceStart + 4} })`);
      await sleep(1500); // past the B's one pulse
      await shot(join(STORE_DIR, `screenshot-1280x800-${theme}.png`), 1280, 800);
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ').slice(0, 400)}`);
  } finally {
    close();
    graphics.server.close();
    demo.server.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error); process.exit(1); });
