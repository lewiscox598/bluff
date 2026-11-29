// The sample and batch-1 short videos (tasks P4-25 and P4-26; scripts/marketing-video.js). Offline: no voice call, no browser. One test
// per risk:
// - captions out of step with the voice: words, chunks and the line-up come from the alignment;
// - a sample that names a real person, gives a verdict, or shows Bluff for too long;
// - anything that could play sound on this Mac, or text injected into the frame unescaped.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { kindsSettings } from '../../proxy/analyser.js';
import { KIND_DEFINITIONS, kindsIn } from '../../proxy/fallacies.js';
import { SAMPLES, chunks, frameHtml, states, timeline, wordsFrom } from '../scripts/marketing-video.js';

const align = (text, step = 0.1) => {
  const characters = [...text];
  return { characters, character_start_times_seconds: characters.map((_, i) => i * step), character_end_times_seconds: characters.map((_, i) => (i + 1) * step) };
};

test('captions follow the voice: words, chunks broken after punctuation, and segments placed in turn', () => {
  const words = wordsFrom(align('Did you catch it? That may be a straw man.'), 2);
  assert.deepEqual(words.map((w) => w.text), ['Did', 'you', 'catch', 'it?', 'That', 'may', 'be', 'a', 'straw', 'man.']);
  assert.equal(words[0].start, 2);
  assert.deepEqual(chunks(words).map((c) => c.text), ['Did you catch it?', 'That may be a', 'straw man.']);
  const segs = [{ role: 'hook', text: 'One.' }, { role: 'quote', text: 'Two three.' }];
  const placed = timeline(segs, [1, 2], segs.map((s) => align(s.text)));
  assert.ok(placed[1].start > placed[0].end, 'a gap between lines');
  assert.equal(placed[1].words[0].start, placed[1].start);
  const list = states({}, placed);
  assert.deepEqual(list.map((s) => s.state.role), ['hook', 'quote', 'quote'], 'the quote fills in word by word');
  assert.ok(list.every((s, i) => i === 0 || s.at >= list[i - 1].at), 'in time order');
});

test('each script is invented, says "may be", never rules, and keeps Bluff to its short last line', () => {
  assert.equal(SAMPLES.samples.length, 9, 'the 3 samples and batch 1');
  assert.equal(new Set(SAMPLES.samples.map((s) => s.fallacy)).size, 9, 'a different weak step each');
  const fallacies = readFileSync(new URL('../../docs/FALLACIES.md', import.meta.url), 'utf8');
  // The other kinds a script may teach are the ones switched on in infra/deploy.sh, so a video never shows a
  // kind that Bluff itself does not note.
  const deploy = readFileSync(new URL('../../infra/deploy.sh', import.meta.url), 'utf8');
  const live = kindsIn(kindsSettings({ BLUFF_KINDS: deploy.match(/^KINDS="([^"]*)"$/m)[1] }).listening).map((k) => k.name);
  assert.ok(live.every((k) => KIND_DEFINITIONS.some((d) => d.name === k)));
  for (const s of SAMPLES.samples) {
    assert.ok(new RegExp(`^## ${s.fallacy}$`, 'm').test(fallacies) || live.includes(s.fallacy), `${s.id}: a fallacy, or a kind that is switched on`);
    assert.match(s.speaker, /\(invented\)$/, `${s.id}: the speaker is labelled invented`);
    const quote = s.segments.find((g) => g.role === 'quote').text;
    assert.ok(quote.includes(s.flagged), `${s.id}: the flagged words are in the quote`);
    const explain = s.segments.find((g) => g.role === 'explain').text;
    assert.match(explain, /\bmay be\b/, `${s.id}: possible, not a verdict`);
    assert.doesNotMatch(`${s.hook} ${explain} ${s.reason} ${s.card.explain}`, /\b(lie|liar|lying|dishonest|wrong|false claim|evasive|misleading|manipulative|unproven|made up)\b/i, `${s.id}: no ruling or character word`);
    const last = s.segments.at(-1);
    assert.equal(last.role, 'bluff');
    assert.equal(s.segments.filter((g) => /\bBluff\b/.test(g.text)).length, 1, `${s.id}: Bluff only in the last line`);
    assert.ok(last.text.split(/\s+/).length <= 14, `${s.id}: the Bluff line is about 5 seconds at most`);
  }
});

test('the generator plays nothing and escapes what it draws', () => {
  const source = readFileSync(new URL('../scripts/marketing-video.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(source, /afplay|\.play\(|<audio|<video|AudioContext|ffplay|osascript|say -/, 'renders to files only');
  assert.match(source, /import\('\.\/browser\.js'\)/, 'the silent harness');
  const html = frameHtml({ ...SAMPLES.samples[0], hook: '<script>x</script>' }, ['a'], { role: 'hook', caption: '<b>' });
  assert.doesNotMatch(html, /<script>x|<b>/);
});
