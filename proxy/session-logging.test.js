// Security item 7 for the API: production logs hold no transcript or quote text (plan task 5).
// A whole session runs with Scribe replaced by a fake relay and Claude by the real flag validation over
// fixed candidates, so every text-bearing log path is exercised: partial, ready and committed text, a
// kept flag, a near miss, a retraction and the latency lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { validateFlags } from './analyser.js';
import { loggingMode, startSession } from './session.js';

const SPOKEN = 'Zanzibar quokkas always win, so every quokka from Zanzibar must be a champion.';
const REVISED = 'Nobody mentioned any marsupials at all.';
const WORDS = ['Zanzibar', 'quokka', 'champion', 'marsupials'];

async function runSession(showText) {
  const lines = [];
  const sent = [];
  let relay;
  const client = { readyState: WebSocket.OPEN, send: (m) => sent.push(m), close: () => {} };
  const session = startSession(client, 1, {
    write: (line) => lines.push(line),
    settings: { intervalMs: 5, retryAfterMs: 0, showText, apiKey: 'unused' },
    relay: (options) => { relay = options; return { push: () => {}, close: () => {} }; },
    run: async ({ text }, options) => validateFlags([
      { quote: SPOKEN, fallacy: 'hasty generalisation', explanation: 'One trait is stretched to all.', confidence: 0.9 },
      { quote: 'every quokka from Zanzibar', fallacy: 'appeal to emotion', explanation: 'No.', confidence: 0.4 },
    ], text, options.seen, options.log, { logNearMisses: options.logNearMisses }),
  });
  session.onAudio(Buffer.alloc(3200));
  session.onText({ type: 'frame', n: 0, at: Date.now() });
  relay.onPartial(SPOKEN);
  await new Promise((resolve) => setTimeout(resolve, 60)); // the analyser runs on the ready sentence
  relay.onCommitted(REVISED); // the quote is gone, so the flag is retracted
  relay.onWords([{ type: 'word', text: 'Nobody', start: 0, end: 0.4 }], 0);
  await new Promise((resolve) => setTimeout(resolve, 60));
  session.close();
  return { log: lines.join('\n'), sent: sent.join('\n') };
}

test('with transcript logging off, no log line holds spoken or quoted words, yet flags still reach the extension', async () => {
  const { log, sent } = await runSession(false);
  for (const word of WORDS) assert.equal(log.includes(word), false, `"${word}" was logged`);
  assert.match(log, /flag 1: hasty generalisation, confidence 0.9/);
  assert.match(log, /analyser: below floor: appeal to emotion 0\.4$/m, 'near misses are logged as a score in production (task P3-13)');
  assert.doesNotMatch(log, /near miss:/, 'the near miss with its quote is debug only');
  assert.match(log, /retracted flag 1/);
  assert.match(log, /partial: \d+ chars/);
  assert.match(sent, /"type":"flags"/);
  assert.match(sent, /Zanzibar/); // the extension still gets the quote it must show
});

test('debug transcript logging is local only: it logs text, and production refuses to start with it', async () => {
  const { log } = await runSession(true);
  assert.ok(WORDS.slice(0, 2).every((w) => log.includes(w)), 'debug mode should log the text');
  assert.deepEqual(loggingMode({}), { showText: false });
  assert.deepEqual(loggingMode({ BLUFF_DEBUG_TRANSCRIPTS: '1' }), { showText: true });
  assert.throws(() => loggingMode({ BLUFF_DEBUG_TRANSCRIPTS: '1', NODE_ENV: 'production' }), /not allowed in production/);
});
