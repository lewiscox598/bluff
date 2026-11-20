// Records the site's scroll demo (task P4-04b): the real built side panel and on-page B over a local video
// file, with flags from a file shown in step with the video, made in the silent harness (browser.js:
// headless, --mute-audio, the pmset watchdog). The video is never played: it stays paused and muted, and
// each frame is a seek to the next moment, then a screenshot, so no sound is ever produced. The output has
// no audio track, and every frame is a keyframe (keyint=1), so the site can scrub it smoothly by scroll.
//
//   node scripts/record-demo.js --video <file.mp4> --flags <flags.json> [--from 0] [--to <seconds>] [--fps 15]
//                               [--name bluff-demo-scroll] [--out public/demo]      (from site/)
//   -> <out>/<name>.mp4, <out>/<name>-poster.png, and <out>/<name>.json (its length and flag moments, for the page)
//
// The flags file (see scripts/demo-flags.placeholder.json):
//   { "title": "...", "subtitle": "...", "label": "optional label over the video",
//     "captions": [{ "at": 1.0, "text": "..." }],                  optional, seconds into the video
//     "flags": [{ "at": 4.2, "fallacy": "straw man", "quote": "...", "explanation": "...", "confidence": 0.86 }] }
// A flag's "at" is when it appears (the live path delivers a flag a few seconds after the words end). An
// optional "start" (and "end") is when its quote was spoken, as the live path's flag times give it; with --from,
// a flag is kept only if it appears in the excerpt and its quote was not spoken before the excerpt began.
//   --crf <n>  the H.264 quality (default 34; higher is smaller), to keep the file within the page's budget.
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { SITE_DIR } from '../test/server.js';
import { openBrowser } from './browser.js';
import { EXTENSION, PANEL_STUB, TYPES } from './panel-screenshots.js';

const WIDTH = 1280;
const HEIGHT = 800;
const PANEL = 360;

// Checks a flags file and returns it with its flags in time order. Throws on anything malformed.
export function readFlags(text) {
  const data = JSON.parse(text);
  const flags = data.flags ?? [];
  if (!Array.isArray(flags) || !flags.length) throw new Error('flags: at least one flag');
  for (const f of flags) {
    if (!(typeof f.at === 'number' && f.at >= 0)) throw new Error('flags: each needs "at", seconds into the video');
    for (const k of ['fallacy', 'quote', 'explanation']) if (typeof f[k] !== 'string' || !f[k]) throw new Error(`flags: each needs "${k}"`);
    if (!(typeof f.confidence === 'number' && f.confidence >= 0 && f.confidence <= 1)) throw new Error('flags: confidence from 0 to 1');
  }
  const captions = data.captions ?? [];
  if (!Array.isArray(captions) || captions.some((c) => typeof c.at !== 'number' || typeof c.text !== 'string')) throw new Error('captions: each needs "at" and "text"');
  return { title: String(data.title ?? ''), subtitle: String(data.subtitle ?? ''), label: String(data.label ?? ''),
    captions: [...captions].sort((a, b) => a.at - b.at), flags: [...flags].sort((a, b) => a.at - b.at) };
}

// The flags of an excerpt: shown within it, about words spoken within it.
export function inExcerpt(script, from, to) {
  return { ...script, flags: script.flags.filter((f) => f.at >= from && f.at < to && !(typeof f.start === 'number' && f.start < from)) };
}

// What is due at video time t: the flags shown so far (oldest first) and the caption on screen.
export function dueAt(script, t) {
  const flags = script.flags.filter((f) => f.at <= t);
  const caption = script.captions.filter((c) => c.at <= t).at(-1)?.text ?? '';
  return { flags, caption };
}

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The page the B sits on: the video, muted and with no controls, a caption line and the page's title.
const pageHtml = (script) => `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>${escape(script.title || 'Video')}</title>
<link rel="stylesheet" href="tokens.css">
<style>
  body { margin: 0; padding: 20px 24px; background: var(--background); color: var(--foreground); font-family: var(--font-sans); }
  .site { display: flex; gap: 16px; align-items: center; height: 28px; margin-bottom: 14px; }
  .site span { height: 10px; width: 64px; border-radius: 6px; background: var(--border); }
  .site span:first-child { width: 96px; height: 16px; }
  .frame { position: relative; }
  video { display: block; width: 100%; aspect-ratio: 16 / 9; background: #000; object-fit: contain; }
  .label { position: absolute; left: 12px; top: 12px; padding: 4px 8px; border-radius: 6px; background: rgb(0 0 0 / 0.55); color: #fff; font-size: 13px; }
  .label:empty { display: none; }
  .caption { position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); max-width: 84%; padding: 6px 12px; border-radius: 6px; background: rgb(0 0 0 / 0.72); color: #fff; font-size: 20px; line-height: 1.35; text-align: center; }
  .caption:empty { display: none; }
  h1 { margin: 12px 0 0; font-size: 18px; } p { margin: 4px 0 0; color: var(--muted-foreground); }
</style></head><body>
<div class="site"><span></span><span></span><span></span></div>
<div class="frame"><video id="v" src="video" muted preload="auto" playsinline></video><span class="label">${escape(script.label)}</span><p class="caption" id="caption"></p></div>
<h1>${escape(script.title)}</h1><p>${escape(script.subtitle)}</p>
<script src="page-stub.js"></script>
<script src="labels.js"></script><script src="replay.js"></script><script src="page-b.js"></script>
</body></html>`;

// The extension's messaging for the page, as the service worker would relay it. Nothing touches the clock:
// the B reads the real (paused) video.
const PAGE_STUB = `(() => {
  const listeners = [];
  Object.defineProperty(window, 'chrome', { value: { runtime: {
    sendMessage: async () => ({}), onMessage: { addListener: (l) => listeners.push(l) },
  } } });
  window.__bluffSend = (message) => listeners.forEach((l) => l({ target: 'content', ...message }, {}, () => {}));
})();`;

const FRAME_PAGE = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Bluff demo</title>
<style>
  html, body { margin: 0; height: 100%; background: #ccc; }
  body { display: flex; }
  iframe { border: 0; height: ${HEIGHT}px; display: block; }
  #page { width: ${WIDTH - PANEL - 1}px; } #panel { width: ${PANEL}px; border-left: 1px solid #bbb; }
</style></head><body>
<iframe id="page" src="page.html" title="The page"></iframe>
<iframe id="panel" src="panel.html?tab=1&amp;scenario=listening" title="Bluff's side panel"></iframe>
</body></html>`;

// Serves the frame, the page, the real panel (with its stand-in first) and extension/, and the video with
// Range support so it can be seeked. Only on 127.0.0.1.
async function serve(videoPath, script) {
  const size = statSync(videoPath).size;
  const server = http.createServer((request, response) => {
    const path = normalize(new URL(request.url, 'http://x').pathname).replace(/^\/+/, '');
    const send = (type, body) => response.writeHead(200, { 'Content-Type': type }).end(body);
    if (path === 'demo.html') return send('text/html', FRAME_PAGE);
    if (path === 'page.html') return send('text/html', pageHtml(script));
    if (path === 'page-stub.js') return send('text/javascript', PAGE_STUB);
    if (path === 'panel-stub.js') return send('text/javascript', PANEL_STUB);
    if (path === 'panel.html') return send('text/html', readFileSync(join(EXTENSION, path), 'utf8').replace('<script src="labels.js">', '<script src="panel-stub.js"></script>\n<script src="labels.js">'));
    if (path === 'video') {
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
      if (!range) return response.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': size, 'Accept-Ranges': 'bytes' }) && createReadStream(videoPath).pipe(response);
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      response.writeHead(206, { 'Content-Type': 'video/mp4', 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' });
      return createReadStream(videoPath, { start, end }).pipe(response);
    }
    if (path.startsWith('..') || !TYPES[extname(path)]) return response.writeHead(404).end();
    try { send(TYPES[extname(path)], readFileSync(join(EXTENSION, path))); } catch { response.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { values } = parseArgs({ options: {
    video: { type: 'string' }, flags: { type: 'string' }, from: { type: 'string', default: '0' }, to: { type: 'string' },
    fps: { type: 'string', default: '15' }, crf: { type: 'string', default: '34' }, name: { type: 'string', default: 'bluff-demo-scroll' }, out: { type: 'string', default: join(SITE_DIR, 'public/demo') },
  } });
  if (!values.video || !values.flags) throw new Error('usage: --video <file.mp4> --flags <flags.json>');
  const videoPath = resolve(values.video);
  const fps = Number(values.fps);
  const from = Number(values.from);
  const allFlags = readFlags(readFileSync(resolve(values.flags), 'utf8'));
  const { server, base } = await serve(videoPath, allFlags);
  const { page, errors, close } = await openBrowser();
  const frames = mkdtempSync(join(tmpdir(), 'bluff-scroll-'));
  const value = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const inPage = (js) => value(`document.getElementById('page').contentWindow.eval(${JSON.stringify(js)})`);
  const inPanel = (js) => value(`document.getElementById('panel').contentWindow.eval(${JSON.stringify(js)})`);
  try {
    mkdirSync(values.out, { recursive: true });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await page.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
    const loaded = page.once('Page.loadEventFired');
    await page.send('Page.navigate', { url: `${base}/demo.html` });
    await loaded;
    await sleep(600);
    const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
    await inPage(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
    const duration = await inPage(`new Promise((ok) => { const v = document.getElementById('v'); if (v.readyState >= 1) ok(v.duration); else v.addEventListener('loadedmetadata', () => ok(v.duration), { once: true }); })`);
    // The panel's listening clock counts wall seconds, but frames are taken slower than real time: its ticker
    // is switched off here, and the clock is set from the video's time instead, each new second.
    await inPanel('window.setInterval = () => 0');
    const to = Math.min(Number(values.to ?? duration), duration);
    const script = inExcerpt(allFlags, from, to);
    if (!script.flags.length) throw new Error(`no flag appears between ${from} and ${to} s about words spoken in it`);
    const count = Math.floor((to - from) * fps);
    let shown = 0;
    let caption = null;
    let second = -1;
    for (let n = 0; n < count; n += 1) {
      const t = from + n / fps;
      // A seek of the paused, muted video; the frame is taken once the picture is there.
      await inPage(`new Promise((ok) => { const v = document.getElementById('v'); v.addEventListener('seeked', () => requestAnimationFrame(() => ok()), { once: true }); v.currentTime = ${t}; })`);
      const due = dueAt(script, t);
      if (due.caption !== caption) {
        caption = due.caption;
        await inPage(`document.getElementById('caption').textContent = ${JSON.stringify(caption ? `“${caption}”` : '')}`);
      }
      const all = due.flags.map((f, i) => ({ id: i + 1, fallacy: f.fallacy, quote: f.quote, explanation: f.explanation, confidence: f.confidence, ...(f.label ? { label: f.label } : {}), sinceStart: Math.round(f.at - from) }));
      if (due.flags.length > shown) {
        const fresh = due.flags.slice(shown).map((f, i) => ({ id: shown + i + 1, fallacy: f.fallacy, quote: f.quote, explanation: f.explanation, confidence: f.confidence, ...(f.label ? { label: f.label } : {}), sinceStart: Math.round(f.at - from) }));
        const now = await inPage('Date.now()');
        await inPage(`__bluffSend({ type: 'flags', flags: ${JSON.stringify(fresh.map((f) => ({ ...f, startWall: now - 3000, endWall: now - 500 })))} })`);
        shown = due.flags.length;
      }
      if (Math.floor(t - from) !== second || shown !== all.length) {
        second = Math.floor(t - from);
        await inPanel(`__bluffEnd({ ...__bluffStates.listening, flags: ${JSON.stringify(all)}, elapsed: ${second} })`);
      }
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(frames, `f${String(n).padStart(5, '0')}.png`), Buffer.from(data, 'base64'));
    }
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ').slice(0, 400)}`);
    const mp4 = join(values.out, `${values.name}.mp4`);
    // Every frame a keyframe (keyint=1), so a seek to any time is instant; no audio stream (-an).
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, 'f%05d.png'),
      '-an', '-vf', 'scale=1120:-2', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(Number(values.crf)), '-x264-params', 'keyint=1:min-keyint=1:scenecut=0',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', mp4]);
    const poster = join(values.out, `${values.name}-poster.png`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(frames, `f${String(count - 1).padStart(5, '0')}.png`), poster]);
    // For the page (app/how-it-works/scroll-demo.jsx): the length and each flag's moment, so its beats follow
    // whatever footage was recorded.
    writeFileSync(join(values.out, `${values.name}.json`), `${JSON.stringify({ length: Number((count / fps).toFixed(3)), beats: script.flags.filter((f) => f.at >= from && f.at < to).map((f) => ({ at: Number((f.at - from).toFixed(3)), kind: f.fallacy })) }, null, 2)}\n`);
    console.log(`${count} frames at ${fps} a second (${from}-${to.toFixed(1)} s), ${shown} flags; ${mp4} ${(statSync(mp4).size / 1e6).toFixed(2)} MB, poster ${poster}`);
  } finally {
    close();
    server.close();
    rmSync(frames, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error); process.exit(1); });
