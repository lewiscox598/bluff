// Usage metering and the limits on listening (plan task 6; security item 8, abuse and cost).
//
// Usage is the seconds of audio actually sent to Scribe, worked out from bytes at 32,000 bytes a second
// (16 kHz, mono, 16-bit), not from how long the socket was open. It is stored per user per period in the
// `usage` table. The period is the user's Stripe billing period when they have one (its start date, UTC;
// plan task 8), and otherwise the calendar month in UTC.
export const BYTES_PER_SECOND = 32000;

// Time with no sound is not counted (decided 2026-11-17, option A of the silence design note). A 100 ms
// frame is audible when its peak level (0 to 1, peakOf in session.js) is at least SILENCE_PEAK, and the
// meter keeps counting for HANGOVER_SECONDS of audio after the last audible frame, so pauses between
// sentences still count. A muted or paused tab has peak 0. Starting values: the per-second log lines
// "frames=10 bytes=32000 peak=…" in session.js showed speech peaks of about 0.5 to 0.73 on the hosted API;
// tune these from the "metered N s of M s streamed" line each session logs at close. Frames still go to
// Scribe unchanged; only the count towards the cap skips silence. This measures sound, not speech: music
// counts.
export const SILENCE_PEAK = 0.01;
export const HANGOVER_SECONDS = 3;

export const DEFAULT_LIMITS = {
  capSeconds: 72000, // 20 hours a month (decision 1); listening stops at the cap.
  maxSessions: 15, // Open Scribe sessions at once: ElevenLabs Creator's concurrency limit.
  maxSessionSeconds: 10800, // 3 hours in one session.
  checkIntervalMs: 60 * 1000, // Usage is written, and entitlement and the cap re-read, this often.
};

// The first day of the UTC calendar month holding `ms`, as the `usage.period_start` date 'YYYY-MM-01'.
export function periodStart(ms) {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

// Counts one session's forwarded audible bytes (see SILENCE_PEAK) and writes them to `usage` as whole
// seconds through add(userId,
// period, seconds), which adds to the stored row. A periodic flush writes whole seconds and keeps the
// remainder; the final flush rounds the remainder up, so a short session still counts. Flushes run one
// after another, and the bytes leave the count before the write starts, so nothing is written twice. If a
// write fails, its bytes go back into the count for the next flush.
// period(): the usage period to write to now; by default the UTC calendar month (see periodStart).
export function createMeter({ userId, add, now = Date.now, period = () => periodStart(now()), hangoverSeconds = HANGOVER_SECONDS }) {
  let pending = 0;
  let chain = Promise.resolve();
  let streamed = 0; // every byte forwarded, for the close log
  let metered = 0; // the bytes counted towards the cap
  let quietBytes = Infinity; // audio since the last audible frame; a session starts as if long silent
  const hangoverBytes = hangoverSeconds * BYTES_PER_SECOND;

  const write = async (final) => {
    const seconds = final ? Math.ceil(pending / BYTES_PER_SECOND) : Math.floor(pending / BYTES_PER_SECOND);
    if (seconds === 0) return 0;
    const bytes = Math.min(pending, seconds * BYTES_PER_SECOND);
    pending -= bytes;
    try {
      await add(userId, period(), seconds);
    } catch (error) {
      pending += bytes;
      throw error;
    }
    return seconds;
  };

  return {
    // audible: the frame's peak reached SILENCE_PEAK. A silent frame still counts within the hangover.
    count(bytes, audible = true) {
      streamed += bytes;
      quietBytes = audible ? 0 : quietBytes + bytes;
      if (quietBytes > hangoverBytes) return;
      pending += bytes;
      metered += bytes;
    },
    // Whole seconds counted and streamed in this session, for the close log (counts only).
    get totals() { return { meteredSeconds: Math.ceil(metered / BYTES_PER_SECOND), streamedSeconds: Math.ceil(streamed / BYTES_PER_SECOND) }; },
    // Seconds counted but not yet written.
    get pendingSeconds() { return pending / BYTES_PER_SECOND; },
    // Resolves with the seconds written; rejects if the write failed.
    flush({ final = false } = {}) {
      const result = chain.then(() => write(final));
      chain = result.catch(() => {});
      return result;
    },
  };
}

// Open Scribe sessions across all accounts, at most `max` at once. One counter per API process, which is
// right for one instance.
export function createSessionCounter(max) {
  let open = 0;
  return {
    tryOpen() {
      if (open >= max) return false;
      open += 1;
      return true;
    },
    release() { open = Math.max(0, open - 1); },
    get open() { return open; },
  };
}
