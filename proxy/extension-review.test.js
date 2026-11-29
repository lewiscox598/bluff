// The panel's explanations, breakdown and questions (task P3-12b), offline: the review client against a
// fake websocket, the request payload kept under the API's message limit, the breakdown's groups and
// summary line, and the question box's states, including none left after the API refuses the 21st.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { MAX_REVIEW_FLAGS, breakdownLine, chatHistory, chatState, groupByType, questionsLeftText, reviewPayload, suggestions } from '../extension/panel-view.js';
import { createReviewClient } from '../extension/review-client.js';
import { MAX_MESSAGE_BYTES } from './api.js';
import { checkFlags } from './review.js';

const read = (file) => readFileSync(new URL(`../extension/${file}`, import.meta.url), 'utf8');
// labels.js is a classic script: run it as one, as the panel does.
const context = vm.createContext({});
vm.runInContext(read('labels.js'), context);
const labels = context.BluffLabels;

// A fake socket that answers like the API's review connection.
function fakeSocket(answer) {
  const listeners = {};
  const sent = [];
  const ws = {
    sent,
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    send: (text) => {
      const m = JSON.parse(text);
      sent.push(m);
      queueMicrotask(() => {
        for (const reply of [answer(m)].flat().filter(Boolean)) {
          if (reply.close) { ws.close(reply.close, reply.reason); continue; }
          listeners.message?.forEach((fn) => fn({ data: JSON.stringify(reply) }));
        }
      });
    },
    close: (code = 1000, reason = '') => listeners.close?.forEach((fn) => fn({ code, reason })),
  };
  queueMicrotask(() => listeners.open?.forEach((fn) => fn()));
  return ws;
}

test('the review client signs in once in review mode, matches answers to requests and reports questions left', async () => {
  let opened = 0;
  let left = null;
  const sockets = [];
  const client = createReviewClient({
    open: () => {
      opened += 1;
      const ws = fakeSocket((m) => {
        if (m.type === 'auth') return { type: 'ready', mode: 'review', questionsLeft: 20 };
        if (m.type === 'explain') return { type: 'explanations', requestId: m.requestId, items: m.flags.map((f) => ({ id: f.id, text: `Plain ${f.id}.` })), overall: m.overall ? 'Note.' : null };
        if (m.type === 'ask' && m.question === 'last') return { type: 'review-error', requestId: m.requestId, code: 4413, reason: 'no questions left' };
        if (m.type === 'ask') return { type: 'answer', requestId: m.requestId, text: 'Answer.', questionsLeft: 19 };
        return null;
      });
      sockets.push(ws);
      return ws;
    },
    // The pass for the first connection, a token for the second: getAuth is asked afresh for each.
    getAuth: async () => (opened === 1 ? { type: 'auth', pass: 'the-pass' } : { type: 'auth', token: 'renewed-token' }),
    onQuestionsLeft: (n) => { left = n; },
  });
  const [a, b] = await Promise.all([client.explain([{ id: 1 }], true), client.ask('Why?', [{ id: 1 }], [])]);
  assert.deepEqual(a, { type: 'explanations', requestId: 1, items: [{ id: 1, text: 'Plain 1.' }], overall: 'Note.' });
  assert.equal(b.text, 'Answer.');
  assert.equal(left, 19);
  assert.equal(opened, 1, 'one connection for both');
  assert.deepEqual(sockets[0].sent[0], { type: 'auth', pass: 'the-pass', mode: 'review' });
  await assert.rejects(client.ask('last', [{ id: 1 }], []), (error) => error.code === 4413);
  // A closed connection fails what is waiting, and the next request connects again.
  sockets[0].close(4402, 'no active subscription');
  await client.explain([{ id: 2 }], false);
  assert.equal(opened, 2);
  assert.deepEqual(sockets[1].sent[0], { type: 'auth', token: 'renewed-token', mode: 'review' });
});

test('a refused connection rejects the request with the API\'s code', async () => {
  const client = createReviewClient({ open: () => fakeSocket((m) => (m.type === 'auth' ? { close: 4412, reason: 'consent required' } : null)), getAuth: async () => ({ type: 'auth', pass: 'p' }) });
  await assert.rejects(client.explain([{ id: 1 }], false), (error) => error.code === 4412 && /consent required/.test(error.message));
});

test('with no sign-in the request fails as 4401 and nothing is sent', async () => {
  const sockets = [];
  const client = createReviewClient({ open: () => { const ws = fakeSocket(() => null); sockets.push(ws); return ws; }, getAuth: async () => null });
  await assert.rejects(client.explain([{ id: 1 }], false), (error) => error.code === 4401);
  assert.deepEqual(sockets[0].sent, []);
});

test('the request payload stays under the API\'s limits: 30 flags, trimmed text, context dropped oldest first', () => {
  const long = (n) => 'word '.repeat(n).trim();
  const flags = Array.from({ length: 40 }, (_, i) => ({
    id: 40 - i, fallacy: 'straw man', quote: long(200), explanation: long(200), confidence: 0.86, context: long(200), video: { replayable: false }, sinceStart: i,
  }));
  const payload = reviewPayload(flags, (f) => `At ${f.sinceStart}`);
  assert.ok(payload.length >= 5 && payload.length <= MAX_REVIEW_FLAGS, `${payload.length} flags`);
  assert.equal(payload[0].id, 40, 'the newest first');
  assert.ok(checkFlags(payload), 'the API accepts it');
  // The worst case: the longest question and the longest history the panel sends.
  const history = chatHistory(Array.from({ length: 10 }, () => ({ role: 'bluff', text: long(400) })));
  assert.equal(history.length, 4);
  const bytes = new TextEncoder().encode(JSON.stringify({ type: 'ask', requestId: 1, question: 'x'.repeat(500), flags: payload, history })).length;
  assert.ok(bytes < MAX_MESSAGE_BYTES, `${bytes} bytes`);
  const small = reviewPayload(flags.slice(0, 3));
  assert.ok(small.every((f) => f.context && f.reason), 'a short list keeps everything');
  const middle = reviewPayload(flags.slice(0, 12));
  assert.ok(middle[0].context || middle[0].reason, 'the newest keeps the most');
  assert.equal(middle.at(-1).context, undefined, 'the oldest loses its context first');
  assert.deepEqual(Object.keys(reviewPayload([flags[0]])[0]).sort(), ['at', 'confidence', 'context', 'fallacy', 'id', 'quote', 'reason']);
});

test('the breakdown groups by type in list order, with "Possible" headings and a summary line', () => {
  const f = (id, fallacy) => ({ id, fallacy });
  const groups = groupByType([f(3, 'straw man'), f(2, 'false dilemma'), f(1, 'straw man')]);
  assert.deepEqual(groups.map((g) => [g.fallacy, g.flags.map((x) => x.id), g.heading]), [
    ['straw man', [3, 1], 'Possible straw man · 2 flags'],
    ['false dilemma', [2], 'Possible false dilemma · 1 flag'],
  ]);
  assert.equal(breakdownLine('18:40', [f(3, 'straw man'), f(2, 'false dilemma'), f(1, 'appeal to authority')], labels), '18:40 of listening · 3 possible fallacies of 3 types');
  assert.equal(breakdownLine('0:42', [f(1, 'straw man')], labels), '0:42 of listening · 1 possible fallacy of 1 type');
  // Task P4-22g: once another kind is in the list, they are weak steps.
  assert.equal(breakdownLine('9:00', [f(1, 'straw man'), { id: 2, fallacy: 'question dodging', family: 'dodging' }], labels), '9:00 of listening · 2 possible weak steps of 2 types');
  assert.deepEqual(suggestions([f(3, 'false dilemma')]), ['Why is this a false dilemma?', 'What would a fair version sound like?', 'Which flag matters most?']);
});

test('the question box shows the suggestions first, then the exchange, and nothing to ask once none are left', () => {
  const cases = [[20, [], 'empty'], [19, [{ role: 'you' }, { role: 'bluff' }], 'answered'], [0, [{ role: 'you' }], 'none-left'], [0, [], 'none-left']];
  for (const [left, log, state] of cases) assert.equal(chatState(left, log), state, `${left} ${log.length}`);
  assert.deepEqual([questionsLeftText(20), questionsLeftText(1), questionsLeftText(0)], ['20 questions left', '1 question left', '0 questions left']);
  const panel = read('panel.js');
  assert.match(panel, /if \(error\.code === 4413\) \{\n      chat\.questionsLeft = 0;/, 'the API\'s 4413 ends the questions');
  assert.match(panel, /'Bluff \(AI\)'/, 'replies are marked as AI');
  assert.match(read('panel.html'), /<label class="subheading" for="ask">Ask about these flags<\/label>/, 'a visible label');
  assert.doesNotMatch(read('panel.html'), /id="ask"[^>]*placeholder/, 'no placeholder standing in for the label');
});

test('explanations go through the listening connection while listening and the panel afterwards, never stored', () => {
  const background = read('background.js');
  assert.match(background, /captured === tabId\n        \? sendToOffscreen\('explain', \{ id: message\.id \}\)\n        : chrome\.runtime\.sendMessage\(\{ target: 'panel', type: 'explain-request'/);
  for (const file of ['panel.js', 'review-client.js', 'offscreen.js', 'page-b.js']) {
    assert.doesNotMatch(read(file), /chrome\.storage\.(local|session)\.set\([^)]*(explanation|answer|chat|overall)/i, `${file} stores review text`);
  }
});
