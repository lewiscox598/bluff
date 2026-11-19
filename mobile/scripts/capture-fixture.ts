// Writes the fixtures the iPhone capture's Swift tests compare against (task P4-16): a test signal at 48 and
// 44.1 kHz as float32, and the 16 kHz PCM16 frames src/pcm.ts makes from it, so the Swift resampler must give
// the API exactly the bytes the extension and the phone's microphone path give. Run from mobile/:
//   node scripts/capture-fixture.ts
// mobile/test/ios-capture.test.ts checks the committed fixtures are still what this writes.
import { writeFileSync } from 'node:fs';
import { Downsampler, frameBytes } from '../src/pcm.ts';

export const FIXTURE_DIR = new URL('../native/ios/BluffCaptureCore/Tests/BluffCaptureCoreTests/Fixtures/', import.meta.url);

export function signal(rate: number, seconds: number): Float32Array {
  const out = new Float32Array(Math.round(rate * seconds));
  let seed = 7;
  for (let i = 0; i < out.length; i += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    out[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate) + 0.3 * Math.sin(2 * Math.PI * 9000 * i / rate) + 0.05 * (seed / 2147483648 - 0.5);
  }
  return out;
}

export function fixtures(): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  for (const rate of [48000, 44100]) {
    const input = signal(rate, 0.5);
    const frames: Uint8Array[] = [];
    const d = new Downsampler(rate, (f) => frames.push(new Uint8Array(frameBytes(f))));
    for (let i = 0; i < input.length; i += 1024) d.push(input.subarray(i, i + 1024));
    files.set(`input-${rate}.f32`, new Uint8Array(input.buffer.slice(0)));
    files.set(`frames-${rate}.pcm16`, Buffer.concat(frames));
  }
  return files;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, bytes] of fixtures()) writeFileSync(new URL(name, FIXTURE_DIR), bytes);
}
