// Relays one extension connection's audio to ElevenLabs Scribe realtime, and its transcripts back
// through callbacks.
//
// Reconnection (task P2-08a): the docs give no maximum session length, only a
// session_time_limit_exceeded error ("Maximum session time has been reached. Please start a new
// session", https://elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/event-reference).
// So when Scribe closes while the extension is still connected, a new session is opened and the
// audio carries on; the extension's socket is not touched. Frames that arrive meanwhile are held.
// The new session's first chunk carries previous_text, which the docs allow only on the first chunk
// and suggest for "Reconnection after a network error", best under 50 characters
// (https://elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/transcripts-and-commit-strategies).
// Text that was still a partial when the session ended is handed on as committed text, so flags
// from it are not retracted. A new session's word times start at 0 again, so the offset of its
// first frame in the whole stream is passed on with them. After MAX_FAILED_STARTS sessions in a row
// that close before starting, the extension's socket is closed as before.
// onSent(bytes, frame) is called for each frame actually sent to Scribe (usage metering, plan task 6); frames
// dropped while reconnecting are not counted.
import WebSocket from 'ws';

export const MAX_FAILED_STARTS = 3;
export const MAX_HELD_FRAMES = 300; // 30 s of audio. Older frames are dropped while reconnecting.
const FRAME_SECONDS = 0.1;
const PREVIOUS_TEXT_CHARS = 50;

export function createScribeRelay({
  url, apiKey, client, log, onPartial, onCommitted, onWords, onSessionStart = () => {}, onSent = () => {},
  openSocket = (u) => new WebSocket(u, { headers: { 'xi-api-key': apiKey } }),
}) {
  let upstream = null;
  let ready = false;
  let held = []; // { frame, index }
  let received = 0; // Frames received from the extension: the stream index of the next frame.
  let sessionStartFrame = 0; // Stream index of this session's first frame.
  let firstChunk = true;
  let lastText = ''; // The newest committed text, for previous_text.
  let partial = ''; // The current partial, handed on as committed text if the session ends.
  let failedStarts = 0;
  let sessions = 0;
  let closing = false;

  const send = ({ frame, index }) => {
    const message = { message_type: 'input_audio_chunk', audio_base_64: frame.toString('base64'), commit: false, sample_rate: 16000 };
    if (firstChunk) {
      sessionStartFrame = index;
      if (sessions > 1 && lastText) message.previous_text = lastText.slice(-PREVIOUS_TEXT_CHARS);
      firstChunk = false;
    }
    upstream.send(JSON.stringify(message));
    onSent(frame.length, frame);
  };

  function connect() {
    sessions += 1;
    ready = false;
    firstChunk = true;
    const socket = openSocket(url);
    upstream = socket;
    socket.on('unexpected-response', (_request, response) => {
      log(`Scribe refused the connection: HTTP ${response.statusCode}`);
      socket.terminate();
    });
    socket.on('message', (data) => {
      let message;
      try { message = JSON.parse(data); } catch { return log('Scribe sent a message that is not JSON'); }
      const type = message.message_type;
      if (type === 'session_started') {
        failedStarts = 0;
        log(`Scribe session ${sessions} started: ${JSON.stringify(message.config)}`);
        onSessionStart(message.config);
        ready = true;
        held.splice(0).forEach(send);
      } else if (type === 'partial_transcript') {
        if (message.text) { partial = message.text; onPartial(message.text); }
      } else if (type === 'committed_transcript') {
        if (message.text) { partial = ''; lastText = message.text; onCommitted(message.text); }
      } else if (type === 'committed_transcript_with_timestamps') {
        onWords(message.words ?? [], sessionStartFrame * FRAME_SECONDS);
      } else if (message.error !== undefined) {
        log(`Scribe error (${type}): ${message.error}`);
      } else {
        log(`Scribe message: ${type}`);
      }
    });
    socket.on('error', (error) => log(`Scribe connection error: ${error.message}`));
    socket.on('close', (code, reason) => {
      if (socket !== upstream) return;
      const open = client.readyState === WebSocket.OPEN;
      const started = ready;
      ready = false;
      log(`Scribe closed: code ${code}${reason?.length ? `, ${reason}` : ''}.`);
      if (closing || !open) return;
      if (!started) failedStarts += 1;
      if (failedStarts >= MAX_FAILED_STARTS) {
        log(`Scribe reconnect: ${failedStarts} sessions in a row closed before starting. Closing the extension's socket.`);
        client.close();
        return;
      }
      if (partial) {
        log('Scribe reconnect: the unfinished partial is kept as committed text');
        lastText = partial;
        onCommitted(partial);
        partial = '';
      }
      log(`Scribe reconnect: opening session ${sessions + 1}; the extension stays connected`);
      connect();
    });
  }

  connect();

  return {
    push(frame) {
      const entry = { frame, index: received };
      received += 1;
      if (ready && upstream.readyState === WebSocket.OPEN) { send(entry); return; }
      held.push(entry);
      if (held.length > MAX_HELD_FRAMES) held = held.slice(-MAX_HELD_FRAMES);
    },
    close() {
      closing = true;
      if (upstream.readyState === WebSocket.CONNECTING || upstream.readyState === WebSocket.OPEN) upstream.close();
    },
    get sessions() { return sessions; },
  };
}
