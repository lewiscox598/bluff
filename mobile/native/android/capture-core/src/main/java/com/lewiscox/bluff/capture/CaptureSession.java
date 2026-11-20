// One capture's listening connection on Android (task P4-15), as mobile/src/connection.ts and the iPhone's
// CaptureSession.swift run one: the token first; audio only once the API answers {type:'ready'} with the phone
// notice already recorded (accepted in the app, never here); each 100 ms frame as 3,200 bytes, then
// {type:'frame', n, at}; flags and retractions passed on. Audio before ready is dropped, not queued. The socket
// is an interface (OkHttp's in the app, a stand-in in the tests). No transcript, token or quote is logged.
package com.lewiscox.bluff.capture;

import java.util.Map;

public final class CaptureSession {
    public interface Socket {
        void open(Listener listener);
        void sendText(String text);
        void sendBytes(byte[] bytes);
        void close(int code);
    }

    public interface Listener {
        void opened();
        void text(String text);
        void closed(int code, String reason);
    }

    public interface Events {
        default void flags(String message) {}
        default void retract(long id) {}
        default void ended(String status) {}
    }

    public interface Clock { long millis(); }

    public enum State { IDLE, CONNECTING, STREAMING, ENDED }

    private final Socket socket;
    private String token;
    private final Clock clock;
    private final Events events;
    private Downsampler downsampler;
    private int rate = 0;
    private float[] mono = new float[0];
    private State state = State.IDLE;
    private int framesSent = 0;

    public CaptureSession(Socket socket, String token, Clock clock, Events events) {
        this.socket = socket; this.token = token; this.clock = clock; this.events = events;
    }

    public State state() { return state; }
    public int framesSent() { return framesSent; }

    public void start() {
        if (state != State.IDLE) return;
        state = State.CONNECTING;
        socket.open(new Listener() {
            public void opened() {
                if (token == null) return;
                String t = token;
                token = null; // held only until it is sent
                socket.sendText("{\"token\":" + Json.quote(t) + ",\"type\":\"auth\"}");
            }
            public void text(String text) { received(text); }
            public void closed(int code, String reason) {
                end(code == 1000 ? "stopped" : "token expired".equals(reason) ? "closed-" + code + "-expired" : "closed-" + code, false);
            }
        });
    }

    public void stop() { end("stopped", true); }

    // AudioRecord's bytes: 16-bit little-endian, channels interleaved, at the rate the record was made with.
    public void pushPcm16(byte[] bytes, int count, int channels, int sampleRate) {
        if (state != State.STREAMING && state != State.CONNECTING) return;
        if (downsampler == null || sampleRate != rate) {
            rate = sampleRate;
            try {
                downsampler = new Downsampler(sampleRate, this::sendFrame);
            } catch (IllegalArgumentException e) {
                end("bad-audio", true);
                return;
            }
        }
        int frames = count / 2 / channels;
        if (mono.length < frames) mono = new float[frames];
        int n = Downsampler.monoFromPcm16(bytes, count, channels, mono);
        downsampler.push(mono, n);
    }

    private void sendFrame(short[] frame) {
        if (state != State.STREAMING) return;
        socket.sendBytes(Downsampler.frameBytes(frame));
        socket.sendText("{\"at\":" + clock.millis() + ",\"n\":" + framesSent + ",\"type\":\"frame\"}");
        framesSent += 1;
    }

    private void received(String text) {
        Object parsed;
        try { parsed = Json.parse(text); } catch (IllegalArgumentException e) { return; }
        if (!(parsed instanceof Map)) return;
        Map<?, ?> message = (Map<?, ?>) parsed;
        Object type = message.get("type");
        if ("ready".equals(type)) {
            Object consent = message.get("consent");
            boolean recorded = consent instanceof Map && Boolean.TRUE.equals(((Map<?, ?>) consent).get("recorded"));
            if (recorded) { if (state == State.CONNECTING) state = State.STREAMING; }
            else end("consent-needed", true);
        } else if ("flags".equals(type) && message.get("flags") instanceof java.util.List) {
            events.flags(text);
        } else if ("retract".equals(type) && message.get("id") instanceof Number) {
            events.retract(((Number) message.get("id")).longValue());
        }
    }

    private void end(String status, boolean close) {
        if (state == State.ENDED) return;
        state = State.ENDED;
        token = null;
        downsampler = null;
        if (close) socket.close(1000);
        events.ended(status);
    }
}
