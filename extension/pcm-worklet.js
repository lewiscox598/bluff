// AudioWorklet. Turns the tab's audio into 16 kHz mono PCM16 frames for the proxy.
// The node has no audio outputs, so nothing here can reach what the user hears.
// The classes and functions are exported so they can be tested in Node.

export const OUTPUT_RATE = 16000;
export const FRAME_SAMPLES = 1600; // 100 ms, or 3,200 bytes.

// The low-pass filter passes speech up to about 6.5 kHz and is fully down by 8 kHz,
// where anything higher would otherwise alias back into the speech band.
const CUTOFF_HZ = 7250;
const TRANSITION_HZ = 1500;
const BLACKMAN_WIDTH = 5.5;

function greatestCommonDivisor(a, b) {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

// One set of filter weights for each position an output sample can fall between input samples.
function buildFilterBank(inputRate, up, tapCount) {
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
    for (let tap = 0; tap < tapCount; tap += 1) {
      bank[phase * tapCount + tap] /= sum;
    }
  }
  return bank;
}

export function toPcm16(sample) {
  const clamped = Math.max(-1, Math.min(1, sample));
  return Math.round(clamped < 0 ? clamped * 32768 : clamped * 32767);
}

// Averages all channels into `output` and returns it. An empty input gives nothing to send.
export function mixToMono(channels, output) {
  output.fill(0);
  for (const channel of channels) {
    for (let i = 0; i < output.length; i += 1) output[i] += channel[i];
  }
  for (let i = 0; i < output.length; i += 1) output[i] /= channels.length;
  return output;
}

export class Downsampler {
  // onFrame receives each finished frame as an Int16Array that it may keep.
  constructor(inputRate, onFrame, frameSamples = FRAME_SAMPLES) {
    const divisor = greatestCommonDivisor(inputRate, OUTPUT_RATE);
    this.up = OUTPUT_RATE / divisor;
    this.down = inputRate / divisor;
    this.tapCount = Math.ceil((BLACKMAN_WIDTH * inputRate) / TRANSITION_HZ) | 1;
    this.bank = buildFilterBank(inputRate, this.up, this.tapCount);
    this.history = new Float32Array(this.tapCount);
    this.writeIndex = 0;
    this.offset = 0; // Whole-number position, so the output rate cannot drift.

    this.onFrame = onFrame;
    this.frameSamples = frameSamples;
    this.frame = new Int16Array(frameSamples);
    this.frameFill = 0;
  }

  push(samples) {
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

  emit(offset) {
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

// AudioWorkletProcessor only exists inside the audio thread, not in Node.
if (typeof registerProcessor === 'function') {
  class PcmWorklet extends AudioWorkletProcessor {
    constructor() {
      super();
      this.mono = new Float32Array(128);
      this.downsampler = new Downsampler(sampleRate, (frame) => {
        this.port.postMessage(frame.buffer, [frame.buffer]);
      });
    }

    process([channels]) {
      if (channels.length > 0) {
        if (this.mono.length !== channels[0].length) this.mono = new Float32Array(channels[0].length);
        this.downsampler.push(mixToMono(channels, this.mono));
      }
      return true;
    }
  }

  registerProcessor('pcm-worklet', PcmWorklet);
}
