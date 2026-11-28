// The selling content (task P4-04). One test per risk:
// - the demo carrying sound, or being made some way other than the silent harness;
// - the scroll demo showing before Lewis switches it on (BLUFF_SCROLL_DEMO, off by default);
// - an example losing its "possible", its Hansard source, or the licence's attribution;
// - a fact on the new pages with no source comment, or a claim to check facts or be accurate (task L-04).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXAMPLES, OPL_ATTRIBUTION, OPL_URL } from '../app/how-it-works/examples.js';

const read = (path) => readFileSync(new URL(path, import.meta.url));

// The handler types of an MP4's tracks ('vide', 'soun', ...), from each 'hdlr' box.
function trackKinds(bytes) {
  const kinds = [];
  for (let i = bytes.indexOf('hdlr'); i !== -1; i = bytes.indexOf('hdlr', i + 4)) kinds.push(bytes.toString('latin1', i + 12, i + 16));
  return kinds;
}

test('both demo videos have a picture track and no sound track; each is made only by the silent harness', () => {
  assert.deepEqual(trackKinds(Buffer.from('....hdlr\0\0\0\0\0\0\0\0soun....')), ['soun'], 'the check reads a sound track');
  for (const [video, poster] of [['bluff-demo.mp4', 'bluff-demo-poster.png'], ['bluff-demo-scroll.mp4', 'bluff-demo-scroll-poster.png']]) {
    const kinds = trackKinds(read(`../public/demo/${video}`));
    assert.ok(kinds.includes('vide'), `${video}: a picture track`);
    assert.ok(!kinds.includes('soun'), `${video}: no sound track (${kinds})`);
    assert.equal(read(`../public/demo/${poster}`).toString('latin1', 1, 4), 'PNG');
  }
  const earlier = read('../scripts/demo-video.js').toString();
  assert.match(earlier, /import \{ openBrowser \} from '\.\/browser\.js'/, 'the harness with --mute-audio and the pmset watchdog');
  assert.match(earlier, /'-an'/, 'ffmpeg is told to write no audio');
  assert.doesNotMatch(earlier, /<video[^>]*\ssrc=|<audio|AudioContext|getUserMedia|setVolume|osascript/, 'no media, no microphone, no volume');
  const script = read('../scripts/record-demo.js').toString();
  assert.match(script, /import \{ openBrowser \} from '\.\/browser\.js'/, 'the harness with --mute-audio and the pmset watchdog');
  assert.match(script, /'-an'/, 'ffmpeg is told to write no audio');
  assert.doesNotMatch(script.replace(/^\s*\/\/.*$/gm, ''), /\.play\(|autoplay|<audio|AudioContext|getUserMedia|setVolume|osascript/, 'the video is never played; no microphone, no volume');
  assert.match(script, /<video id="v" src="video" muted /, 'the recorded page\'s video is muted');
  const page = read('../app/how-it-works/page.jsx').toString();
  assert.match(page, /<video [^>]*src="\/demo\/bluff-demo\.mp4"[^>]* muted /);
  assert.doesNotMatch(page, /autoPlay/i, 'the demo plays only when asked');
  const component = read('../app/how-it-works/scroll-demo.jsx').toString();
  assert.match(component, /src="\/demo\/bluff-demo-scroll\.mp4"[\s\S]*?\n\s+muted\n/);
  assert.doesNotMatch(component, /autoPlay/i, 'the demo plays only when scrolled or asked');
});

test('each example is "possible", quoted from Hansard with its source, under the Open Parliament Licence', () => {
  assert.ok(EXAMPLES.length >= 3, 'at least three examples');
  for (const e of EXAMPLES) {
    assert.match(e.url, /^https:\/\/hansard\.parliament\.uk\//, e.quote);
    for (const field of ['kind', 'quote', 'reason', 'role', 'house', 'date', 'debate']) assert.ok(e[field], `${e.url}: ${field}`);
    assert.ok(e.quote.split(/\s+/).length <= 45, `${e.url}: a short quote`);
    assert.match(e.reason, /\bmay\b|\bmight\b/, `${e.url}: the reason is a possibility, not a ruling`);
    assert.doesNotMatch(`${e.kind} ${e.reason}`, /\b(lie|liar|lying|dishonest|false claim|wrong)\b/i, `${e.url}: no ruling or character word (L-03)`);
  }
  // No speaker is named, and no party given, anywhere shown (card defamation, legal risk 4): role, house and date only.
  for (const e of EXAMPLES) {
    assert.equal(e.speaker, undefined, `${e.url}: no speaker field`);
    assert.match(e.role, /^(An MP|A minister|A member of the House of Lords)$/, `${e.url}: a role, not a name`);
    const shown = [e.role, e.house, e.date, e.debate, e.column ?? ''].join(' ');
    assert.doesNotMatch(shown, /\b(Lord|Lady|Baroness|Sir|Dame|Mr|Mrs|Ms|Dr)\b|Cross|Berkeley|Holden|Jones|Wilson|Labour|Conservative|Liberal|Crossbench/, `${e.url}: ${shown}`);
  }
  assert.doesNotMatch(read('../app/how-it-works/page.jsx').toString(), /e\.speaker/);
  assert.match(OPL_ATTRIBUTION, /Open Parliament Licence v3\.0/);
  assert.match(OPL_URL, /^https:\/\/www\.parliament\.uk\//);
  assert.match(read('../app/how-it-works/page.jsx').toString(), /Possible \{e\.kind\}/);
});

test('the new pages give a source for each fact and claim no fact-checking or accuracy (L-04)', () => {
  for (const path of ['../app/how-it-works/page.jsx', '../app/faq/page.jsx']) {
    const source = read(path).toString();
    const text = source.replace(/\/\/.*|\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /fact-?check/i, path);
    // The only sentences about checking facts or accuracy say Bluff does neither.
    for (const sentence of text.split(/(?<=[.?])\s/).filter((s) => /accura|check(s)? facts/i.test(s))) {
      assert.match(sentence, /\b(No|not|doesn’t|no accuracy)\b/, `${path}: "${sentence.trim().slice(0, 80)}"`);
    }
  }
  const faq = read('../app/faq/page.jsx').toString();
  const block = (name) => faq.split(`const ${name} = [`)[1].split('\n];')[0];
  for (const name of ['QUESTIONS', 'OTHERS']) {
    const entries = block(name).split('\n').filter((l) => /^\s+\[/.test(l));
    const sources = block(name).split('\n').filter((l) => /^\s+\/\/ src: /.test(l));
    assert.ok(entries.length >= 4 && entries.length === sources.length, `${name}: one source comment per entry (${entries.length} entries, ${sources.length} sources)`);
  }
  const how = read('../app/how-it-works/page.jsx').toString();
  assert.equal(how.split('<li className="card step">').length - 1, 3, 'three steps');
  assert.equal(how.split('{/* src: app/privacy/page.jsx').length - 1, 3, 'each step sourced to the privacy page');
});
