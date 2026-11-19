// The demo of a flag happening (task P4-04), made only here, in the silent harness (browser.js: headless,
// --mute-audio, the pmset watchdog). It records the real built side panel and the real on-page B from
// extension/, side by side, while invented flags arrive, and writes a short silent video and a poster image:
//
//   node scripts/demo-video.js      (from site/; needs ffmpeg on the PATH)
//   -> public/demo/bluff-demo.mp4 (no audio track) and public/demo/bluff-demo-poster.png
//
// Nothing real is in it: the "video" is a placeholder <video> with no source and a stand-in clock (B_STUB),
// the speech is invented (the same lines as the panel screenshots, FLAGS in panel-screenshots.js), and the
// panel talks to stand-ins for the service worker and the API (PANEL_STUB). No audio exists at any point, so
// the file is built with no audio stream at all, and test/demo.test.js checks that.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { SITE_DIR } from '../test/server.js';
import { openBrowser } from './browser.js';
import { B_STUB, EXTENSION, FLAGS, PANEL_STUB, TYPES } from './panel-screenshots.js';

export const OUT = join(SITE_DIR, 'public/demo');
export const VIDEO = 'bluff-demo.mp4';
export const POSTER = 'bluff-demo-poster.png';
const WIDTH = 1440;
const HEIGHT = 810;

// The invented lines, in the order they are "spoken", each with the flag it gives (if any) and when (ms).
export const SCRIPT = [
  { at: 300, words: 'Thank you, chair. I’ll keep this short.' },
  { at: 2600, words: 'Either we build the new bridge or this town has no future.', flag: FLAGS[1] },
  { at: 6200, words: 'So they want every car off the road by next summer.', flag: FLAGS[2] },
];
const OPEN_AT = 9200; // the viewer presses the B, which plays the newest note's moment again
const LENGTH = 14000;

// The placeholder page: the video area fills the left of the frame, a caption shows the invented line, and
// a label says plainly that this is a placeholder with invented speech.
const DEMO_B_PAGE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Placeholder page</title>
<link rel="stylesheet" href="tokens.css">
<style>
  body { margin: 0; padding: 20px 24px; background: var(--background); color: var(--foreground); font-family: var(--font-sans); }
  .site { display: flex; gap: 16px; align-items: center; height: 28px; margin-bottom: 14px; }
  .site span { height: 10px; width: 64px; border-radius: 6px; background: var(--border); }
  .site span:first-child { width: 96px; height: 16px; }
  .frame { position: relative; }
  video { display: block; width: 100%; aspect-ratio: 16 / 9; background: linear-gradient(to bottom right, var(--mock-video-from), var(--mock-video-to)); }
  .label { position: absolute; left: 12px; top: 12px; padding: 4px 8px; border-radius: 6px; background: rgb(0 0 0 / 0.55); color: #fff; font-size: 13px; }
  .caption { position: absolute; left: 50%; bottom: 28px; transform: translateX(-50%); max-width: 80%; padding: 6px 12px; border-radius: 6px; background: rgb(0 0 0 / 0.72); color: #fff; font-size: 22px; line-height: 1.35; text-align: center; }
  .caption:empty { display: none; }
  h1 { margin: 12px 0 0; font-size: 18px; } p { margin: 4px 0 0; color: var(--muted-foreground); }
</style></head><body>
<div class="site"><span></span><span></span><span></span></div>
<div class="frame"><video id="v" preload="none"></video><span class="label">Placeholder video, invented speech</span><p class="caption" id="caption"></p></div>
<h1>Harbour Street bypass: public meeting</h1><p>Placeholder page, recorded meeting</p>
<script src="b-stub.js"></script>
<script src="labels.js"></script><script src="replay.js"></script><script src="page-b.js"></script>
</body></html>`;

// The frame: the page with the B on the left, the side panel on the right, as Chrome shows them.
const DEMO_PAGE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Bluff demo</title>
<style>
  html, body { margin: 0; height: 100%; background: #ccc; }
  body { display: flex; }
  iframe { border: 0; height: ${HEIGHT}px; display: block; }
  #page { width: ${WIDTH - 361}px; } #panel { width: 360px; border-left: 1px solid #bbb; }
</style></head><body>
<iframe id="page" src="demo-b.html" title="The page"></iframe>
<iframe id="panel" src="panel.html?tab=1&amp;scenario=listening" title="Bluff's side panel"></iframe>
</body></html>`;

// Also used by brand-assets.js for the Web Store screenshots.
export async function serve() {
  const server = http.createServer((request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname).replace(/^\/+/, '');
    const send = (type, body) => response.writeHead(200, { 'Content-Type': type }).end(body);
    if (path === 'demo.html') return send('text/html', DEMO_PAGE);
    if (path === 'demo-b.html') return send('text/html', DEMO_B_PAGE);
    if (path === 'b-stub.js') return send('text/javascript', B_STUB);
    if (path === 'panel-stub.js') return send('text/javascript', PANEL_STUB);
    // The real panel, with the stand-in loaded first (in place of the extension's chrome object).
    if (path === 'panel.html') return send('text/html', readFileSync(join(EXTENSION, path), 'utf8').replace('<script src="labels.js">', '<script src="panel-stub.js"></script>\n<script src="labels.js">'));
    if (path.startsWith('..') || !TYPES[extname(path)]) return response.writeHead(404).end();
    try { send(TYPES[extname(path)], readFileSync(join(EXTENSION, path))); } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { server, base } = await serve();
  const { page, errors, close } = await openBrowser();
  const frames = mkdtempSync(join(tmpdir(), 'bluff-demo-'));
  const value = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const inPage = (js) => value(`document.getElementById('page').contentWindow.eval(${JSON.stringify(js)})`);
  const inPanel = (js) => value(`document.getElementById('panel').contentWindow.eval(${JSON.stringify(js)})`);
  try {
    mkdirSync(OUT, { recursive: true });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await page.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    const loaded = page.once('Page.loadEventFired');
    await page.send('Page.navigate', { url: `${base}/demo.html` });
    await loaded;
    await sleep(600);
    const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
    await inPage(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
    await inPage(`Object.assign(__bluffClock, { base: ${FLAGS[1].sinceStart - 3}, at: Date.now(), paused: false })`);
    await sleep(300);

    // The events, run by the clock while frames are taken as fast as the browser gives them.
    const start = Date.now();
    const shown = [];
    const events = [
      ...SCRIPT.map((line) => ({ at: line.at, run: async () => {
        await inPage(`document.getElementById('caption').textContent = ${JSON.stringify(`“${line.words}”`)}`);
        if (!line.flag) return;
        const { video, ...flag } = line.flag;
        // The flag arrives as the words end, as the live path delivers it (a few seconds after speech).
        shown.unshift(flag);
        const now = await inPage('Date.now()');
        await inPage(`__bluffSend({ type: 'flags', flags: [${JSON.stringify({ ...flag, startWall: now - 2600, endWall: now - 200 })}] })`);
        await inPanel(`__bluffEnd({ ...__bluffStates.listening, flags: ${JSON.stringify([...shown].reverse())}, elapsed: ${flag.sinceStart + 4} })`);
      } })),
      // The B is in a closed shadow root: press it where it is drawn, as a person would.
      { at: OPEN_AT, run: async () => {
        const box = await inPage(`(() => { const host = document.querySelector('bluff-b'); const r = host.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
        const at = { x: Math.round(box.x + box.w - 36), y: Math.round(box.y + 36), button: 'left', clickCount: 1 };
        await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
        await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
      } },
    ];
    const times = [];
    let n = 0;
    while (Date.now() - start < LENGTH) {
      while (events.length && Date.now() - start >= events[0].at) await events.shift().run();
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(frames, `f${String(n).padStart(4, '0')}.png`), Buffer.from(data, 'base64'));
      times.push(Date.now() - start);
      n += 1;
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ').slice(0, 400)}`);
    const replayed = await inPage('__bluffClock.base.toFixed(1)');

    // Each frame lasts until the next; the poster is the frame just after the B was pressed.
    const list = times.map((t, i) => `file 'f${String(i).padStart(4, '0')}.png'\nduration ${(((times[i + 1] ?? LENGTH) - t) / 1000).toFixed(3)}`).join('\n');
    writeFileSync(join(frames, 'list.txt'), `${list}\nfile 'f${String(n - 1).padStart(4, '0')}.png'\n`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(frames, 'list.txt'),
      '-an', '-vf', 'scale=1280:-2,fps=24', '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', '-map_metadata', '-1', join(OUT, VIDEO)]);
    const posterFrame = times.findIndex((t) => t >= OPEN_AT + 1500);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(frames, `f${String(posterFrame).padStart(4, '0')}.png`), '-vf', 'scale=1280:-2', join(OUT, POSTER)]);
    console.log(`${n} frames over ${LENGTH / 1000} s (${(n / (LENGTH / 1000)).toFixed(1)} a second); B pressed, clock moved to ${replayed}; written ${VIDEO} and ${POSTER} in ${OUT}`);
  } finally {
    close();
    server.close();
    rmSync(frames, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error); process.exit(1); });
