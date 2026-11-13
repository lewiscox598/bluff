// Unit tests for complete sentences in partial transcripts. No network.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReadyText, splitSentences } from './stable-partials.js';

test('sentences end in . ? or ! followed by a space or the end; decimals do not end one', () => {
  assert.deepEqual(splitSentences('It costs 4.5 million. Is that fair? Yes! And then').map((s) => s.text),
    ['It costs 4.5 million.', 'Is that fair?', 'Yes!']);
  assert.deepEqual(splitSentences('no stop yet'), []);
});

test('without a hold, every complete sentence is ready at once', () => {
  assert.equal(createReadyText().update('He lied once. So', 0), 'He lied once.');
});

test('with a hold, the newest sentence waits for the next word, and longer if that word is a connective', () => {
  const r = createReadyText({ holdMs: 600 });
  assert.equal(r.update('It rained. If we allow one truck, there will be hundreds.', 0), 'It rained.');
  assert.equal(r.update('It rained. If we allow one truck, there will be hundreds. Then', 300), 'It rained.', 'a connective keeps it held');
  assert.equal(r.update('It rained. If we allow one truck, there will be hundreds. Then the shops', 650), 'It rained. If we allow one truck, there will be hundreds.', 'released after the hold');
  assert.equal(r.update('It rained. If we allow one truck, there will be hundreds. Then the shops close. The', 700),
    'It rained. If we allow one truck, there will be hundreds. Then the shops close.', 'a non-connective next word releases at once');
  r.reset();
  assert.equal(r.update('A new segment.', 800), '');
});
