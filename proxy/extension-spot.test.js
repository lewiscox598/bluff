// Spot it first and your patterns (task P4-20, extension/spot.js). One test per risk: a mark matched to the
// wrong note (or a withdrawn one); wording that scores the person or rules on anyone; patterns that keep more
// than counts, or keep them longer than 12 weeks; the fallacy names drifting from the analyser's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALLACIES } from './fallacies.js';
import { ENOUGH, FALLACY_NAMES, SCORE_WORDS, WEEKS, cleanStore, compareLines, matchMarks, patternLines, recordSession, roll, weekOf } from '../extension/spot.js';

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const FLAG = (id, fallacy, sinceStart, arrivedAt) => ({ id, fallacy, sinceStart, arrivedAt });

test('a mark goes with the note whose words it came just before or during, until the note arrives', () => {
  const flags = [FLAG(1, 'straw man', 100, 112), FLAG(2, 'false dilemma', 300, 309), FLAG(3, 'post hoc', 500, 506)];
  const marks = [
    { id: 1, at: 96, kind: 'straw man' }, // 4 s before the words: counts, same kind
    { id: 2, at: 104, kind: null }, // a second mark for the same note: not extra (a note arrived within 30 s)
    { id: 3, at: 294, kind: 'post hoc' }, // 6 s before the words: too early for note 2, and note 2 arrives within 30 s
    { id: 4, at: 507, kind: null }, // just after note 3 arrived: too late
    { id: 5, at: 700, kind: null }, // nothing near: one Bluff didn't flag
  ];
  const result = matchMarks(marks, flags);
  assert.deepEqual(result.matches, [{ flagId: 1, markId: 1, sameKind: true }]);
  assert.deepEqual(result.missed, [2, 3]);
  assert.deepEqual(result.extra, [4, 5]);
  assert.deepEqual(matchMarks([{ id: 1, at: 305, kind: 'straw man' }], flags).matches, [{ flagId: 2, markId: 1, sameKind: false }], 'during the words, another kind');
  // A note the analyser withdraws leaves the list, and its match goes with it.
  assert.deepEqual(matchMarks(marks.slice(0, 1), flags.slice(1)).matches, []);
  assert.deepEqual(matchMarks(marks.slice(0, 1), flags.slice(1)).extra, [1]);
  // Before the flag times are known, a note's words are taken to start when it arrived.
  assert.equal(matchMarks([{ id: 1, at: 108 }], [{ id: 1, fallacy: 'straw man', arrivedAt: 110 }]).matches.length, 1);
});

test('the comparison sets the person and Bluff side by side, in time order, and never scores or rules', () => {
  const flags = [FLAG(1, 'straw man', 100, 112), FLAG(2, 'false dilemma', 300, 309)];
  const marks = [{ id: 1, at: 98, kind: 'ad hominem' }, { id: 2, at: 700, kind: null }];
  const lines = compareLines(matchMarks(marks, flags), flags, marks, clock);
  assert.deepEqual(lines.map((l) => l.text), [
    'You and Bluff both noticed the moment at 1:38. You picked a possible ad hominem; Bluff noted a possible straw man.',
    'Bluff noted a possible false dilemma at 5:00. You didn\'t mark it.',
    'You marked 11:40. Bluff didn\'t flag it. Bluff can miss things too: listen again if you like.',
  ]);
  const same = compareLines(matchMarks([{ id: 1, at: 100, kind: 'straw man' }], flags.slice(0, 1)), flags.slice(0, 1), [{ id: 1, at: 100, kind: 'straw man' }], clock);
  assert.equal(same[0].text, 'You and Bluff both noticed the moment at 1:40. You both heard a possible straw man.');
  for (const l of [...lines, ...same]) assert.doesNotMatch(l.text, SCORE_WORDS, l.text);
  for (const word of ['right', 'wrong', 'correct', 'score', 'points', 'failed']) assert.match(word, SCORE_WORDS, word);
});

test('patterns keep counts only, per week from Monday, for 12 weeks', () => {
  const monday = Date.UTC(2026, 10, 16, 9); // Monday 16 November 2026
  assert.equal(weekOf(monday), '2026-11-16');
  assert.equal(weekOf(Date.UTC(2026, 10, 22, 23)), '2026-11-16', 'Sunday is the same week');
  const flags = [FLAG(1, 'straw man', 100, 112), FLAG(2, 'straw man', 300, 309), FLAG(3, 'post hoc', 500, 506)];
  const marks = [{ id: 1, at: 99, kind: 'straw man', quote: 'never kept' }, { id: 2, at: 900 }];
  let store = recordSession(undefined, matchMarks(marks, flags), flags.map((f) => ({ ...f, quote: 'So they want every car off the road.' })), monday);
  assert.deepEqual(store, { weeks: { '2026-11-16': { kinds: { 'straw man': { noted: 2, first: 1, same: 1 }, 'post hoc': { noted: 1, first: 0, same: 0 } }, extra: 1 } } });
  assert.doesNotMatch(JSON.stringify(store), /car|never kept|quote/, 'no words, only counts');

  // Twelve weeks later the first week rolls off.
  const later = monday + WEEKS * 7 * 86400000;
  store = recordSession(store, { matches: [], missed: [], extra: [] }, [FLAG(9, 'ad hominem', 1, 2)], later);
  assert.deepEqual(Object.keys(store.weeks), [weekOf(later)]);
  assert.deepEqual(Object.keys(roll({ weeks: { '2026-11-16': { kinds: {}, extra: 0 } } }, monday + (WEEKS - 1) * 7 * 86400000).weeks), ['2026-11-16'], 'kept for 12 weeks');

  // Anything else in storage is dropped when read.
  const junk = { weeks: { '2026-11-16': { kinds: { 'straw man': { noted: 2, first: 'x', same: -1, quote: 'no' }, 'made up': { noted: 9 } }, extra: 1, url: 'https://x' }, notaweek: {} }, other: 1 };
  assert.deepEqual(cleanStore(junk), { weeks: { '2026-11-16': { kinds: { 'straw man': { noted: 2, first: 0, same: 0 } }, extra: 1 } } });
});

test('the pattern lines wait for enough notes, and the names are the analyser\'s', () => {
  const store = { weeks: {
    '2026-11-09': { kinds: { 'straw man': { noted: 2, first: 1, same: 1 } }, extra: 2 },
    '2026-11-16': { kinds: { 'straw man': { noted: 2, first: 2, same: 1 }, 'post hoc': { noted: ENOUGH - 1, first: 1, same: 0 } }, extra: 1 },
  } };
  assert.deepEqual(patternLines(store).map((l) => l.text), [
    'Possible straw man: you marked 3 of 4 first.',
    'Possible post hoc: not enough yet.',
    'You also marked 3 moments Bluff didn\'t flag.',
  ]);
  for (const l of patternLines(store)) assert.doesNotMatch(l.text, SCORE_WORDS);
  assert.deepEqual(patternLines({}), []);
  assert.deepEqual(FALLACY_NAMES, FALLACIES);
});
