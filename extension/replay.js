// Replaying a flagged quote in the page's video (task P3-12a, design 11-page-b.html). A classic script for
// the content script; it sets globalThis.BluffReplay. Tested in Node against a fake video element by
// proxy/extension-panel.test.js.
//
// Rule: Bluff only seeks, plays and pauses. It never reads or changes the video's muted state or volume.
(() => {
  // Seconds of lead-in before the quote's first word, so the replay does not start mid-word.
  const LEAD_SECONDS = 0.3;
  // Samples of the video's clock kept for mapping flag times. One a second plus every play, pause, seek
  // and rate change: a three-hour session stays well under this.
  const MAX_SAMPLES = 20000;

  // The video's clock over wall time, so a moment of captured audio (a wall time) can be turned into the
  // video's own time. Each sample: { wall, time, paused, rate, src }.
  function createTimeline({ maxSamples = MAX_SAMPLES } = {}) {
    const samples = [];
    return {
      record(sample) {
        samples.push(sample);
        if (samples.length > maxSamples) samples.splice(0, samples.length - maxSamples);
      },
      // The video's time at a wall time, or null if there is no sample before it.
      at(wall) {
        let s = null;
        for (let i = samples.length - 1; i >= 0; i -= 1) if (samples[i].wall <= wall) { s = samples[i]; break; }
        if (!s) return null;
        const time = s.paused ? s.time : s.time + ((wall - s.wall) / 1000) * s.rate;
        return { time, src: s.src };
      },
      get size() { return samples.length; },
    };
  }

  // The fullscreen rule: the B's host goes inside a fullscreen container, back to the page when full
  // screen ends, and hides (null) when the <video> element itself is full screen, as it draws no children.
  function hostParent(fullscreenElement, documentElement, isMedia) {
    if (!fullscreenElement) return documentElement;
    return isMedia(fullscreenElement) ? null : fullscreenElement;
  }

  // One replay session on one video: opened from the B or a Jump, it remembers where the viewer was, seeks
  // to the quote, plays, and pauses at the quote's end. tick() is called on every animation frame while a
  // replay runs. onEnd() is told when it paused at the end.
  function createReplay(video, { onEnd = () => {} } = {}) {
    let back = null; // { time, wasPaused } from before the first seek of this session
    let until = null; // the quote's end while replaying
    return {
      open({ start, end }) {
        if (back === null) back = { time: video.currentTime, wasPaused: video.paused };
        video.currentTime = Math.max(0, start - LEAD_SECONDS);
        until = end;
        const played = video.play();
        played?.catch?.(() => {});
      },
      tick() {
        if (until === null) return false;
        if (video.currentTime >= until) {
          until = null;
          video.pause();
          onEnd();
          return false;
        }
        return true; // still replaying
      },
      // Back to exactly where the viewer was, playing again if it was playing.
      backToWhereIWas() {
        if (back === null) return;
        until = null;
        video.currentTime = back.time;
        if (!back.wasPaused) video.play()?.catch?.(() => {});
        back = null;
      },
      // Carry on from wherever the replay is.
      keepWatching() {
        until = null;
        if (video.paused) video.play()?.catch?.(() => {});
        back = null;
      },
      // × or Esc: the video stays where it is.
      close() {
        until = null;
        back = null;
      },
      get backTime() { return back?.time ?? null; },
      get replaying() { return until !== null; },
    };
  }

  globalThis.BluffReplay = { LEAD_SECONDS, createTimeline, createReplay, hostParent };
})();
