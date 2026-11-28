// eval/clip-flags.js (task P4-04b) with a stand-in session, so nothing is called. One test per risk:
// - a retracted flag reaching the demo, or late flag times lost;
// - the frames not being what a tab sends (100 ms of 16 kHz PCM16, from the extension's resampler);
// - the live path's settings not being deploy.sh's, or a run with no flags looking like a success.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { flagsFrom, framesOf, main } from './clip-flags.js';

test('flags keep their arrival time, gain late spoken times, and retracted ones are dropped', () => {
  const flags = flagsFrom([
    { t: 6.04, message: { type: 'flags', flags: [{ id: 1, fallacy: 'false dilemma', quote: 'either A or B', explanation: 'x', confidence: 0.9, label: 'fairly', start: 1.2, end: 3.4 }] } },
    { t: 9.5, message: { type: 'flags', flags: [{ id: 2, fallacy: 'loaded word', quote: 'reckless', explanation: 'y', confidence: 0.8 }] } },
    { t: 10, message: { type: 'flag-times', id: 2, start: 5, end: 6.5 } },
    { t: 11, message: { type: 'flags', flags: [{ id: 3, fallacy: 'straw man', quote: 'z', explanation: 'z', confidence: 0.7 }] } },
    { t: 12, message: { type: 'retract', id: 3 } },
    { t: 13, message: { type: 'outline' } },
  ]);
  assert.deepEqual(flags, [
    { at: 6.04, fallacy: 'false dilemma', quote: 'either A or B', explanation: 'x', confidence: 0.9, label: 'fairly', start: 1.2, end: 3.4 },
    { at: 9.5, fallacy: 'loaded word', quote: 'reckless', explanation: 'y', confidence: 0.8, start: 5, end: 6.5 },
  ]);
});

test('frames are 100 ms of 16 kHz PCM16, as a tab sends', () => {
  const second = new Float32Array(48000).map((_, i) => 0.3 * Math.sin(i / 10));
  const frames = framesOf(second);
  assert.equal(frames.length, 10);
  assert.ok(frames.every((f) => f.length === 3200));
});

test('a whole run against a stand-in session: deploy.sh settings in, a flags file out, no flags is a failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bluff-clip-'));
  try {
    const video = join(dir, 'clip.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=0.5:sample_rate=48000', '-c:a', 'aac', video]); // to a file, never played
    let options = null;
    let frames = 0;
    const start = (client, id, opts) => {
      options = opts;
      return { onAudio: () => { frames += 1; if (frames === 3) client.send(JSON.stringify({ type: 'flags', flags: [{ id: 1, fallacy: 'false dilemma', quote: 'q', explanation: 'e', confidence: 0.9 }] })); }, close() {} };
    };
    const out = join(dir, 'flags.json');
    const lines = [];
    const code = await main(['--video', video, '--out', out, '--tail-seconds', '0.2'], { write: (l) => lines.push(l), start, settingsSource: 'KINDS="loaded"\nVERIFIER=off\nPROPOSER_FLOOR=0.7\n' });
    assert.equal(code, 0, lines.join('\n'));
    assert.equal(options.floor, 0.7);
    assert.equal(options.verify, null);
    assert.ok(options.names.includes('loaded word'), 'the deployed kinds');
    const file = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(file.flags.length, 1);
    assert.ok(file.flags[0].at >= 0.2 && file.flags[0].at < 1);
    assert.doesNotMatch(lines.join('\n'), /"q"|quote/);

    const none = await main(['--video', video, '--out', out, '--tail-seconds', '0'], { write: () => {}, start: () => ({ onAudio() {}, close() {} }), settingsSource: 'KINDS=""\nVERIFIER=off\n' });
    assert.equal(none, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
