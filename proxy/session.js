// One listening session, started only after api.js has accepted the connection (task P3-05).
// Relays the audio frames to ElevenLabs Scribe realtime, feeds ready and committed text to the fallacy
// analyser, sends flags back, and logs how the frames arrive. Audio is never written to disk, and sample
// data is never logged: only counts and a peak level. Keys are never logged.
//
// Logging: with showText off (production), no line holds transcript or quote text, only lengths, counts,
// fallacy names and timings. showText on is the Phase 2 debug logging, for local runs only.
import WebSocket from 'ws';
import { DEFAULT_RETRY_MS, MIN_INTERVAL_MS, analyse, createAnalyser } from './analyser.js';
import { createReadyText } from './stable-partials.js';
import { createScribeRelay } from './scribe-relay.js';
import { createLatencyLog } from './latency.js';
import { SILENCE_PEAK } from './limits.js';
import { createFlagTimes } from './flag-times.js';
import { decide } from './verifier.js';

const EXPECTED_BYTES_PER_SECOND = 32000; // 16 kHz, mono, 16-bit.
const SUMMARY_SECONDS = 60;

// https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
// VAD commits a segment after a pause, which suits continuous tab audio. The docs allow 0.192 to 3 s;
// 0.8 s commits at shorter pauses than the 1.5 s default (decision of 2026-11-08).
// include_timestamps adds word times to committed segments, which the latency log uses for speech end.
const VAD_SILENCE_SECONDS = 0.8;
export const SCRIBE_URL = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime'
  + `?model_id=scribe_v2_realtime&audio_format=pcm_16000&commit_strategy=vad&vad_silence_threshold_secs=${VAD_SILENCE_SECONDS}&include_timestamps=true`;

// Debug transcript logging is for local runs only; a production process refuses to start with it.
export function loggingMode(env) {
  const debug = env.BLUFF_DEBUG_TRANSCRIPTS === '1';
  if (debug && env.NODE_ENV === 'production') {
    throw new Error('BLUFF_DEBUG_TRANSCRIPTS is not allowed in production: logs must hold no transcript text.');
  }
  return { showText: debug };
}

// Largest absolute sample in a frame of 16-bit little-endian audio, from 0 to 1.
function peakOf(frame) {
  let peak = 0;
  for (let offset = 0; offset + 1 < frame.length; offset += 2) peak = Math.max(peak, Math.abs(frame.readInt16LE(offset)));
  return peak / 32768;
}

function summaryLine(id, summary, label) {
  const elapsed = (performance.now() - summary.startedAt) / 1000;
  return `[${id}] summary (${label}, ${elapsed.toFixed(1)} s): expected ${EXPECTED_BYTES_PER_SECOND} bytes/s, `
    + `actual ${Math.round(summary.bytes / elapsed)}, min ${Math.min(...summary.seconds)}, max ${Math.max(...summary.seconds)}, `
    + `longest gap ${summary.longestGapMs.toFixed(1)} ms, peak ${summary.peak.toFixed(4)}`;
}

// settings: { intervalMs, retryAfterMs, holdMs, showText, apiKey }. Near-miss logging (quotes) follows showText.
// onForwarded(bytes, audible) is told of each frame sent to Scribe, for usage metering (api.js, plan task 6):
// audible is whether the frame's peak reached SILENCE_PEAK, so time with no sound is not counted.
// relay and run can be replaced in tests, so no real Scribe or Claude call is made.
// verify(flag, context): the second stage (verifier.js, task P3-13d), bound to this account, or null (off).
// floor: the first stage's confidence floor (verifier.js verifierSettings).
export function startSession(client, id, {
  write = console.log, settings = {}, relay = createScribeRelay, run = analyse, onForwarded = () => {}, verify = null, floor, prompt, names,
  outliner: makeOutliner = null,
} = {}) {
  const { intervalMs = MIN_INTERVAL_MS, retryAfterMs = DEFAULT_RETRY_MS, holdMs = 0, showText = false, apiKey } = settings;
  const log = (text) => write(`${new Date().toISOString()} [${id}] ${text}`);
  const text = (value) => (showText ? value : `${value.length} chars`);
  const latency = createLatencyLog({ log, showText });
  const sendText = (message) => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(message)); };
  // Where each quote is in the audio, for replay in the video (task P3-12-pre). Times only, no text kept.
  const flagTimes = createFlagTimes({ send: sendText });

  // Flags are sent to the extension as JSON text, alongside the binary audio frames. Each carries an id,
  // so the extension can report back when it rendered, and remove it if the analyser retracts it.
  // The argument map's outliner (task P4-22d), only with BLUFF_MAP on: sends outlines; keeps no words.
  const outliner = makeOutliner ? makeOutliner({ send: sendText, log }) : null;
  const analyser = createAnalyser({
    onFlags: (flags, { callStart, callEnd }) => {
      flags.forEach((flag) => log(showText ? `flag: ${JSON.stringify(flag)}` : `flag ${flag.id}: ${flag.fallacy}, confidence ${flag.confidence}`));
      if (client.readyState !== WebSocket.OPEN) return;
      client.send(JSON.stringify({ type: 'flags', flags: flagTimes.attach(flags) }));
      const flagSent = Date.now();
      flags.forEach((flag) => latency.flagSent(flag, { callStart, callEnd, flagSent }));
    },
    onRetract: (flag) => {
      latency.retracted(flag.id);
      flagTimes.forget(flag.id);
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: 'retract', id: flag.id }));
    },
    log,
    intervalMs,
    showText,
    run: (input, options) => run(input, { ...options, retryAfterMs, logNearMisses: showText, ...(prompt ? { prompt } : {}), ...(names ? { names } : {}) }),
    ...(floor === undefined ? {} : { floor }),
    check: verify ? async (flag, context) => decide(flag, await verify(flag, context)) : null,
  });

  let readyText = '';
  const readiness = createReadyText({ holdMs });
  const scribe = relay({
    url: SCRIBE_URL,
    apiKey,
    client,
    log,
    onSent: (bytes, frame) => onForwarded(bytes, frame ? peakOf(frame) >= SILENCE_PEAK : true),
    onPartial: (partial) => {
      log(`partial: ${text(partial)}`);
      latency.partial(partial);
      // Ready as soon as a sentence ends in . ? or ! in the latest partial (task P2-07c). Scribe may
      // still revise it; the analyser retracts a flag whose quote later disappears.
      const ready = readiness.update(partial);
      if (ready !== readyText) { log(`ready: ${text(ready)}`); latency.stable(ready); }
      readyText = ready;
      analyser.setPartial(ready, partial);
    },
    onCommitted: (committed) => {
      log(`committed: ${text(committed)}`);
      outliner?.add(committed);
      latency.committed(committed);
      readyText = '';
      readiness.reset();
      analyser.addCommitted(committed);
    },
    onWords: (all, offsetSeconds) => {
      const words = all.filter((w) => w.type === 'word');
      if (words.length) log(`word times: ${words.length} words, ${(words[0].start + offsetSeconds).toFixed(2)} to ${(words.at(-1).end + offsetSeconds).toFixed(2)} s of audio`);
      latency.words(all, offsetSeconds);
      flagTimes.words(all, offsetSeconds);
    },
  });

  // Frame statistics: one line per second and a summary per minute.
  let received = 0;
  let second = { frames: 0, bytes: 0, peak: 0 };
  const fresh = () => ({ seconds: [], bytes: 0, peak: 0, longestGapMs: 0, startedAt: performance.now() });
  let summary = fresh();
  let lastFrameAt = 0;
  let timer = null;
  const closeSecond = () => {
    write(`[${id}] frames=${second.frames} bytes=${second.bytes} peak=${second.peak.toFixed(4)}`);
    summary.seconds.push(second.bytes);
    second = { frames: 0, bytes: 0, peak: 0 };
    if (summary.seconds.length === SUMMARY_SECONDS) {
      write(summaryLine(id, summary, `${SUMMARY_SECONDS}-second`));
      summary = fresh();
    }
  };

  return {
    onAudio(frame) {
      latency.frameReceived(received, Date.now());
      received += 1;
      const now = performance.now();
      // The clock starts at the first frame, so connecting does not count as a gap.
      if (timer === null) { summary.startedAt = now; timer = setInterval(closeSecond, 1000); } else {
        summary.longestGapMs = Math.max(summary.longestGapMs, now - lastFrameAt);
      }
      lastFrameAt = now;
      const peak = peakOf(frame);
      second.frames += 1;
      second.bytes += frame.length;
      second.peak = Math.max(second.peak, peak);
      summary.bytes += frame.length;
      summary.peak = Math.max(summary.peak, peak);
      scribe.push(frame);
    },
    // Text from the extension carries timings: when each audio frame was sent, and when each flag
    // was received and rendered in the page.
    onText(message) {
      if (message.type === 'frame') latency.frameSent(message.n, message.at);
      if (message.type === 'rendered') latency.rendered(message.id, message.receivedAt, message.renderedAt);
    },
    close() {
      scribe.close();
      clearInterval(timer);
      if (summary.seconds.length) write(summaryLine(id, summary, 'final part'));
      analyser.close();
      outliner?.close();
      latency.close();
      log(flagTimes.summary());
      write(`[${id}] Disconnected`);
    },
  };
}
