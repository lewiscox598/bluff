// The phone's audio against the extension's format (task P4-14 check). The same input through the extension's
// pcm-worklet.js and through mobile/src/pcm.ts must give the same 16 kHz PCM16 frames, byte for byte, at the
// rates phones deliver (48 and 44.1 kHz); a buffer from expo-audio (float32 or int16, stereo or mono) must
// become the right mono samples; and the bytes on the wire must be little-endian 3,200-byte frames.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: the extension's plain JavaScript module, with no types.
import { Downsampler as ExtensionDownsampler } from '../../extension/pcm-worklet.js';
import { Downsampler, FRAME_SAMPLES, OUTPUT_RATE, frameBytes, monoFromBuffer } from '../src/pcm.ts';

// A 440 Hz tone, a 9 kHz tone (above the band, so it must be filtered out) and a little noise.
function signal(rate: number, seconds: number): Float32Array {
  const out = new Float32Array(Math.round(rate * seconds));
  let seed = 7;
  for (let i = 0; i < out.length; i += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    out[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate) + 0.3 * Math.sin(2 * Math.PI * 9000 * i / rate) + 0.05 * (seed / 2147483648 - 0.5);
  }
  return out;
}

function frames(Make: new (rate: number, onFrame: (f: Int16Array) => void) => { push(s: ArrayLike<number>): void }, rate: number, input: Float32Array, chunk: number): Int16Array[] {
  const got: Int16Array[] = [];
  const d = new Make(rate, (f) => got.push(f));
  for (let i = 0; i < input.length; i += chunk) d.push(input.subarray(i, i + chunk));
  return got;
}

test('the same frames as the extension, byte for byte, at 48 and 44.1 kHz, whatever the buffer sizes', () => {
  for (const rate of [48000, 44100]) {
    const input = signal(rate, 1.05);
    const theirs = frames(ExtensionDownsampler, rate, input, 128); // the worklet's 128-sample quanta
    const ours = frames(Downsampler, rate, input, 4800); // a phone's larger buffers
    assert.equal(ours.length, 10, `${rate}: ten 100 ms frames from 1.05 s`);
    assert.equal(ours.length, theirs.length);
    for (let i = 0; i < ours.length; i += 1) assert.deepEqual(Array.from(ours[i]), Array.from(theirs[i]), `${rate}: frame ${i}`);
    assert.equal(ours[0].length, FRAME_SAMPLES);
  }
  assert.equal(OUTPUT_RATE, 16000);
});

test('an expo-audio buffer becomes mono floats: float32 or int16, little-endian, channels averaged', () => {
  const f32 = new DataView(new ArrayBuffer(16));
  [0.5, -0.5, 1, 0].forEach((v, i) => f32.setFloat32(i * 4, v, true)); // stereo: (0.5, -0.5), (1, 0)
  assert.deepEqual(Array.from(monoFromBuffer(f32.buffer, 2, 'float32')), [0, 0.5]);
  const i16 = new DataView(new ArrayBuffer(6));
  [16384, -32768, 0].forEach((v, i) => i16.setInt16(i * 2, v, true));
  assert.deepEqual(Array.from(monoFromBuffer(i16.buffer, 1, 'int16')), [0.5, -1, 0]);
  assert.equal(monoFromBuffer(new ArrayBuffer(5), 1, 'int16').length, 2, 'a stray byte is dropped, not misread');
});

test('on the wire: 3,200-byte frames of little-endian 16-bit samples, as the API expects', () => {
  const frame = Int16Array.from({ length: FRAME_SAMPLES }, (_, i) => (i % 2 ? -1 : 258));
  const bytes = new Uint8Array(frameBytes(frame));
  assert.equal(bytes.length, 3200);
  assert.deepEqual(Array.from(bytes.subarray(0, 4)), [0x02, 0x01, 0xff, 0xff]);
  assert.throws(() => new Downsampler(8000, () => {}), /at least 16000/);
});
