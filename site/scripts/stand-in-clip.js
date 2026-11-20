// A stand-in for the filmed take (task P4-04b), so the scroll demo's whole path runs before the footage exists:
// docs/DEMO_SCRIPT.md's lines read by the Mac's own voices (macOS `say -o`, which writes a file and plays
// nothing), one second apart, over a plain card, as an H.264 and AAC .mp4 like a phone's. It also writes the
// captions (each line as it starts) and stand-in flags (each planted line's weak step, 4 s after the line ends,
// as the live path's delay), clearly marked as not from the live run. Offline: no network, no key, no sound.
//
//   node scripts/stand-in-clip.js [--out ~/bluff-eval/demo]      (from site/)
//   -> <out>/stand-in.mp4, <out>/stand-in-captions.json, <out>/stand-in-flags.json, <out>/stand-in-lines.json
// Then: node scripts/record-demo.js --video <out>/stand-in.mp4 --flags <out>/stand-in-flags.json --from .. --to ..
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const SCRIPT = new URL('../../docs/DEMO_SCRIPT.md', import.meta.url);
export const VOICES = { Sam: 'Daniel', Alex: 'Eddy (English (UK))' };
export const GAP_SECONDS = 1;
export const FLAG_DELAY_SECONDS = 4;

// The table rows: { n, who, line, planted }.
export function demoLines(markdown = readFileSync(SCRIPT, 'utf8')) {
  return markdown.split('\n')
    .map((row) => row.match(/^\| (\d+) \| (\w+) \| (.+?) \|(.*?)\|$/))
    .filter(Boolean)
    .map(([, n, who, line, planted]) => ({ n: Number(n), who, line, planted: planted.trim() }));
}

// The explanation a stand-in flag carries: plain, and saying it is a stand-in.
const STAND_IN = 'Stand-in note for the demo pipeline, not from the live run.';
const NAMES = { slogan: 'slogan instead of a reason' };

export function standInScript(lines, durations) {
  let t = 0;
  const captions = [];
  const flags = [];
  lines.forEach((l, i) => {
    const start = Number(t.toFixed(2));
    captions.push({ at: start, text: `${l.who}: ${l.line}` });
    t += durations[i];
    if (l.planted) flags.push({ at: Number((t + FLAG_DELAY_SECONDS).toFixed(2)), start, end: Number(t.toFixed(2)), fallacy: NAMES[l.planted] ?? l.planted, quote: l.line, explanation: STAND_IN, confidence: 0.85 });
    t += GAP_SECONDS;
  });
  return { length: t, captions, flags };
}

const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());

function main() {
  const { values } = parseArgs({ options: { out: { type: 'string', default: join(homedir(), 'bluff-eval', 'demo') } } });
  const out = resolve(values.out);
  mkdirSync(out, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'bluff-stand-in-'));
  try {
    const lines = demoLines();
    const parts = [];
    const durations = [];
    for (const l of lines) {
      const aiff = join(work, `line-${l.n}.aiff`);
      execFileSync('say', ['-v', VOICES[l.who], '-o', aiff, l.line]); // -o: to a file only, never the speakers
      const wav = join(work, `line-${l.n}.wav`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', aiff, '-ar', '48000', '-ac', '1', wav]);
      durations.push(seconds(wav));
      parts.push(wav);
    }
    const gap = join(work, 'gap.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(GAP_SECONDS), gap]);
    const list = join(work, 'list.txt');
    writeFileSync(list, parts.flatMap((p) => [`file '${p}'`, `file '${gap}'`]).join('\n'));
    const audio = join(work, 'all.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', audio]);
    const script = standInScript(lines, durations);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x2b2722:s=1280x720:r=30:d=${script.length.toFixed(2)}`, '-i', audio,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', join(out, 'stand-in.mp4')]);
    const head = { title: 'Should the high street go car-free?', subtitle: 'Stand-in clip: synthetic voices, invented lines', label: 'Stand-in' };
    writeFileSync(join(out, 'stand-in-captions.json'), `${JSON.stringify({ ...head, captions: script.captions }, null, 1)}\n`);
    writeFileSync(join(out, 'stand-in-flags.json'), `${JSON.stringify({ ...head, captions: script.captions, flags: script.flags }, null, 1)}\n`);
    writeFileSync(join(out, 'stand-in-lines.json'), `${JSON.stringify(lines.map((l, i) => ({ ...l, start: script.captions[i].at, seconds: Number(durations[i].toFixed(2)) })), null, 1)}\n`);
    console.log(`stand-in: ${lines.length} lines, ${script.length.toFixed(1)} s, ${script.flags.length} stand-in flags -> ${out}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
