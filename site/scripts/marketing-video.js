// Sample short videos for a branded Bluff account (task P4-25; docs/MARKETING_PLAN.md). Vertical 1080x1920,
// each on one fallacy, from scripts/marketing-samples.json: invented speakers and quotes only, ElevenLabs voices,
// captions burned in, and Bluff shown only in the last line (under about 5 seconds).
//
//   node --env-file=../.env scripts/marketing-video.js voice [--only <id>]   (from site/; paid: ElevenLabs)
//   node scripts/marketing-video.js render [--only <id>]                    (offline, silent)
//   --out <dir>   where the videos go, default ~/bluff-marketing/samples (outside the repo)
//   --work <dir>  the cache of voiced lines, default ~/bluff-marketing/samples/work
//
// Silent by design (the silent-test-harnesses rule): the voice stage only downloads audio to files; the render
// stage draws each caption state as a still in the silent harness (browser.js: headless, --mute-audio, the
// pmset watchdog; the pages hold no media) and ffmpeg joins the stills and the audio into a file. Nothing is
// played at any point. The voice stage caches each line, so a render never spends anything. The API key comes
// only from ELEVENLABS_API_KEY through --env-file and is never printed.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const SAMPLES = JSON.parse(readFileSync(join(HERE, 'marketing-samples.json'), 'utf8'));
const TOKENS = join(HERE, '../../design/tokens.css');
const W = 1080;
const H = 1920;
const GAP = 0.5; // seconds of silence between lines
const HOLD = 1.5; // more before the Bluff line, so the note card can be read
const MODEL = 'eleven_multilingual_v2';
// The opened note and the B above it, in the 1200x900 demo page, zoomed to the frame's full width for the
// end card, so the note's text is about as large as the middle scene's note (P4-26).
export const NOTE_CLIP = { x: 840, y: 8, width: 354, height: 470 };
export const NOTE_SCALE = 1080 / 354;

// ---- Timing: words from ElevenLabs' character alignment, caption chunks, and the line-up of segments.

// Words with start and end seconds, from { characters, character_start_times_seconds, character_end_times_seconds }.
export function wordsFrom(alignment, offset = 0) {
  const words = [];
  let current = null;
  alignment.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { if (current) words.push(current); current = null; return; }
    const start = alignment.character_start_times_seconds[i] + offset;
    const end = alignment.character_end_times_seconds[i] + offset;
    if (!current) current = { text: '', start, end };
    current.text += ch;
    current.end = end;
  });
  if (current) words.push(current);
  return words;
}

// Caption chunks of at most `max` words, breaking after punctuation, each shown from its first word's start.
export function chunks(words, max = 4) {
  const out = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= max || /[.,?!:;]$/.test(w.text)) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out.map((ws) => ({ text: ws.map((w) => w.text).join(' '), start: ws[0].start, end: ws.at(-1).end, words: ws }));
}

// Segments placed one after another with a short gap: [{ ...segment, start, end, words }].
export function timeline(segments, durations, alignments) {
  let t = 0.25;
  return segments.map((s, i) => {
    if (s.role === 'bluff') t += HOLD;
    const placed = { ...s, start: t, end: t + durations[i], words: wordsFrom(alignments[i], t) };
    t += durations[i] + GAP;
    return placed;
  });
}

// Every moment the picture changes, as { at, state }; each still lasts until the next one.
export function states(sample, placed) {
  const list = [];
  for (const seg of placed) {
    const caps = chunks(seg.words);
    if (seg.role === 'quote') {
      // The quote card fills in word by word while it is spoken.
      seg.words.forEach((w, i) => list.push({ at: i === 0 ? seg.start : w.start, state: { role: 'quote', spoken: i + 1 } }));
    } else {
      caps.forEach((c, i) => list.push({ at: i === 0 ? seg.start : c.start, state: { role: seg.role, caption: c.text } }));
    }
  }
  return list;
}

// ---- The picture.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function frameHtml(sample, quoteWords, state) {
  const quote = state.role === 'quote'
    ? quoteWords.map((w, i) => `<span class="${i < state.spoken ? 'said' : 'unsaid'}">${esc(w)}</span>`).join(' ')
    : esc(quoteWords.join(' '));
  const flagged = esc(sample.flagged);
  const marked = state.role === 'explain' && quote.includes(flagged) ? quote.replace(flagged, `<mark>${flagged}</mark>`) : quote;
  const body = {
    hook: `<h1 class="hook">${esc(sample.hook)}</h1><p class="who">${esc(sample.speaker)}</p>`,
    quote: `<p class="who">${esc(sample.speaker)}</p><blockquote>“${quote}”</blockquote>`,
    explain: `<blockquote class="small">“${marked}”</blockquote><div class="note"><p class="label">Possible <b>${esc(sample.fallacy)}</b></p><p>${esc(sample.reason)}</p></div>`,
    bluff: `<img class="product" src="product.png" alt="">`,
  }[state.role];
  const caption = state.caption ? `<p class="caption${state.role === 'bluff' ? ' low' : ''}">${esc(state.caption)}</p>` : '';
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>Bluff short</title>
<link rel="stylesheet" href="tokens.css"><style>
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; color-scheme: light; }
  body { background: var(--background); color: var(--foreground); font-family: var(--font-sans); position: relative; }
  .top { position: absolute; top: 72px; left: 72px; right: 72px; display: flex; justify-content: space-between; align-items: center; }
  .brand { position: relative; font-size: 44px; font-weight: 600; }
  .brand::after { content: ''; position: absolute; left: 0.9em; right: 0; bottom: -6px; height: 5px; background: var(--annotation); }
  .tags { font-size: 30px; color: var(--muted-foreground); border: 2px solid var(--border); border-radius: 999px; padding: 10px 24px; background: var(--card); }
  main { position: absolute; top: 300px; left: 84px; right: 84px; }
  .hook { font-family: var(--font-serif); font-style: italic; font-weight: 400; font-size: 128px; line-height: 1.05; margin: 180px 0 40px; }
  .who { font-size: 38px; color: var(--muted-foreground); margin: 0 0 28px; }
  blockquote { margin: 40px 0 0; padding-left: 40px; border-left: 10px solid var(--annotation); font-family: var(--font-serif); font-style: italic; font-size: 82px; line-height: 1.22; }
  blockquote.small { font-size: 58px; color: var(--muted-foreground); margin-top: 20px; }
  .unsaid { opacity: 0.18; }
  mark { background: none; color: var(--foreground); text-decoration: underline; text-decoration-color: var(--annotation); text-decoration-thickness: 8px; text-underline-offset: 14px; }
  .note { margin-top: 70px; background: var(--card); border: 2px solid var(--border); border-radius: 28px; padding: 44px 48px; font-size: 44px; line-height: 1.35; box-shadow: 0 12px 40px rgb(0 0 0 / 0.08); }
  .note p { margin: 0; } .note .label { margin-bottom: 18px; font-size: 48px; }
  .note .label::before { content: ''; display: inline-block; width: 26px; height: 26px; border-radius: 50%; background: var(--annotation); margin-right: 20px; vertical-align: 2px; }
  .caption { position: absolute; left: 72px; right: 72px; bottom: 360px; margin: 0; text-align: center; font-size: 72px; font-weight: 700; line-height: 1.2; color: #fff;
    background: rgb(31 28 23 / 0.88); border-radius: 24px; padding: 28px 36px; }
  .product { position: absolute; top: -130px; left: -84px; width: 1080px; }
  .caption.low { bottom: 90px; }
</style></head><body>
<div class="top"><span class="brand">Bluff</span><span class="tags">Invented example · AI voices</span></div>
<main>${body}</main>${caption}
</body></html>`;
}

// ---- Stages.

function outDir(argv) {
  const i = argv.indexOf('--out');
  return i === -1 ? join(homedir(), 'bluff-marketing/samples') : argv[i + 1].replace(/^~/, homedir());
}
// The voiced lines are cached here, apart from any output folder, so no render pays for a line twice.
const workDir = (argv) => { const i = argv.indexOf('--work'); return i === -1 ? join(homedir(), 'bluff-marketing/samples/work') : argv[i + 1].replace(/^~/, homedir()); };
const only = (argv) => { const i = argv.indexOf('--only'); return i === -1 ? null : argv[i + 1]; };
const chosen = (argv) => SAMPLES.samples.filter((s) => !only(argv) || s.id === only(argv));

async function voice(argv) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ELEVENLABS_API_KEY is not set: run with --env-file=../.env');
  const usage = async () => (await (await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key } })).json()).character_count;
  const before = await usage();
  for (const sample of chosen(argv)) {
    const dir = join(workDir(argv), sample.id);
    mkdirSync(dir, { recursive: true });
    for (const [i, seg] of sample.segments.entries()) {
      const base = join(dir, `seg${i}`);
      if (existsSync(`${base}.json`)) continue; // cached: never pay twice for the same line
      const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${SAMPLES.voices[seg.voice].id}/with-timestamps?output_format=mp3_44100_128`, {
        method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: seg.text, model_id: MODEL }),
      });
      if (!response.ok) throw new Error(`ElevenLabs answered ${response.status} for ${sample.id} line ${i}`);
      const result = await response.json();
      writeFileSync(`${base}.mp3`, Buffer.from(result.audio_base64, 'base64')); // to a file only; never played
      writeFileSync(`${base}.json`, JSON.stringify({ text: seg.text, alignment: result.alignment }));
      console.log(`voiced ${sample.id} line ${i} (${seg.text.length} characters)`);
    }
  }
  const after = await usage();
  console.log(`ElevenLabs characters used by this run: ${after - before}`);
}

// The product still for the last line: the real built on-page B (extension/page-b.js) on the demo's
// placeholder page, opened on this sample's own invented note, as demo-video.js records it. Silent harness.
export async function productStill(sample, file) {
  const { openBrowser } = await import('./browser.js');
  const { serve } = await import('./demo-video.js');
  const { EXTENSION } = await import('./panel-screenshots.js');
  const { server, base } = await serve();
  const { page, errors, close } = await openBrowser();
  const value = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  try {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    const loaded = page.once('Page.loadEventFired');
    await page.send('Page.navigate', { url: `${base}/demo-b.html` });
    await loaded;
    await new Promise((r) => setTimeout(r, 600));
    const css = ['tokens.css', 'page-b.css'].map((f) => readFileSync(join(EXTENSION, f), 'utf8')).join('\n');
    await value(`globalThis.bluffPageB.setStyles(${JSON.stringify(css)})`);
    // The explanation only: without the fair version and question the note is short enough to zoom so it reads
    // on a phone (P4-26). They stay in the scripts for later use.
    await value(`chrome.runtime.sendMessage = async (m) => (m?.type === 'explain' ? ${JSON.stringify({ text: sample.card.explain })} : {})`);
    await value(`Object.assign(__bluffClock, { base: 606, at: Date.now(), paused: false })`);
    const now = await value('Date.now()');
    // A note of another kind carries its family, as the analyser sends it (proxy/analyser.js), so the B words it
    // as a possible weak step (P4-22g).
    const { familyOf } = await import('../../proxy/fallacies.js');
    const family = familyOf(sample.fallacy);
    const flag = { id: 901, quote: sample.flagged, fallacy: sample.fallacy, ...(family && family !== 'fallacy' ? { family } : {}),
      explanation: sample.reason, confidence: 0.86, sinceStart: 600, startWall: now - 2600, endWall: now - 200 };
    await value(`__bluffSend({ type: 'flags', flags: [${JSON.stringify(flag)}] })`);
    await new Promise((r) => setTimeout(r, 500));
    const box = await value(`(() => { const r = document.querySelector('bluff-b').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; })()`);
    const at = { x: Math.round(box.x + box.w - 20), y: Math.round(box.y + 20), button: 'left', clickCount: 1 };
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
    await new Promise((r) => setTimeout(r, 1500));
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { ...NOTE_CLIP, scale: NOTE_SCALE } });
    writeFileSync(file, Buffer.from(data, 'base64'));
    if (errors.length) throw new Error(`product still: page errors: ${errors.join(' | ').slice(0, 300)}`);
  } finally {
    close();
    server.close();
  }
}

const probe = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }));

async function render(argv) {
  const { openBrowser } = await import('./browser.js');
  const out = outDir(argv);
  for (const sample of chosen(argv)) {
    const dir = join(workDir(argv), sample.id);
    const segs = sample.segments.map((_, i) => JSON.parse(readFileSync(join(dir, `seg${i}.json`), 'utf8')));
    const durations = sample.segments.map((_, i) => probe(join(dir, `seg${i}.mp3`)));
    const placed = timeline(sample.segments, durations, segs.map((s) => s.alignment));
    const length = placed.at(-1).end + 0.6;
    const list = states(sample, placed);
    const quoteWords = sample.segments.find((s) => s.role === 'quote').text.split(/\s+/);
    const frames = mkdtempSync(join(tmpdir(), 'bluff-short-'));
    const product = join(frames, 'product.png');
    await productStill(sample, product);
    let html = '';
    const server = http.createServer((req, res) => {
      if (req.url === '/tokens.css') return res.writeHead(200, { 'Content-Type': 'text/css' }).end(readFileSync(TOKENS));
      if (req.url === '/product.png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(readFileSync(product));
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(html);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { page, errors, close } = await openBrowser();
    try {
      await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
      const shots = [];
      for (const [n, { at, state }] of list.entries()) {
        html = frameHtml(sample, quoteWords, state);
        const loaded = page.once('Page.loadEventFired');
        await page.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/f${n}` });
        await loaded;
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        const file = join(frames, `f${String(n).padStart(4, '0')}.png`);
        writeFileSync(file, Buffer.from(data, 'base64'));
        shots.push({ file, at: n === 0 ? 0 : at });
      }
      if (errors.length) throw new Error(`page errors: ${errors.join(' | ').slice(0, 300)}`);
      // The stills, each lasting until the next change, then the audio: the lines with their gaps.
      const concat = shots.map((s, i) => `file '${s.file}'\nduration ${((shots[i + 1]?.at ?? length) - s.at).toFixed(3)}`).join('\n');
      writeFileSync(join(frames, 'list.txt'), `${concat}\nfile '${shots.at(-1).file}'\n`);
      const inputs = placed.flatMap((_, i) => ['-i', join(dir, `seg${i}.mp3`)]);
      const delays = placed.map((p, i) => `[${i + 1}:a]adelay=${Math.round(p.start * 1000)}:all=1[a${i}]`).join(';');
      const mix = `${delays};${placed.map((_, i) => `[a${i}]`).join('')}amix=inputs=${placed.length}:normalize=0,apad=whole_dur=${length.toFixed(3)}[aout]`;
      mkdirSync(out, { recursive: true });
      const file = join(out, `${sample.id}.mp4`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(frames, 'list.txt'), ...inputs,
        '-filter_complex', mix, '-map', '0:v', '-map', '[aout]', '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
        '-c:a', 'aac', '-b:a', '160k', '-t', length.toFixed(3), '-movflags', '+faststart', '-map_metadata', '-1', file]);
      const bluffSeconds = (placed.at(-1).end - placed.at(-1).start).toFixed(1);
      console.log(`${file}: ${probe(file).toFixed(1)} s, ${shots.length} stills, Bluff shown for ${bluffSeconds} s`);
    } finally {
      close();
      server.close();
      rmSync(frames, { recursive: true, force: true });
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [stage, ...rest] = process.argv.slice(2);
  const run = { voice, render }[stage];
  if (!run) { console.log('Usage: marketing-video.js voice|render [--only <id>] [--out <dir>]'); process.exit(1); }
  run(rest).catch((error) => { console.error(error.message); process.exit(1); });
}
