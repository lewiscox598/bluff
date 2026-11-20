// The scroll demo (task P4-04b). One test per risk:
// - seeking by scroll being jerky: every frame of the video must be a keyframe;
// - the page getting heavy: the video stays under a size budget;
// - motion forced on people who ask for less: reduced motion keeps the still laptop, with a Play button;
// - a new host, or inline styles (the CSP): the files are this site's own and the component sets no style;
// - the flags file not taking a real take's flags later: its format is checked, as the API sends them;
// - an excerpt showing flags about words said before it began, or after it ends;
// - the stand-in clip drifting from docs/DEMO_SCRIPT.md: its lines, planted steps and timings come from it.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { dueAt, inExcerpt, readFlags } from '../scripts/record-demo.js';
import { FLAG_DELAY_SECONDS, GAP_SECONDS, demoLines, standInScript } from '../scripts/stand-in-clip.js';

const path = (p) => new URL(p, import.meta.url);
const read = (p) => readFileSync(path(p));
const BUDGET_MB = 4;

// The 32-bit count after a box's version and flags (the entry count of stss, the sample count of stsz).
function boxCount(bytes, type, skip) {
  const at = bytes.indexOf(type);
  return at === -1 ? null : bytes.readUInt32BE(at + 4 + 4 + skip);
}

test('every frame of the demo is a keyframe, so scrolling seeks smoothly, and it fits the budget', () => {
  const bytes = read('../public/demo/bluff-demo-scroll.mp4');
  const samples = boxCount(bytes, 'stsz', 4);
  const sync = boxCount(bytes, 'stss', 0);
  assert.ok(samples > 100, `samples ${samples}`);
  assert.ok(sync === null || sync === samples, `keyframes ${sync} of ${samples} frames`);
  const mb = statSync(path('../public/demo/bluff-demo-scroll.mp4')).size / 1e6;
  assert.ok(mb < BUDGET_MB, `${mb.toFixed(2)} MB, budget ${BUDGET_MB} MB`);
  const meta = JSON.parse(read('../public/demo/bluff-demo-scroll.json'));
  assert.ok(meta.length > 0 && meta.beats.length > 0 && meta.beats.every((b) => b.at >= 0 && b.at <= meta.length && b.kind));
  assert.match(read('../scripts/record-demo.js').toString(), /keyint=1:min-keyint=1:scenecut=0/);
});

test('reduced motion keeps the still laptop with the poster and a Play button; nothing autoplays or sets a style', () => {
  const c = read('../app/how-it-works/scroll-demo.jsx').toString();
  assert.match(c, /useState\('still'\)/, 'the server renders the still version');
  assert.match(c, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)[\s\S]*?if \(reduce\.matches\) return undefined;[\s\S]*?setMode\('scroll'\)/, 'reduced motion never switches to scroll');
  assert.match(c, /poster="\/demo\/bluff-demo-scroll-poster\.png"/);
  assert.match(c, /controls=\{still\}/);
  assert.match(c, />Play the demo<\/button>/);
  assert.match(c, /preload="none"/, 'nothing loads until the section is near');
  assert.doesNotMatch(c, /style=|\.style\.|autoPlay|https?:\/\//, 'no inline style and no other host');
});

test('the flags file takes flags as the API sends them, and is refused when malformed', () => {
  const placeholder = readFlags(read('../scripts/demo-flags.placeholder.json').toString());
  assert.equal(placeholder.flags.length, 3);
  // A flag as the live API sends it, with extra fields, plus the time it appeared.
  const live = readFlags(JSON.stringify({ flags: [{ at: 12.5, id: 4, fallacy: 'slippery slope', quote: 'next it’ll be every road', explanation: 'It may assume…', confidence: 0.82, label: 'fairly', family: 'fallacy' }] }));
  assert.equal(live.flags[0].fallacy, 'slippery slope');
  for (const bad of [{}, { flags: [] }, { flags: [{ fallacy: 'x', quote: 'q', explanation: 'e', confidence: 0.5 }] }, { flags: [{ at: 1, quote: 'q', explanation: 'e', confidence: 0.5 }] }, { flags: [{ at: 1, fallacy: 'x', quote: 'q', explanation: 'e', confidence: 2 }] }]) {
    assert.throws(() => readFlags(JSON.stringify(bad)), JSON.stringify(bad));
  }
  const due = dueAt(placeholder, 9.5);
  assert.deepEqual(due.flags.map((f) => f.fallacy), ['false dilemma', 'straw man']);
  assert.match(due.caption, /every car off the road/);
});

test('an excerpt keeps only flags that appear in it about words spoken in it', () => {
  const flag = (at, start, fallacy) => ({ at, fallacy, quote: 'q', explanation: 'e', confidence: 0.8, ...(start === null ? {} : { start }) });
  const script = readFlags(JSON.stringify({ flags: [flag(62.3, 54.6, 'slogan instead of a reason'), flag(67.9, 59.3, 'false dilemma'), flag(72.9, 64.9, 'number without context'), flag(79.2, 69.9, 'loaded word'), flag(84, null, 'straw man'), flag(70, null, 'red herring')] }));
  assert.deepEqual(inExcerpt(script, 59, 80.5).flags.map((f) => f.fallacy), ['false dilemma', 'red herring', 'number without context', 'loaded word'],
    'the slogan was said before 59 s, the straw man appears after 80.5 s; a flag with no spoken time is judged by when it appears');
});

test('the stand-in clip follows docs/DEMO_SCRIPT.md: every line in order, a stand-in flag for each planted step', () => {
  const lines = demoLines();
  assert.equal(lines.length, 15);
  assert.deepEqual(lines.map((l) => l.n), [...Array(15).keys()].map((i) => i + 1));
  assert.equal(lines.filter((l) => l.planted).length, 8);
  const script = standInScript(lines, lines.map(() => 2));
  assert.equal(script.captions.length, 15);
  assert.equal(script.length, 15 * (2 + GAP_SECONDS));
  const second = script.flags[0];
  assert.deepEqual([second.fallacy, second.start, second.end, second.at], ['slippery slope', 3, 5, 5 + FLAG_DELAY_SECONDS]);
  assert.ok(script.flags.some((f) => f.fallacy === 'slogan instead of a reason'), 'the script\'s "slogan" is the kind\'s exact name');
  assert.ok(script.flags.every((f) => /not from the live run/.test(f.explanation)));
  readFlags(JSON.stringify(script));
});
