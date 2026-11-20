// Real flags for the site's scroll demo (task P4-04b, step b): a video's sound, run offline through the live
// path, written as the flags file scripts/record-demo.js reads. Nothing is played: ffmpeg decodes the file to
// samples, the extension's own resampler (extension/pcm-worklet.js) makes the 100 ms frames a tab would send,
// and they go, in real time, into the API's own session (session.js startSession: Scribe, the analyser with the
// kinds deploy.sh switches on, and its verifier and first-stage floor). Each flag's "at" is when it arrived,
// counted from the first frame, as a viewer would see it; "start" and "end" are when its quote was spoken (the
// live flag times), so record-demo.js can keep only the flags of an excerpt.
//
//   node --env-file=../.env eval/clip-flags.js --video <file> --out <flags.json> [--base <captions.json>]
//     [--max-seconds 150]      (from proxy/)
//
// It spends: Scribe for the clip's length and the analyser and verifier calls (a two-minute clip is pennies).
// --max-seconds stops it sending audio after that long. --base copies title, subtitle, label and captions
// (scripts/stand-in-clip.js writes one). The keys come from ELEVENLABS_API_KEY and ANTHROPIC_API_KEY through
// --env-file; they are never printed. Stdout gets counts only; the flags, with their quotes, go to --out.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
// @ts-ignore: the extension's plain module, as the phone's tests import it.
import { Downsampler } from '../../extension/pcm-worklet.js';
import { MIN_INTERVAL_MS, analyserPrompt, namesFor } from '../analyser.js';
import { startSession } from '../session.js';
import { createVerifier } from '../verifier.js';
import { deployedSettings } from './kinds-off.js';

export const FRAME_MS = 100;

// Turns the session's messages into flags with their times. received: [{ t, message }], t in seconds since the
// first frame. A retracted flag is dropped; late flag times are joined to their flag.
export function flagsFrom(received) {
  const flags = new Map();
  for (const { t, message } of received) {
    if (message.type === 'flags') {
      for (const f of message.flags ?? []) {
        flags.set(f.id, { at: Number(t.toFixed(2)), fallacy: f.fallacy, quote: f.quote, explanation: f.explanation, confidence: f.confidence,
          ...(f.label ? { label: f.label } : {}), ...(typeof f.start === 'number' ? { start: f.start, end: f.end } : {}) });
      }
    }
    if (message.type === 'flag-times' && flags.has(message.id)) Object.assign(flags.get(message.id), { start: message.start, end: message.end });
    if (message.type === 'retract') flags.delete(message.id);
  }
  return [...flags.values()].sort((a, b) => a.at - b.at);
}

// The video's sound as 48 kHz mono float samples, by ffmpeg, to memory only.
function decode(video, maxSeconds) {
  return new Promise((ok, fail) => {
    const ff = spawn('ffmpeg', ['-v', 'error', '-i', video, '-t', String(maxSeconds), '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks = [];
    let err = '';
    ff.stdout.on('data', (c) => chunks.push(c));
    ff.stderr.on('data', (c) => { err += c; });
    ff.on('close', (code) => {
      if (code !== 0) { fail(new Error(`ffmpeg: ${err.slice(-300)}`)); return; }
      const bytes = Buffer.concat(chunks);
      ok(new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 4)));
    });
  });
}

export function framesOf(samples) {
  const frames = [];
  const d = new Downsampler(48000, (frame) => {
    const b = Buffer.alloc(frame.length * 2);
    frame.forEach((s, i) => b.writeInt16LE(s, i * 2));
    frames.push(b);
  });
  for (let i = 0; i < samples.length; i += 4800) d.push(samples.subarray(i, i + 4800));
  return frames;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function main(argv, { write = console.log, start = startSession, settingsSource } = {}) {
  const { values } = parseArgs({ args: argv, options: {
    video: { type: 'string' }, out: { type: 'string' }, base: { type: 'string' }, 'max-seconds': { type: 'string', default: '150' }, 'tail-seconds': { type: 'string', default: '15' },
  } });
  if (!values.video || !values.out) { write('Usage: node --env-file=../.env eval/clip-flags.js --video <file> --out <flags.json> [--base <captions.json>] [--max-seconds 150]'); return 1; }
  const maxSeconds = Number(values['max-seconds']);
  if (!(maxSeconds > 0 && maxSeconds <= 600)) throw new Error('--max-seconds must be above 0 and at most 600');
  const deployed = deployedSettings(settingsSource);
  const frames = framesOf(await decode(values.video, maxSeconds));
  write(`clip-flags: ${frames.length} frames (${(frames.length / 10).toFixed(1)} s); kinds ${deployed.kinds.join(', ') || 'none'}, verifier ${deployed.verifier}, floor ${deployed.floor}`);

  const received = [];
  let t0 = null;
  const client = { readyState: 1, send: (text) => { try { received.push({ t: (Date.now() - t0) / 1000, message: JSON.parse(text) }); } catch { /* binary or junk: ignored */ } } };
  const verifier = deployed.verifierModel ? createVerifier({ model: deployed.verifierModel, log: () => {} }) : null;
  const session = start(client, 'clip', {
    write: () => {}, settings: { intervalMs: MIN_INTERVAL_MS, apiKey: process.env.ELEVENLABS_API_KEY }, floor: deployed.floor,
    prompt: analyserPrompt(deployed.kinds), names: namesFor(deployed.kinds), verify: verifier ? (flag, context) => verifier(flag, context, 'clip') : null,
  });
  t0 = Date.now();
  for (let i = 0; i < frames.length; i += 1) {
    session.onAudio(frames[i]);
    const due = t0 + (i + 1) * FRAME_MS;
    await sleep(Math.max(0, due - Date.now()));
  }
  // The last words still need to commit and be analysed: wait, sending silence as a quiet room would.
  const silence = Buffer.alloc(3200);
  const tailEnd = Date.now() + Number(values['tail-seconds']) * 1000;
  while (Date.now() < tailEnd) { session.onAudio(silence); await sleep(FRAME_MS); }
  session.close();
  await sleep(500);

  const flags = flagsFrom(received);
  const base = values.base ? JSON.parse(readFileSync(values.base, 'utf8')) : {};
  writeFileSync(values.out, `${JSON.stringify({ title: base.title ?? '', subtitle: base.subtitle ?? '', label: base.label ?? '', captions: base.captions ?? [], flags }, null, 1)}\n`);
  write(`clip-flags: ${flags.length} flags (${flags.filter((f) => typeof f.start === 'number').length} with spoken times) written`);
  return flags.length ? 0 : 2;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => { console.log(`clip-flags: ${error.message}`); process.exit(1); });
}
