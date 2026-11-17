// Screenshots of the built side panel and on-page B (task P3-12a), light and dark, to compare with
// design/mockups/09-side-panel.html and 11-page-b.html. Written to site/screenshots/ as
// panel-<state>-<theme>.png (360 px wide, the panel's width) and page-b-<state>-<theme>.png (1440 x 914).
// It reports, like screenshots.js, console errors, the lowest text contrast and the legal draft blocks shown.
//
//   node scripts/panel-screenshots.js      (from site/)
//
// The real extension is not loaded: extension/ is served on 127.0.0.1 with a stand-in `chrome` object that
// answers as the service worker would for each state. The B runs on a placeholder page whose <video> has no
// source and a stand-in clock, so nothing can play a sound; the browser and its silence safeguards are in
// browser.js. Nothing outside the pages is clicked.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join, normalize } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { CONTRAST, openBrowser } from './browser.js';

export const EXTENSION = join(SITE_DIR, '../extension');
const OUT = join(SITE_DIR, 'screenshots');
export const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };

export const FLAGS = [
  { id: 3, quote: 'A famous chef told me the bypass is a bad idea, so that settles it.', fallacy: 'appeal to authority', explanation: 'Fame in cooking may not be good evidence about road planning.', confidence: 0.74, sinceStart: 372, video: { replayable: true, start: 372, end: 376 } },
  { id: 5, quote: 'Either we build the new bridge or this town has no future.', fallacy: 'false dilemma', explanation: 'It offers only two options when others may exist.', confidence: 0.91, sinceStart: 587, video: { replayable: true, start: 587, end: 591 } },
  { id: 8, quote: 'So they want every car off the road by next summer.', fallacy: 'straw man', explanation: 'This seems to answer a stronger position than the one under discussion.', confidence: 0.86, sinceStart: 724, video: { replayable: true, start: 724, end: 728.4 } },
];
// The plain explanations from design P3-D2, as the stand-in API gives them.
export const EXPLAIN = {
  8: 'The speaker said the other side wants every car off the road by next summer. That may be a bigger claim than the other side really made, and a bigger claim is easier to knock down. Listen for what the other side actually said, and whether the speaker answers that.',
  5: 'The speaker said there are only two choices: build the new bridge, or the town has no future. There may be other choices, such as mending the old bridge or running more buses. Listen for whether other choices are talked about or left out.',
  3: 'The speaker said a famous chef thinks the bypass is a bad idea, and that this settles it. Being good at cooking does not make someone an expert on roads. Listen for real reasons about the roads, not just a famous name.',
};
// Task P4-18: the point at its strongest and a question to ask, as the stand-in API gives them.
export const FAIR = {
  8: ['The strongest version of this point would be that the other side’s plans, followed through, would mean far fewer cars on the road.', 'Which of the other side’s plans would change how many cars are on the road, and by when?'],
  5: ['The strongest version of this point would be that the town’s future depends heavily on a reliable crossing, and the new bridge is the option the speaker has weighed.', 'What other ways of keeping the town connected have been looked at, and what would they cost?'],
  3: ['The strongest version of this point would be that a respected public figure has raised a concern about the bypass that is worth looking into.', 'What reasons about the roads themselves were given for or against the bypass?'],
};
const OVERALL = 'Bluff noticed three possible fallacies, each of a different type. All three came between 6 and 13 minutes in, while the bypass was being argued about. They are worth a second listen, but they do not show who is right about the bypass.';
const ANSWER = 'A strong opinion on its own is fine. It may be a false dilemma because the speaker gave only two choices, when there could be more, like mending the old bridge. If the speaker had explained why the other choices would not work, it would be less likely to be one.';
const TAB = { title: 'Harbour Street bypass: public meeting', url: 'https://stream.example/meeting' };

// The stand-in for the panel: the scenario comes from the page address.
export const PANEL_STUB = `(() => {
  const scenario = new URLSearchParams(location.search).get('scenario');
  const flags = ${JSON.stringify(FLAGS)};
  const listeners = [];
  const states = {
    consent: { capturedTabId: null, granted: true, problem: null, flags: null },
    ready: { capturedTabId: null, granted: true, problem: null, flags: null },
    listening: { capturedTabId: 1, granted: true, problem: null, flags: [], elapsed: 42 },
    flags: { capturedTabId: 1, granted: true, problem: null, flags, elapsed: 730 },
    stopped: { capturedTabId: 1, granted: true, problem: null, flags, elapsed: 1120 },
    refusal: { capturedTabId: 1, granted: true, problem: null, flags: flags.slice(1), elapsed: 900 },
    'needs-click': { capturedTabId: null, granted: false, problem: null, flags: null },
  };
  let state = states[scenario] ?? (scenario === 'explain' ? states.flags : ['signed-out', 'ready-no-email'].includes(scenario) ? states.ready : states.stopped);
  window.__bluffEnd = (next) => { state = next; listeners.forEach((l) => l({ target: 'panel', type: 'changed', tabId: 1 })); };
  window.__bluffStates = states;
  // A message from the service worker to this tab's panel (for example spot it first's shortcut).
  window.__bluffMessage = (message) => listeners.forEach((l) => l({ target: 'panel', tabId: 1, ...message }, {}, () => {}));
  Object.defineProperty(window, 'chrome', { value: {
    runtime: {
      sendMessage: async (m) => (m.type === 'state' ? { ...state, tab: state.tab ?? ${JSON.stringify(TAB)} } : m.type === 'explain' ? { text: explain[m.id], fair: fair[m.id][0], question: fair[m.id][1] } : {}),
      onMessage: { addListener: (l) => listeners.push(l) },
      connect: () => ({ onDisconnect: { addListener() {} } }),
    },
    storage: {
      // Signed in with a token (not a test pass), so the account line shows (task P3-16).
      local: { get: async () => (scenario === 'consent' ? {} : { acceptedConsentVersion: 'draft-2026-11-16' }) },
      // Signed in (a stand-in token that is not a real one) for every state but signed-out (task P3-09b).
      session: { get: async () => (scenario === 'signed-out' ? {} : { accessToken: 'stand-in', expiresAt: Date.now() + 3600000, account: scenario === 'ready-no-email' ? null : 'you@example.com' }) },
      onChanged: { addListener() {} },
    },
  } });
  // A stand-in for the API's review connection (task P3-12b): nothing leaves the page.
  const explain = ${JSON.stringify(EXPLAIN)};
  const fair = ${JSON.stringify(FAIR)};
  let left = scenario === 'chat-none-left' ? 1 : 20;
  window.WebSocket = class {
    constructor() { this.listeners = {}; setTimeout(() => this.emit('open', {}), 10); }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    emit(type, event) { (this.listeners[type] ?? []).forEach((fn) => fn(event)); }
    reply(message) { setTimeout(() => this.emit('message', { data: JSON.stringify(message) }), 50); }
    send(text) {
      const m = JSON.parse(text);
      if (m.type === 'auth') this.reply({ type: 'ready', mode: 'review', questionsLeft: left });
      if (m.type === 'explain') this.reply({ type: 'explanations', requestId: m.requestId, items: m.flags.map((f) => ({ id: f.id, text: explain[f.id], fair: fair[f.id][0], question: fair[f.id][1] })), overall: m.overall ? ${JSON.stringify(OVERALL)} : null });
      // The argument map (task P4-22d): the outline's claims, merged as they are.
      if (m.type === 'map') this.reply({ type: 'map', requestId: m.requestId, claims: m.outline });
      if (m.type === 'ask') { left -= 1; this.reply({ type: 'answer', requestId: m.requestId, text: ${JSON.stringify(ANSWER)}, questionsLeft: left }); }
    }
    close() {}
  };
})();`;

// The placeholder page for the B, in the mockups' layout, with a stand-in video clock: the <video> has no
// source, and currentTime, paused and play() are replaced on the element, so nothing is ever decoded.
export const B_PAGE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Placeholder page</title>
<link rel="stylesheet" href="tokens.css">
<style>
  body { margin: 0; padding: 24px 32px; background: var(--background); color: var(--foreground); font-family: var(--font-sans); }
  .site { display: flex; gap: 16px; align-items: center; height: 32px; margin-bottom: 16px; }
  .site span { height: 10px; width: 64px; border-radius: 6px; background: var(--border); }
  .site span:first-child { width: 96px; height: 16px; }
  video { display: block; width: 1016px; aspect-ratio: 16 / 9; background: linear-gradient(to bottom right, var(--mock-video-from), var(--mock-video-to)); }
  h1 { margin: 12px 0 0; font-size: 18px; } p { margin: 4px 0 0; color: var(--muted-foreground); }
</style></head><body>
<div class="site"><span></span><span></span><span></span></div>
<video id="v" preload="none"></video>
<h1>Harbour Street bypass: public meeting</h1><p>Placeholder page, recorded meeting</p>
<script src="b-stub.js"></script>
<script src="labels.js"></script><script src="replay.js"></script><script src="page-b.js"></script>
</body></html>`;

export const B_STUB = `(() => {
  const listeners = [];
  Object.defineProperty(window, 'chrome', { value: { runtime: {
    // Explanations for the B (task P4-18), as the service worker relays them.
    sendMessage: async (m) => (m?.type === 'explain' ? { text: ${JSON.stringify(EXPLAIN)}[m.id], fair: ${JSON.stringify(FAIR)}[m.id][0], question: ${JSON.stringify(FAIR)}[m.id][1] } : {}), onMessage: { addListener: (l) => listeners.push(l) },
  } } });
  window.__bluffSend = (message) => listeners.forEach((l) => l({ target: 'content', ...message }, {}, () => {}));
  const v = document.getElementById('v');
  const clock = { base: 724, at: Date.now(), paused: false };
  window.__bluffClock = clock;
  const now = () => (clock.paused ? clock.base : clock.base + (Date.now() - clock.at) / 1000);
  Object.defineProperties(v, {
    currentTime: { get: now, set: (t) => { clock.base = t; clock.at = Date.now(); } },
    paused: { get: () => clock.paused },
    duration: { get: () => 1900 },
    currentSrc: { get: () => 'placeholder' },
    playbackRate: { get: () => 1 },
    play: { value: () => { clock.base = now(); clock.at = Date.now(); clock.paused = false; return Promise.resolve(); } },
    pause: { value: () => { clock.base = now(); clock.paused = true; } },
  });
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Serves extension/ and the B's placeholder page on 127.0.0.1 (also used by test/extension-fair.test.js).
export async function serveExtension() {
  const server = http.createServer((request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname).replace(/^\/+/, '');
    if (path === 'b-page.html') return response.writeHead(200, { 'Content-Type': 'text/html' }).end(B_PAGE);
    if (path === 'b-stub.js') return response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(B_STUB);
    if (path.startsWith('..') || !TYPES[extname(path)]) { response.writeHead(404).end(); return; }
    try {
      response.writeHead(200, { 'Content-Type': TYPES[extname(path)] }).end(readFileSync(join(EXTENSION, path)));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function main() {
  const { server, base } = await serveExtension();
  const { page, errors, close } = await openBrowser();
  const results = [];
  const value = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const go = async (url) => { const loaded = page.once('Page.loadEventFired'); await page.send('Page.navigate', { url }); await loaded; };
  const shot = async (file, clip) => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
    writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
  };
  const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
  try {
    mkdirSync(OUT, { recursive: true });
    for (const theme of ['light', 'dark']) {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });

      // The panel, states a to g, with one flag hidden in d and e.
      await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 866, deviceScaleFactor: 1, mobile: false });
      const panelStub = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PANEL_STUB });
      for (const scenario of ['signed-out', 'consent', 'ready', 'ready-no-email', 'listening', 'flags', 'stopped', 'refusal', 'needs-click', 'explain', 'breakdown', 'chat', 'chat-answer', 'chat-none-left']) {
        errors.length = 0;
        await go(`${base}/panel.html?tab=1&scenario=${scenario}`);
        await sleep(200);
        // h: Jump on the newest flag opens its plain explanation (one hidden, as in the mockup).
        if (scenario === 'explain') {
          await value(`document.querySelectorAll('.flag__dismiss')[1].click()`);
          await value(`document.querySelector('.flag .button--small').click()`);
        }
        // i, j, j1, j2: after Stop, "Let's break it down", then the questions.
        const review = ['breakdown', 'chat', 'chat-answer', 'chat-none-left'].includes(scenario);
        if (review) {
          await value(`__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })`);
          await sleep(200);
          await value(`document.getElementById('breakdown').click()`);
          await sleep(400);
          if (scenario === 'chat-answer' || scenario === 'chat-none-left') {
            await value(`document.querySelector('#suggestions button:nth-child(1)').click()`);
            await sleep(400);
          }
        }
        if (scenario === 'flags' || scenario === 'stopped') await value(`document.querySelectorAll('.flag__dismiss')[1].click()`);
        if (scenario === 'stopped') await value(`__bluffEnd({ ...__bluffStates.ready, capturedTabId: null })`);
        if (scenario === 'refusal') await value(`__bluffEnd({ ...__bluffStates.ready, capturedTabId: null, problem: { code: 4408, text: 'the monthly listening limit has been reached.' } })`);
        await sleep(200);
        const state = await value(`({
          view: ['signed-out', 'consent', 'ready', 'listening', 'stopped', 'refusal', 'needs-click', 'breakdown-view'].filter((id) => !document.getElementById(id).hidden),
          flags: document.querySelectorAll('.flag').length, hidden: document.querySelectorAll('.flag-hidden').length,
          confidence: [...document.querySelectorAll('.flag__confidence')].map((e) => e.textContent).join(' | '),
          drafts: [...document.querySelectorAll('[data-draft="legal"]')].filter((el) => el.getBoundingClientRect().height > 0).length,
        })`);
        const contrast = await value(CONTRAST);
        const file = `panel-${scenario}-${theme}.png`;
        // The question box is at the end of the breakdown, so those show the panel scrolled to the end.
        const top = scenario.startsWith('chat') ? await value('Math.max(0, document.documentElement.scrollHeight - 866)') : 0;
        await shot(file, { x: 0, y: top, width: 360, height: 866 });
        results.push({ file, ...state, contrast, errors: [...errors] });
      }
      await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: panelStub.identifier });

      // The B: idle, new flags (held part way through the pulse), clicked while replaying, after the clip.
      await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 914, deviceScaleFactor: 1, mobile: false });
      errors.length = 0;
      await go(`${base}/b-page.html`);
      await value(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
      await sleep(300);
      await shot(`page-b-idle-${theme}.png`, { x: 0, y: 0, width: 1440, height: 914 });
      // Reset the stand-in clock to 12:02 and let the B sample it, then send three flags, the straw man's
      // audio starting 2 s later (12:04) and ending at 12:08.4.
      const tr = await value('(() => { Object.assign(__bluffClock, { base: 722, at: Date.now(), paused: false }); return __bluffClock.at; })()');
      const order = [FLAGS[2], FLAGS[1], FLAGS[0]].map(({ video, ...f }, i) => ({ ...f, startWall: tr + 2000 + i * 300, endWall: tr + 6400 + i * 300 }));
      await sleep(1100);
      await value(`__bluffSend({ type: 'flags', flags: ${JSON.stringify(order)} })`);
      await sleep(400);
      await shot(`page-b-new-${theme}.png`, { x: 0, y: 0, width: 1440, height: 914 });
      await sleep(7000); // past every flag's end; then the viewer moves on to 14:32
      await value(`(() => { const v = document.getElementById('v'); v.currentTime = 872.25; })()`);
      await sleep(300);
      // The B is in a closed shadow root: click it through the page script's own button, by its position.
      await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1404, y: 36, button: 'left', clickCount: 1 });
      await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1404, y: 36, button: 'left', clickCount: 1 });
      await sleep(2000);
      const clickedContrast = await value(CONTRAST);
      await shot(`page-b-clicked-${theme}.png`, { x: 0, y: 0, width: 1440, height: 914 });
      await sleep(4000);
      const paused = await value('__bluffClock.paused');
      await shot(`page-b-after-${theme}.png`, { x: 0, y: 0, width: 1440, height: 914 });
      results.push({ file: `page-b-*-${theme}.png`, view: ['b'], pausedAtEnd: paused, videoTime: await value('document.getElementById("v").currentTime.toFixed(2)'), contrast: clickedContrast, errors: [...errors], drafts: 0 });
    }
  } finally {
    close();
    server.close();
  }
  for (const r of results) {
    console.log(`${r.file.padEnd(30)} view ${r.view.join(',')}${r.flags !== undefined ? `  flags ${r.flags} hidden ${r.hidden}` : ''}${r.pausedAtEnd !== undefined ? `  paused at end ${r.pausedAtEnd} (${r.videoTime})` : ''}  legal drafts ${r.drafts}  lowest text ${r.contrast.ratio}:1 (${r.contrast.element})  errors ${r.errors.length}${r.confidence ? `  [${r.confidence}]` : ''}`);
  }
  const bad = results.filter((r) => r.errors.length || r.contrast.ratio < 4.5 || r.pausedAtEnd === false);
  for (const r of bad) console.log(`PROBLEM ${r.file}: ${JSON.stringify(r).slice(0, 400)}`);
  console.log(`${results.length} screenshot sets in ${OUT}; ${bad.length} with problems`);
  process.exit(bad.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error); process.exit(1); });
