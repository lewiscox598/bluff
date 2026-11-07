// Silent test of the downsampler on generated samples. Nothing here touches audio hardware.
// Run with: npm test

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Downsampler, FRAME_SAMPLES, OUTPUT_RATE, mixToMono, toPcm16 } from '../extension/pcm-worklet.js';

const AMPLITUDE = 0.5;
const SECONDS = 4;
const RATES = [44100, 48000];

function run(inputRate, signal, seconds = SECONDS, blockSize = 128) {
  const frames = [];
  const downsampler = new Downsampler(inputRate, (frame) => frames.push(frame));
  const total = Math.round(inputRate * seconds);
  const block = new Float32Array(blockSize);
  for (let start = 0; start < total; start += blockSize) {
    const size = Math.min(blockSize, total - start);
    const view = size === blockSize ? block : block.subarray(0, size);
    for (let i = 0; i < size; i += 1) view[i] = signal((start + i) / inputRate);
    downsampler.push(view);
  }
  return frames;
}

function flatten(frames) {
  const samples = new Float64Array(frames.length * FRAME_SAMPLES);
  frames.forEach((frame, i) => {
    for (let j = 0; j < frame.length; j += 1) samples[i * FRAME_SAMPLES + j] = frame[j] / 32768;
  });
  return samples;
}

const tone = (hz) => (t) => AMPLITUDE * Math.sin(2 * Math.PI * hz * t);

// Skips the opening half second, where the filter is still filling.
function steady(samples) {
  return samples.subarray(OUTPUT_RATE / 2);
}

function rms(samples) {
  return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
}

function decibels(value) {
  return 20 * Math.log10(value);
}

// Level of one frequency in the output, measured against a sine of the same amplitude.
function levelAt(samples, hz) {
  let real = 0;
  let imaginary = 0;
  samples.forEach((v, i) => {
    real += v * Math.cos((2 * Math.PI * hz * i) / OUTPUT_RATE);
    imaginary += v * Math.sin((2 * Math.PI * hz * i) / OUTPUT_RATE);
  });
  return (2 * Math.sqrt(real * real + imaginary * imaginary)) / samples.length;
}

for (const rate of RATES) {
  test(`${rate} Hz: output length is exact`, () => {
    for (const seconds of [1, 10, 60]) {
      const frames = run(rate, () => 0, seconds);
      const expected = Math.floor((seconds * OUTPUT_RATE) / FRAME_SAMPLES);
      console.log(`  ${rate} Hz, ${seconds} s: ${frames.length} frames, expected ${expected}`);
      assert.equal(frames.length, expected);
    }
  });

  test(`${rate} Hz: 440 Hz tone is preserved`, () => {
    const output = steady(flatten(run(rate, tone(440))));
    const gain = decibels(levelAt(output, 440) / AMPLITUDE);
    const purity = decibels(Math.sqrt(Math.max(rms(output) ** 2 - (levelAt(output, 440) ** 2) / 2, 1e-20)) / rms(output));
    console.log(`  ${rate} Hz: 440 Hz gain ${gain.toFixed(3)} dB, everything else ${purity.toFixed(1)} dB`);
    assert.ok(Math.abs(gain) < 0.1);
    assert.ok(purity < -60);
  });

  test(`${rate} Hz: a 5 kHz tone stays clean`, () => {
    const output = steady(flatten(run(rate, tone(5000))));
    const purity = decibels(Math.sqrt(Math.max(rms(output) ** 2 - (levelAt(output, 5000) ** 2) / 2, 1e-20)) / rms(output));
    console.log(`  ${rate} Hz: 5 kHz tone, everything else ${purity.toFixed(1)} dB`);
    assert.ok(purity < -60);
  });

  test(`${rate} Hz: frequency response`, () => {
    for (const hz of [100, 1000, 3000, 5000, 6000, 6500, 7000, 7500, 8000, 8500, 9000, 10000, 12000, 15000, 20000]) {
      const output = steady(flatten(run(rate, tone(hz))));
      const level = decibels(rms(output) / (AMPLITUDE / Math.SQRT2));
      console.log(`  ${rate} Hz input, ${hz} Hz tone: ${level.toFixed(1)} dB`);
      if (hz <= 6000) assert.ok(Math.abs(level) < 0.5, `${hz} Hz should pass`);
      if (hz >= 8500) assert.ok(level < -60, `${hz} Hz should be strongly attenuated`);
    }
  });

  test(`${rate} Hz: block size does not change the output`, () => {
    const signal = (t) => tone(440)(t) + tone(3000)(t) * 0.5;
    const small = flatten(run(rate, signal, 1, 128));
    const large = flatten(run(rate, signal, 1, 2048));
    assert.deepEqual(small, large);
  });
}

test('conversion to 16-bit clamps and spans the full range', () => {
  assert.equal(toPcm16(0), 0);
  assert.equal(toPcm16(1), 32767);
  assert.equal(toPcm16(-1), -32768);
  assert.equal(toPcm16(3), 32767);
  assert.equal(toPcm16(-3), -32768);
  assert.equal(toPcm16(0.5), 16384);
});

test('a loud tone clips cleanly, without wrapping around', () => {
  const output = flatten(run(48000, (t) => 3 * Math.sin(2 * Math.PI * 440 * t)));
  const peak = output.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  console.log(`  peak after clamp ${peak.toFixed(4)}`);
  assert.ok(peak <= 1);
});

test('stereo mixes to the average of its channels', () => {
  const left = Float32Array.from([1, 0.5, -1, 0]);
  const right = Float32Array.from([1, -0.5, 0, 0]);
  const mono = mixToMono([left, right], new Float32Array(4));
  assert.deepEqual(Array.from(mono), [1, 0, -0.5, 0]);
  assert.deepEqual(Array.from(mixToMono([left], new Float32Array(4))), [1, 0.5, -1, 0]);
});
