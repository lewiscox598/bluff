// On-device history (task P4-11; lib/history.js): what a kept session may hold, and its text export.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clock } from '../lib/labels.js';
import { cleanSession, sessionText } from '../lib/history.js';

test('a kept session holds only the listed fields: never audio, a transcript, a token or anything else', () => {
  const kept = cleanSession({
    savedAt: 1, title: 'Debate - YouTube', source: 'tab', seconds: 754, overall: 'Two possible weak steps.',
    audio: new Uint8Array(10), transcript: 'everything said', token: 'x.y.z', userId: 'u1',
    notes: [
      { id: 7, fallacy: 'false dilemma', quote: 'Bridge or ruin.', explanation: 'Two options.', confidence: 0.86, sinceStart: 64, text: 'Explained.', fair: 'Strongest.', question: 'Others?', context: '600 characters around it', startWall: 123 },
      { fallacy: 'straw man' }, // no quote: not kept
    ],
  });
  assert.deepEqual(Object.keys(kept).sort(), ['notes', 'overall', 'savedAt', 'seconds', 'source', 'title']);
  assert.deepEqual(kept.notes, [{ fallacy: 'false dilemma', quote: 'Bridge or ruin.', explanation: 'Two options.', confidence: 0.86, sinceStart: 64, text: 'Explained.', fair: 'Strongest.', question: 'Others?' }]);
  assert.equal(cleanSession({ source: 'radio' }).source, 'tab');
});

test('the text export says what it is', () => {
  const text = sessionText(cleanSession({ savedAt: Date.UTC(2026, 10, 17, 18), title: 'Debate', seconds: 754, notes: [{ fallacy: 'false dilemma', quote: 'Bridge or ruin.', explanation: 'Two options.', sinceStart: 64, fair: 'Strongest.' }] }), clock);
  assert.match(text, /^Bluff: Debate, .+, 12:34 listened/);
  assert.match(text, /Possible false dilemma, at 1:04\n“Bridge or ruin\.”\nTwo options\.\nAt its strongest: Strongest\./);
  assert.ok(text.endsWith('Made by AI (Bluff). Automatic transcript, may contain errors. Bluff suggests; it does not judge.'));
});
