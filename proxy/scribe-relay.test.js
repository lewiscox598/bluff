// Unit tests for the Scribe relay's reconnection. No network: the sockets are fakes.

import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import WebSocket from 'ws';
import { MAX_FAILED_STARTS, createScribeRelay } from './scribe-relay.js';

function fakeSocket() {
  const s = new EventEmitter();
  s.readyState = WebSocket.CONNECTING;
  s.sent = [];
  s.send = (data) => s.sent.push(JSON.parse(data));
  s.close = () => { s.readyState = WebSocket.CLOSED; s.emit('close', 1000, Buffer.alloc(0)); };
  s.terminate = s.close;
  s.start = () => { s.readyState = WebSocket.OPEN; s.emit('message', JSON.stringify({ message_type: 'session_started', config: {} })); };
  s.say = (message) => s.emit('message', JSON.stringify(message));
  s.drop = (code = 1008) => { s.readyState = WebSocket.CLOSED; s.emit('close', code, Buffer.from('limit')); };
  return s;
}

function setup() {
  const sockets = [];
  const logs = [];
  const committed = [];
  const words = [];
  const client = { readyState: WebSocket.OPEN, closed: false, close() { this.closed = true; this.readyState = WebSocket.CLOSED; } };
  const relay = createScribeRelay({
    url: 'wss://scribe.test', client, log: (l) => logs.push(l),
    onPartial: () => {}, onCommitted: (t) => committed.push(t), onWords: (w, offset) => words.push(offset),
    openSocket: () => { const s = fakeSocket(); sockets.push(s); return s; },
  });
  return { relay, sockets, logs, committed, words, client };
}

const frame = (n) => Buffer.alloc(3200, n);

test('when Scribe closes mid-capture, a new session opens, the audio carries on and the extension stays connected', () => {
  const { relay, sockets, logs, committed, words, client } = setup();
  sockets[0].start();
  for (let n = 0; n < 5; n += 1) relay.push(frame(n));
  sockets[0].say({ message_type: 'committed_transcript', text: 'The first segment ends here, and this tail is long enough to cut.' });
  sockets[0].say({ message_type: 'partial_transcript', text: 'An unfinished partial' });
  sockets[0].drop();
  assert.equal(client.closed, false);
  assert.equal(sockets.length, 2);
  assert.deepEqual(committed.at(-1), 'An unfinished partial', 'the unfinished partial is handed on as committed text');
  relay.push(frame(5)); // Held until the new session starts.
  relay.push(frame(6));
  assert.equal(sockets[1].sent.length, 0);
  sockets[1].start();
  assert.equal(sockets[1].sent.length, 2);
  assert.equal(sockets[1].sent[0].previous_text, 'An unfinished partial', 'previous_text on the first chunk only');
  assert.equal(sockets[1].sent[1].previous_text, undefined);
  sockets[1].say({ message_type: 'committed_transcript_with_timestamps', words: [] });
  assert.equal(words.at(-1), 0.5, 'word times are offset by the new session\'s first frame');
  assert.ok(logs.some((l) => l.startsWith('Scribe reconnect: opening session 2')));
  assert.equal(sockets[0].sent[0].previous_text, undefined, 'the first session sends no previous_text');
});

test('previous_text is the last 50 characters of the newest committed text', () => {
  const { relay, sockets } = setup();
  sockets[0].start();
  relay.push(frame(0));
  sockets[0].say({ message_type: 'committed_transcript', text: 'x'.repeat(30) + ' and this final part is exactly what should carry.' });
  sockets[0].drop();
  sockets[1].start();
  relay.push(frame(1));
  assert.equal(sockets[1].sent[0].previous_text.length, 50);
  assert.ok(sockets[1].sent[0].previous_text.endsWith('should carry.'));
});

test('after repeated sessions that close before starting, the extension socket is closed', () => {
  const { sockets, client, logs } = setup();
  for (let i = 0; i < MAX_FAILED_STARTS; i += 1) sockets.at(-1).drop();
  assert.equal(client.closed, true);
  assert.equal(sockets.length, MAX_FAILED_STARTS);
  assert.ok(logs.some((l) => l.includes('closed before starting')));
});

test('no reconnect when the relay itself is closing or the extension has gone', () => {
  const a = setup();
  a.sockets[0].start();
  a.relay.close();
  assert.equal(a.sockets.length, 1);
  const b = setup();
  b.sockets[0].start();
  b.client.readyState = WebSocket.CLOSED;
  b.sockets[0].drop();
  assert.equal(b.sockets.length, 1);
});
