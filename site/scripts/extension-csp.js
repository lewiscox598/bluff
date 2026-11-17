// Loads the packed Web Store build into a real, silent browser and shows its CSP blocks every host but the
// API and the sign-in tenant (security item 6; task P3-12s gap G).
//
//   node scripts/extension-csp.js      (from site/; exit 1 if any check fails)
//
// The zip is built by proxy/package-extension.js and unpacked to a temporary folder, so what is loaded is
// exactly what would be uploaded. From one of its pages (options.html, which starts nothing), fetch and
// WebSocket are tried to an unlisted host, the local API and the two listed hosts:
// - an unlisted one must raise a connect-src violation;
// - a listed one must not (it then fails only because the browser can resolve no name but 127.0.0.1, so
//   nothing leaves this Mac).
// eval must be refused too (no 'unsafe-eval').
//
// Silent, by the silent-test-harnesses rule: headless, --mute-audio, autoplay needs a user gesture, no
// media anywhere, nothing clicked. The pmset watchdog from browser.js polls every 100 ms and kills the
// browser at any new audio assertion. Browser: CHROME_FOR_TESTING_PATH, else Playwright's cached Chrome for
// Testing (the headless shell cannot load extensions).
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildZip } from '../../proxy/package-extension.js';
import { audioAssertions, cdp } from './browser.js';

const EXTENSION_ID = 'ijmnaofgeenpabmhgglmpcibjnepacgf'; // fixed by the manifest's key
const LISTED = ['wss://bluff-api-3e5ed6.azurewebsites.net/', 'https://bluffauth.ciamlogin.com/'];
const UNLISTED = ['https://example.com/', 'wss://evil.example/', 'http://127.0.0.1:8787/', 'ws://127.0.0.1:8787/'];

function chromeForTesting() {
  if (process.env.CHROME_FOR_TESTING_PATH) return process.env.CHROME_FOR_TESTING_PATH;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  for (const build of (existsSync(cache) ? readdirSync(cache) : []).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()) {
    const path = join(cache, build, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
    if (existsSync(path)) return path;
  }
  throw new Error('No Chrome for Testing: set CHROME_FOR_TESTING_PATH.');
}

// Runs in the extension page. Each attempt waits for either a CSP violation or the request's own failure.
const PROBE = `(async (listed, unlisted) => {
  const violations = [];
  document.addEventListener('securitypolicyviolation', (e) => violations.push({ directive: e.effectiveDirective, uri: e.blockedURI }));
  const settle = () => new Promise((r) => setTimeout(r, 400));
  const attempt = async (url) => {
    if (url.startsWith('ws')) { try { const ws = new WebSocket(url); ws.onerror = () => {}; } catch (e) { violations.push({ directive: 'thrown', uri: url, name: e.name }); } }
    else { await fetch(url).catch(() => {}); }
    await settle();
  };
  for (const url of [...listed, ...unlisted]) await attempt(url);
  let evalRefused = false;
  try { eval('1'); } catch { evalRefused = true; }
  return JSON.stringify({ violations, evalRefused, csp: document.querySelector('meta[http-equiv]')?.content ?? null });
})(${JSON.stringify(LISTED)}, ${JSON.stringify(UNLISTED)})`;

const work = mkdtempSync(join(tmpdir(), 'bluff-csp-'));
const zip = join(work, 'bluff.zip');
const unpacked = join(work, 'extension');
buildZip(zip);
execFileSync('unzip', ['-q', zip, '-d', unpacked]);

const before = new Set(audioAssertions());
const browser = spawn(chromeForTesting(), [
  '--headless=new', '--mute-audio', '--autoplay-policy=document-user-activation-required',
  '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--disable-features=DisableLoadExtensionCommandLineSwitch', `--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`,
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', `--user-data-dir=${join(work, 'profile')}`, '--remote-debugging-port=0', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let stopped = false;
const stop = () => { if (!stopped) { stopped = true; browser.kill('SIGKILL'); } };
const watchdog = setInterval(() => {
  const fresh = audioAssertions().filter((a) => !before.has(a));
  if (fresh.length) { stop(); console.error(`STOP: new audio assertion, browser killed: ${fresh[0].slice(0, 160)}`); process.exit(2); }
}, 100);
const finish = (code) => { clearInterval(watchdog); stop(); rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); process.exit(code); };
setTimeout(() => { console.error('STOP: timed out'); finish(1); }, 60_000).unref();

try {
  const wsUrl = await new Promise((resolve, reject) => {
    let text = '';
    browser.stderr.on('data', (d) => { text += d; const m = text.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
    browser.on('exit', () => reject(new Error('the browser exited before DevTools was ready')));
  });
  const root = cdp(wsUrl);
  await root.opened;
  const { targetId } = await root.send('Target.createTarget', { url: `chrome-extension://${EXTENSION_ID}/options.html` });
  const { targetInfos } = await root.send('Target.getTargets');
  const info = targetInfos.find((t) => t.targetId === targetId);
  if (!info || !info.url.startsWith(`chrome-extension://${EXTENSION_ID}/`)) throw new Error(`the extension did not load (target: ${info?.url ?? 'none'})`);
  // A page-level DevTools connection for that target.
  const page = cdp(wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`));
  await page.opened;
  await page.send('Runtime.enable');
  await new Promise((r) => setTimeout(r, 500));
  const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression: PROBE, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? 'the probe failed');
  const { violations, evalRefused } = JSON.parse(result.value);
  const blocked = (url) => violations.some((v) => v.uri && url.startsWith(v.uri.replace(/\/$/, '')) || v.uri === url);
  const checks = [
    ...UNLISTED.map((url) => [`${url} is blocked by the CSP`, blocked(url)]),
    ...LISTED.map((url) => [`${url} is allowed by the CSP`, !blocked(url)]),
    ['eval is refused', evalRefused],
    ['every violation is connect-src (or the WebSocket constructor refusing)', violations.every((v) => ['connect-src', 'thrown'].includes(v.directive))],
  ];
  for (const [name, ok] of checks) console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}`);
  console.log(`Loaded ${unpacked.replace(work, '<temp>')} as ${EXTENSION_ID}; ${violations.length} violation(s); no audio assertion appeared.`);
  page.close();
  root.close();
  finish(checks.every(([, ok]) => ok) ? 0 : 1);
} catch (error) {
  console.error(`STOP: ${error.message}`);
  finish(1);
}
