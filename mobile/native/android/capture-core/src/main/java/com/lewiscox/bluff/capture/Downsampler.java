// The Android capture's resampler (task P4-15): mobile/src/pcm.ts (itself extension/pcm-worklet.js) ported line
// for line, as the iPhone's Downsampler.swift is, so the API receives the same 16 kHz mono PCM16 frames of 1,600
// samples (100 ms, 3,200 bytes) from captured playback as from a tab. Weights and history are float, each output
// summed as double, exactly as the TypeScript does; DownsamplerTest compares the bytes with frames src/pcm.ts
// made. All memory is allocated up front. Plain Java, so it is tested on the JVM with no Android SDK.
package com.lewiscox.bluff.capture;

public final class Downsampler {
    public static final int OUTPUT_RATE = 16000;
    public static final int FRAME_SAMPLES = 1600;
    private static final double CUTOFF_HZ = 7250;
    private static final double TRANSITION_HZ = 1500;
    private static final double BLACKMAN_WIDTH = 5.5;

    public interface FrameSink { void frame(short[] frame); }

    public final int up;
    public final int down;
    public final int tapCount;
    private final float[] bank;
    private final float[] history;
    private int writeIndex = 0;
    private int offset = 0;
    private short[] frame;
    private int frameFill = 0;
    private final FrameSink onFrame;

    private static int gcd(int a, int b) { return b == 0 ? a : gcd(b, a % b); }

    // JavaScript's Math.round, which rounds halves up.
    static double jsRound(double x) { return Math.floor(x + 0.5); }

    public static short toPcm16(double sample) {
        double clamped = Math.max(-1, Math.min(1, sample));
        return (short) jsRound(clamped < 0 ? clamped * 32768 : clamped * 32767);
    }

    // onFrame receives each finished frame; the array is the caller's to keep.
    public Downsampler(int inputRate, FrameSink onFrame) { this(inputRate, FRAME_SAMPLES, onFrame); }

    public Downsampler(int inputRate, int frameSamples, FrameSink onFrame) {
        if (inputRate < OUTPUT_RATE || inputRate > 384_000) throw new IllegalArgumentException("The capture's rate must be at least " + OUTPUT_RATE + " Hz, not " + inputRate);
        this.onFrame = onFrame;
        int divisor = gcd(inputRate, OUTPUT_RATE);
        up = OUTPUT_RATE / divisor;
        down = inputRate / divisor;
        tapCount = ((int) Math.ceil(BLACKMAN_WIDTH * inputRate / TRANSITION_HZ)) | 1;
        bank = new float[up * tapCount];
        history = new float[tapCount];
        frame = new short[frameSamples];
        double centre = (tapCount - 1) / 2.0;
        double cutoff = CUTOFF_HZ / inputRate;
        for (int phase = 0; phase < up; phase += 1) {
            double sum = 0;
            for (int tap = 0; tap < tapCount; tap += 1) {
                double distance = centre - tap + (double) phase / up;
                double position = distance / (centre + 1);
                double sinc = distance == 0 ? 1 : Math.sin(2 * Math.PI * cutoff * distance) / (2 * Math.PI * cutoff * distance);
                double window = Math.abs(position) >= 1 ? 0 : 0.42 + 0.5 * Math.cos(Math.PI * position) + 0.08 * Math.cos(2 * Math.PI * position);
                double weight = sinc * window;
                bank[phase * tapCount + tap] = (float) weight;
                sum += weight;
            }
            for (int tap = 0; tap < tapCount; tap += 1) bank[phase * tapCount + tap] = (float) (bank[phase * tapCount + tap] / sum);
        }
    }

    public void push(float[] samples, int count) {
        for (int i = 0; i < count; i += 1) {
            history[writeIndex] = samples[i];
            while (offset < up) {
                emit(offset);
                offset += down;
            }
            offset -= up;
            writeIndex = (writeIndex + 1) % tapCount;
        }
    }

    private void emit(int offset) {
        int start = (up - 1 - offset) * tapCount;
        double value = 0;
        int read = writeIndex;
        for (int tap = 0; tap < tapCount; tap += 1) {
            value += (double) history[read] * (double) bank[start + tap];
            read = read == 0 ? tapCount - 1 : read - 1;
        }
        frame[frameFill] = toPcm16(value);
        frameFill += 1;
        if (frameFill == frame.length) {
            onFrame.frame(frame);
            frame = new short[frame.length];
            frameFill = 0;
        }
    }

    public int bufferBytes() { return bank.length * 4 + history.length * 4 + frame.length * 2; }

    // A frame as the API reads it: 16-bit little-endian.
    public static byte[] frameBytes(short[] frame) {
        byte[] out = new byte[frame.length * 2];
        for (int i = 0; i < frame.length; i += 1) {
            out[i * 2] = (byte) (frame[i] & 0xff);
            out[i * 2 + 1] = (byte) ((frame[i] >> 8) & 0xff);
        }
        return out;
    }

    // AudioRecord's ENCODING_PCM_16BIT bytes (little-endian, channels interleaved) as mono floats, averaged as the
    // extension's mixToMono averages. out must hold count / (2 * channels) samples; returns how many it wrote.
    public static int monoFromPcm16(byte[] bytes, int count, int channels, float[] out) {
        int frames = count / 2 / channels;
        for (int i = 0; i < frames; i += 1) {
            double sum = 0;
            for (int c = 0; c < channels; c += 1) {
                int at = (i * channels + c) * 2;
                sum += (short) ((bytes[at] & 0xff) | (bytes[at + 1] << 8)) / 32768.0;
            }
            out[i] = (float) (sum / channels);
        }
        return frames;
    }
}
