// Unit tests for complete sentences in partial transcripts. No network.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitSentences } from './stable-partials.js';

test('sentences end in . ? or ! followed by a space or the end; decimals do not end one', () => {
  assert.deepEqual(splitSentences('It costs 4.5 million. Is that fair? Yes! And then').map((s) => s.text),
    ['It costs 4.5 million.', 'Is that fair?', 'Yes!']);
  assert.deepEqual(splitSentences('no stop yet'), []);
});
