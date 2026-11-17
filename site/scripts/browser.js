// The silent headless browser shared by the screenshot scripts (screenshots.js for the site,
// popup-screenshots.js for the extension's popup), and what they measure in a page.
//
// Silent by design (the silent-test-harnesses rule): headless, --mute-audio, autoplay needs a user gesture,
// the pages have no media, and nothing clicks or types. A watchdog polls `pmset -g assertions` every 100 ms
// and kills the browser if any new audio assertion appears. The browser can resolve only 127.0.0.1, so it
// also proves the pages load nothing from elsewhere. Browser: CHROME_PATH, else Playwright's cached
// headless shell. No dependency beyond Node: the DevTools protocol is spoken over Node's WebSocket.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  const builds = existsSync(cache) ? readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort() : [];
  for (const build of builds.reverse()) {
    for (const sub of readdirSync(join(cache, build))) {
      const path = join(cache, build, sub, 'chrome-headless-shell');
      if (existsSync(path)) return path;
    }
  }
  throw new Error('No browser: set CHROME_PATH to a Chrome or chrome-headless-shell binary.');
}

export const audioAssertions = () => execFileSync('pmset', ['-g', 'assertions'], { encoding: 'utf8' })
  .split('\n').filter((line) => /audio/i.test(line)).map((line) => line.replace(/\d{2}:\d{2}:\d{2}/g, '').trim());

export function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    } else for (const fn of listeners.get(message.method) ?? []) fn(message.params);
  });
  const opened = new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  return {
    opened,
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        pending.set(++id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    on(method, fn) { listeners.set(method, [...(listeners.get(method) ?? []), fn]); },
    once(method, ms = 10000) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${method}`)), ms);
        this.on(method, (params) => { clearTimeout(timer); resolve(params); });
      });
    },
    close() { ws.close(); },
  };
}

// Runs in the page. Returns the lowest text contrast and where it is.
export const CONTRAST = `(() => {
  const parse = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null;
    const p = m[1].split(/[\\s,\\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const background = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a === 1) return c; } return null; };
  let low = { ratio: Infinity }, unparsed = 0, checked = 0;
  for (const el of document.body.querySelectorAll('*')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const box = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (!box.width || !box.height || cs.visibility === 'hidden') continue;
    const fg = parse(cs.color), bg = background(el);
    if (!fg || !bg) { unparsed++; continue; }
    const mix = (k) => fg[k] * fg.a + bg[k] * (1 - fg.a);
    const text = { r: mix('r'), g: mix('g'), b: mix('b') };
    const [a, b] = [lum(text), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05); checked++;
    if (ratio < low.ratio) low = { ratio: Math.round(ratio * 100) / 100, element: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''), color: cs.color, background: 'rgb(' + bg.r + ', ' + bg.g + ', ' + bg.b + ')' };
  }
  return { ...low, checked, unparsed };
})()`;

// Runs in a blank page: the share of pixels that differ by more than a small amount in any channel.
export const DIFF = `async (a, b) => {
  const load = (src) => new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = src; });
  const [x, y] = await Promise.all([load(a), load(b)]);
  if (x.width !== y.width || x.height !== y.height) return { sameSize: false, mockupSize: y.width + 'x' + y.height };
  const data = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
  const [p, q] = [data(x), data(y)];
  let differ = 0;
  for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 8 || Math.abs(p[i + 1] - q[i + 1]) > 8 || Math.abs(p[i + 2] - q[i + 2]) > 8) differ++;
  return { sameSize: true, differPercent: Math.round(differ / (p.length / 4) * 10000) / 100 };
}`;

export const WATCH =`document.addEventListener('securitypolicyviolation', (e) => { (window.__csp ||= []).push(e.violatedDirective + ' ' + e.blockedURI); });`;

// Starts the browser with the watchdog and returns { page, errors, close }. errors collects console
// errors, page errors and log errors; clear it between pages. close() always stops the browser.
// args: more flags, such as Chrome's fake microphone for practise mode (it plays nothing; --mute-audio stays).
export async function openBrowser({ args = [] } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'bluff-shots-'));
  const baseline = new Set(audioAssertions());
  const browser = spawn(chromePath(), [
    '--headless', '--mute-audio', '--autoplay-policy=document-user-activation-required',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--disable-extensions', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', ...args, 'about:blank',
  ], { stdio: 'ignore' });
  let stopped = false;
  const stop = () => { if (!stopped) { stopped = true; browser.kill('SIGKILL'); } };
  const watchdog = setInterval(() => {
    const fresh = audioAssertions().filter((line) => !baseline.has(line));
    if (fresh.length) { stop(); console.error(`STOP: new audio assertion, browser killed: ${fresh[0].slice(0, 160)}`); process.exit(2); }
  }, 100);
  const close = () => { clearInterval(watchdog); stop(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); };
  try {
    const portFile = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100));
    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = cdp(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await page.opened;
    const errors = [];
    page.on('Runtime.consoleAPICalled', ({ type, args }) => { if (type === 'error') errors.push(args.map((a) => a.value ?? a.description).join(' ')); });
    page.on('Runtime.exceptionThrown', ({ exceptionDetails }) => errors.push(exceptionDetails.exception?.description ?? exceptionDetails.text));
    page.on('Log.entryAdded', ({ entry }) => { if (entry.level === 'error') errors.push(`${entry.source}: ${entry.text}`); });
    for (const domain of ['Page', 'Runtime', 'Log']) await page.send(`${domain}.enable`);
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
    return { page, errors, close: () => { page.close(); close(); } };
  } catch (error) {
    close();
    throw error;
  }
}
