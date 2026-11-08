// Unit tests for stable sentences in partial transcripts. No network.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPartialTracker, splitSentences } from './stable-partials.js';

test('sentences end in . ? or ! followed by a space or the end; decimals do not end one', () => {
  assert.deepEqual(splitSentences('It costs 4.5 million. Is that fair? Yes! And then').map((s) => s.text),
    ['It costs 4.5 million.', 'Is that fair?', 'Yes!']);
  assert.deepEqual(splitSentences('no stop yet'), []);
});

test('a sentence is not stable from a single partial', () => {
  const t = createPartialTracker({ recomputeTokens: 2 });
  assert.deepEqual(t.update('Either we ban cars or the city chokes. And the council'), { text: '', added: [] });
});

test('a sentence becomes stable when unchanged in two consecutive partials and outside the last tokens', () => {
  const t = createPartialTracker({ recomputeTokens: 2 });
  t.update('Either we ban cars or the city chokes. And');
  const r = t.update('Either we ban cars or the city chokes. And the council voted');
  assert.equal(r.text, 'Either we ban cars or the city chokes.');
  assert.deepEqual(r.added, ['Either we ban cars or the city chokes.']);
  // Reported as added once only.
  assert.deepEqual(t.update('Either we ban cars or the city chokes. And the council voted on it').added, []);
});

test('a sentence inside the last tokens is not stable yet; 5 tokens is estimated as 4 words', () => {
  const t = createPartialTracker({ recomputeTokens: 5 });
  t.update('Either we ban cars or the city chokes. And then');
  assert.equal(t.update('Either we ban cars or the city chokes. And then we').text, '', 'only 3 words follow the sentence');
  assert.equal(t.update('Either we ban cars or the city chokes. And then we voted').text, 'Either we ban cars or the city chokes.', '4 words are enough');
});

test('a sentence that changed between partials is not stable, nor anything after it', () => {
  const t = createPartialTracker({ recomputeTokens: 1 });
  t.update('One point here. Either we ban cars or the city choke. More words');
  const r = t.update('One point here. Either we ban cars or the city chokes. More words follow');
  assert.equal(r.text, 'One point here.');
});

test('reset after a commit starts a new segment', () => {
  const t = createPartialTracker({ recomputeTokens: 1 });
  t.update('First segment ends. x');
  assert.equal(t.update('First segment ends. x y').text, 'First segment ends.');
  t.reset();
  assert.equal(t.update('Second one starts. a b').text, '', 'no previous partial after a reset');
});

test('recompute tokens come from the session config, and bad values are ignored', () => {
  const t = createPartialTracker();
  t.setRecomputeTokens(1);
  t.update('Short one. a');
  assert.equal(t.update('Short one. a b').text, 'Short one.');
  t.setRecomputeTokens(undefined);
  t.setRecomputeTokens(-3);
  assert.equal(t.update('Short one. a b c').text, 'Short one.');
});
