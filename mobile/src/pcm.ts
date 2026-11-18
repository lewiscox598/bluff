// The phone's microphone audio in the extension's format (task P4-14): 16 kHz mono PCM16, little-endian, in
// frames of 1,600 samples (100 ms, 3,200 bytes), each followed by {type:'frame', n, at}. The resampler is
// extension/pcm-worklet.js ported line for line, so the API receives exactly what it receives from a tab;
// mobile/test/pcm.test.ts checks the two give the same bytes. Pure: no React Native here.

export const OUTPUT_RATE = 16000;
export const FRAME_SAMPLES = 1600; // 100 ms, or 3,200 bytes.

// The low-pass filter passes speech up to about 6.5 kHz and is fully down by 8 kHz.
const CUTOFF_HZ = 7250;
const TRANSITION_HZ = 1500;
const BLACKMAN_WIDTH = 5.5;

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

function buildFilterBank(inputRate: number, up: number, tapCount: number): Float32Array {
  const bank = new Float32Array(up * tapCount);
  const centre = (tapCount - 1) / 2;
  const cutoff = CUTOFF_HZ / inputRate;
  for (let phase = 0; phase < up; phase += 1) {
    let sum = 0;
    for (let tap = 0; tap < tapCount; tap += 1) {
      const distance = centre - tap + phase / up;
      const position = distance / (centre + 1);
      const sinc = distance === 0 ? 1 : Math.sin(2 * Math.PI * cutoff * distance) / (2 * Math.PI * cutoff * distance);
      const window = Math.abs(position) >= 1
        ? 0
        : 0.42 + 0.5 * Math.cos(Math.PI * position) + 0.08 * Math.cos(2 * Math.PI * position);
      const weight = sinc * window;
      bank[phase * tapCount + tap] = weight;
      sum += weight;
    }
    for (let tap = 0; tap < tapCount; tap += 1) bank[phase * tapCount + tap] /= sum;
  }
  return bank;
}

export function toPcm16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  return Math.round(clamped < 0 ? clamped * 32768 : clamped * 32767);
}

export class Downsampler {
  readonly up: number;
  readonly down: number;
  readonly tapCount: number;
  private readonly bank: Float32Array;
  private readonly history: Float32Array;
  private writeIndex = 0;
  private offset = 0; // Whole-number position, so the output rate cannot drift.
  private frame: Int16Array;
  private frameFill = 0;
  private readonly onFrame: (frame: Int16Array) => void;
  private readonly frameSamples: number;

  // onFrame receives each finished frame as an Int16Array that it may keep.
  constructor(inputRate: number, onFrame: (frame: Int16Array) => void, frameSamples = FRAME_SAMPLES) {
    this.onFrame = onFrame;
    this.frameSamples = frameSamples;
    if (!Number.isInteger(inputRate) || inputRate < OUTPUT_RATE) throw new Error(`The microphone's rate must be a whole number of Hz, at least ${OUTPUT_RATE}, not ${inputRate}.`);
    const divisor = greatestCommonDivisor(inputRate, OUTPUT_RATE);
    this.up = OUTPUT_RATE / divisor;
    this.down = inputRate / divisor;
    this.tapCount = Math.ceil((BLACKMAN_WIDTH * inputRate) / TRANSITION_HZ) | 1;
    this.bank = buildFilterBank(inputRate, this.up, this.tapCount);
    this.history = new Float32Array(this.tapCount);
    this.frame = new Int16Array(frameSamples);
  }

  push(samples: ArrayLike<number>): void {
    for (let i = 0; i < samples.length; i += 1) {
      this.history[this.writeIndex] = samples[i];
      while (this.offset < this.up) {
        this.emit(this.offset);
        this.offset += this.down;
      }
      this.offset -= this.up;
      this.writeIndex = (this.writeIndex + 1) % this.tapCount;
    }
  }

  private emit(offset: number): void {
    const phase = this.up - 1 - offset;
    const start = phase * this.tapCount;
    let value = 0;
    let read = this.writeIndex;
    for (let tap = 0; tap < this.tapCount; tap += 1) {
      value += this.history[read] * this.bank[start + tap];
      read = read === 0 ? this.tapCount - 1 : read - 1;
    }
    this.frame[this.frameFill] = toPcm16(value);
    this.frameFill += 1;
    if (this.frameFill === this.frameSamples) {
      this.onFrame(this.frame);
      this.frame = new Int16Array(this.frameSamples);
      this.frameFill = 0;
    }
  }
}

// One expo-audio stream buffer (useAudioStream's onBuffer) as mono float samples: float32 or int16
// little-endian, channels interleaved, averaged as the extension's mixToMono averages a tab's channels.
export function monoFromBuffer(data: ArrayBuffer, channels: number, encoding: 'float32' | 'int16'): Float32Array {
  const view = new DataView(data);
  const bytes = encoding === 'float32' ? 4 : 2;
  const count = Math.floor(data.byteLength / bytes / channels);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let c = 0; c < channels; c += 1) {
      const at = (i * channels + c) * bytes;
      sum += encoding === 'float32' ? view.getFloat32(at, true) : view.getInt16(at, true) / 32768;
    }
    out[i] = sum / channels;
  }
  return out;
}

// A frame's bytes as the API reads them: 16-bit little-endian whatever the phone's own byte order.
export function frameBytes(frame: Int16Array): ArrayBuffer {
  const out = new ArrayBuffer(frame.length * 2);
  const view = new DataView(out);
  for (let i = 0; i < frame.length; i += 1) view.setInt16(i * 2, frame[i], true);
  return out;
}
