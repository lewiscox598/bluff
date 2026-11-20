// The Android capture's native audio path (task P4-15), in JUnit 4: the same 16 kHz PCM16 bytes as
// mobile/src/pcm.ts (the fixtures the iPhone tests use), AudioRecord's bytes read to mono, 100 ms frames of
// 3,200 bytes, start and stop, no audio before ready, the consent rule, and a memory budget.
// Gradle runs it once the Android SDK is in (`./gradlew :bluff-capture-core:test`); until then
// mobile/test/android-capture.test.ts runs it on the JDK with offline-junit/, a stand-in for JUnit's Test and
// Assert. The fixtures folder comes from the system property bluff.fixtures, or the iPhone tests' folder.
package com.lewiscox.bluff.capture;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import org.junit.Test;

public class CaptureCoreTest {
    static File fixtures() {
        String p = System.getProperty("bluff.fixtures");
        return new File(p != null ? p : "../../ios/BluffCaptureCore/Tests/BluffCaptureCoreTests/Fixtures");
    }

    static final class FakeSocket implements CaptureSession.Socket {
        CaptureSession.Listener listener;
        final List<String> texts = new ArrayList<>();
        final List<byte[]> bytes = new ArrayList<>();
        final List<Integer> closed = new ArrayList<>();
        int opened = 0;
        public void open(CaptureSession.Listener l) { listener = l; opened += 1; }
        public void sendText(String t) { texts.add(t); }
        public void sendBytes(byte[] b) { bytes.add(b); }
        public void close(int code) { closed.add(code); }
        void ready(boolean recorded) { listener.text("{\"type\":\"ready\",\"consent\":{\"version\":\"phone-draft-2026-11-18\",\"recorded\":" + recorded + "}}"); }
    }

    static final class Ends implements CaptureSession.Events {
        final List<String> ended = new ArrayList<>();
        final List<String> flags = new ArrayList<>();
        final List<Long> retracted = new ArrayList<>();
        public void ended(String s) { ended.add(s); }
        public void flags(String m) { flags.add(m); }
        public void retract(long id) { retracted.add(id); }
    }

    static byte[] tone(int rate, int channels, double seconds) {
        int frames = (int) (rate * seconds);
        ByteBuffer b = ByteBuffer.allocate(frames * channels * 2).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < frames; i += 1) for (int c = 0; c < channels; c += 1) b.putShort((short) (8000 * Math.sin(i / 9.0)));
        return b.array();
    }

    @Test
    public void sameBytesAsTheTypeScriptAt48And441kHzWhateverTheBufferSizes() throws Exception {
        for (int rate : new int[] {48000, 44100}) {
            byte[] raw = Files.readAllBytes(new File(fixtures(), "input-" + rate + ".f32").toPath());
            float[] input = new float[raw.length / 4];
            ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer().get(input);
            byte[] expected = Files.readAllBytes(new File(fixtures(), "frames-" + rate + ".pcm16").toPath());
            assertEquals(5 * 3200, expected.length);
            for (int chunk : new int[] {1, 128, 1024, input.length}) {
                java.io.ByteArrayOutputStream got = new java.io.ByteArrayOutputStream();
                Downsampler d = new Downsampler(rate, f -> got.write(Downsampler.frameBytes(f), 0, 3200));
                float[] part = new float[chunk];
                for (int i = 0; i < input.length; i += chunk) {
                    int n = Math.min(chunk, input.length - i);
                    System.arraycopy(input, i, part, 0, n);
                    d.push(part, n);
                }
                assertArrayEquals(rate + " Hz in chunks of " + chunk, expected, got.toByteArray());
            }
        }
    }

    @Test
    public void readsAudioRecordBytesToMonoAndMakesLittleEndianFrames() {
        float[] out = new float[2];
        byte[] stereo = {0x00, 0x40, 0x00, (byte) 0xc0, 0x00, 0x20, 0x00, 0x20}; // (0.5, -0.5), (0.25, 0.25)
        assertEquals(2, Downsampler.monoFromPcm16(stereo, stereo.length, 2, out));
        assertEquals(0f, out[0], 0f);
        assertEquals(0.25f, out[1], 0f);
        assertArrayEquals(new byte[] {0x02, 0x01, (byte) 0xfe, (byte) 0xff}, Downsampler.frameBytes(new short[] {0x0102, -2}));
        assertEquals(32767, Downsampler.toPcm16(1.5));
        assertEquals(-32768, Downsampler.toPcm16(-1.5));
    }

    @Test
    public void tokenFirstFramesOnlyAfterReadyThenStop() {
        FakeSocket socket = new FakeSocket();
        Ends ends = new Ends();
        CaptureSession s = new CaptureSession(socket, "t0k", () -> 1700000000123L, ends);
        s.start(); s.start();
        assertEquals(1, socket.opened);
        socket.listener.opened();
        assertEquals("{\"token\":\"t0k\",\"type\":\"auth\"}", socket.texts.get(0));
        byte[] second = tone(48000, 2, 1);
        s.pushPcm16(second, second.length, 2, 48000);
        assertTrue("nothing before ready, and nothing queued", socket.bytes.isEmpty());
        socket.ready(true);
        assertEquals(CaptureSession.State.STREAMING, s.state());
        s.pushPcm16(second, second.length, 2, 48000);
        assertTrue(socket.bytes.size() >= 9 && socket.bytes.size() <= 10);
        for (byte[] b : socket.bytes) assertEquals(3200, b.length);
        assertEquals("{\"at\":1700000000123,\"n\":" + (socket.bytes.size() - 1) + ",\"type\":\"frame\"}", socket.texts.get(socket.texts.size() - 1));
        int sent = socket.bytes.size();
        s.stop(); s.stop();
        assertEquals(List.of(1000), socket.closed);
        assertEquals(List.of("stopped"), ends.ended);
        s.pushPcm16(second, second.length, 2, 48000);
        assertEquals("nothing after stop", sent, socket.bytes.size());
    }

    @Test
    public void noRecordedConsentEndsWithoutAudioAndTheAPIClosingEnds() {
        FakeSocket socket = new FakeSocket();
        Ends ends = new Ends();
        CaptureSession s = new CaptureSession(socket, "t", () -> 0, ends);
        s.start(); socket.listener.opened(); socket.ready(false);
        byte[] b = tone(48000, 1, 1);
        s.pushPcm16(b, b.length, 1, 48000);
        assertEquals(List.of("consent-needed"), ends.ended);
        assertTrue(socket.bytes.isEmpty());
        for (String t : socket.texts) assertTrue("the notice is accepted in the app, never here", !t.contains("consent"));

        FakeSocket other = new FakeSocket();
        Ends otherEnds = new Ends();
        CaptureSession s2 = new CaptureSession(other, "t", () -> 0, otherEnds);
        s2.start(); other.listener.opened(); other.ready(true);
        other.listener.text("{\"type\":\"flags\",\"flags\":[{\"id\":3,\"quote\":\"q \\\"x\\\"\"}]}");
        other.listener.text("{\"type\":\"retract\",\"id\":3}");
        other.listener.text("not json");
        other.listener.text("{\"type\":\"flags\",\"flags\":\"no\"}");
        other.listener.closed(4401, "token expired");
        assertEquals(1, otherEnds.flags.size());
        assertEquals(List.of(3L), otherEnds.retracted);
        assertEquals(List.of("closed-4401-expired"), otherEnds.ended);
        assertTrue(other.closed.isEmpty());
    }

    @Test
    public void aRateChangeCarriesOnAndABadRateEnds() {
        FakeSocket socket = new FakeSocket();
        Ends ends = new Ends();
        CaptureSession s = new CaptureSession(socket, "t", () -> 0, ends);
        s.start(); socket.listener.opened(); socket.ready(true);
        byte[] a = tone(48000, 1, 1), b = tone(44100, 1, 1), c = tone(8000, 1, 1);
        s.pushPcm16(a, a.length, 1, 48000);
        s.pushPcm16(b, b.length, 1, 44100);
        assertTrue(socket.bytes.size() >= 19);
        s.pushPcm16(c, c.length, 1, 8000);
        assertEquals(List.of("bad-audio"), ends.ended);
    }

    // Memory: three minutes of 48 kHz stereo must not grow the heap by more than 4 MB once collected, and the
    // resampler's own buffers stay under 256 KB.
    @Test
    public void memoryBudget() {
        for (int rate : new int[] {44100, 48000}) assertTrue(rate + " Hz", new Downsampler(rate, f -> {}).bufferBytes() < 256 * 1024);
        CaptureSession.Socket counting = new CaptureSession.Socket() {
            CaptureSession.Listener l;
            public void open(CaptureSession.Listener l) { this.l = l; l.opened(); l.text("{\"type\":\"ready\",\"consent\":{\"recorded\":true}}"); }
            public void sendText(String t) {}
            public void sendBytes(byte[] b) {}
            public void close(int code) {}
        };
        CaptureSession s = new CaptureSession(counting, "t", () -> 0, new CaptureSession.Events() {});
        s.start();
        byte[] buffer = tone(48000, 2, 0.02);
        for (int i = 0; i < 200; i += 1) s.pushPcm16(buffer, buffer.length, 2, 48000);
        Runtime r = Runtime.getRuntime();
        System.gc();
        long before = r.totalMemory() - r.freeMemory();
        for (int i = 0; i < 3 * 60 * 50; i += 1) s.pushPcm16(buffer, buffer.length, 2, 48000);
        System.gc();
        long grown = (r.totalMemory() - r.freeMemory()) - before;
        assertTrue("grew " + grown / 1024 + " KB", grown < 4 * 1024 * 1024);
        assertEquals(CaptureSession.State.STREAMING, s.state());
        assertTrue(s.framesSent() >= 1790);
    }
}
