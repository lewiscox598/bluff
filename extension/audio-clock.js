// When each moment of the captured audio was sent (task P3-12a). The API gives a flag's start and end in
// audio seconds since capture started (proxy/flag-times.js): frame n holds audio from n * 0.1 s to
// (n + 1) * 0.1 s, and the offscreen document notes the wall time it sent each frame. This turns audio
// seconds into wall times, which the page then turns into the video's own time (replay.js).
export const FRAME_SECONDS = 0.1;
const KEEP_EVERY = 10; // one mark a second

export function createAudioClock() {
  const marks = []; // [frame, wall] for every KEEP_EVERY-th frame sent
  return {
    // Frame n finished and was sent at wall time `at`.
    sent(n, at) {
      if (n % KEEP_EVERY === 0) marks.push([n, at]);
    },
    // The wall time when the audio at `seconds` was playing in the tab, or null before any frame. The
    // worklet makes a frame every FRAME_SECONDS of real audio, so it counts on from the last mark at or
    // before that moment; a frame is sent when it ends, so its audio started FRAME_SECONDS earlier.
    wallAt(seconds) {
      if (!marks.length) return null;
      const frame = seconds / FRAME_SECONDS;
      let mark = marks[0];
      for (const m of marks) if (m[0] <= frame) mark = m;
      return Math.round(mark[1] + (frame - mark[0] - 1) * FRAME_SECONDS * 1000);
    },
    // Seconds since the first frame was sent, for "since you started".
    sinceStart(now) {
      return marks.length ? Math.max(0, (now - marks[0][1]) / 1000 + FRAME_SECONDS) : 0;
    },
  };
}
