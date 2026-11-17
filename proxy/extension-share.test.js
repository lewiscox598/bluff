// Moment cards and the after-debate summary (task P4-19, extension/share.js): the link to the moment, the
// wording every card and summary keeps, and what they leave out. One test per risk: a link that leaks text or
// is not https; a card that drops "possible", the footer or the confidence; verdict words reaching a card; the
// page title shown when only the site should be; the summary out of time order or showing hidden flags.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { FOOTER, SHARE_DEFAULTS, VERDICT, cardParts, cardText, momentLink, siteName, summaryParts, summaryText } from '../extension/share.js';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../extension/labels.js', import.meta.url), 'utf8'), context);
const labels = context.BluffLabels;

const TAB = { title: 'Councillor Smith on the Harbour Street bypass', url: 'https://www.youtube.com/watch?v=abc123&list=xyz' };
const FLAG = (id, extra = {}) => ({ id, quote: 'So they want every car off the road by next summer.', fallacy: 'straw man',
  explanation: 'This seems to answer a stronger position than the one under discussion.', confidence: 0.86,
  video: { replayable: true, start: 724, end: 728 }, sinceStart: 724, ...extra });
const DONE = { status: 'done', text: 'The speaker said the other side wants every car gone. That may be a bigger claim than they made.',
  fair: 'The strongest version of this point would be that the other side’s plans would mean far fewer cars.',
  question: 'Which of the other side’s plans would change how many cars are on the road, and by when?' };

test('the link goes to the moment, https only, and never carries the quote or the note', () => {
  assert.equal(momentLink(TAB.url, 724.9), 'https://www.youtube.com/watch?v=abc123&t=724s');
  assert.equal(momentLink('https://m.youtube.com/watch?v=abc123', 5), 'https://www.youtube.com/watch?v=abc123&t=5s');
  assert.equal(momentLink('https://youtu.be/abc123?si=tracking', 61), 'https://youtu.be/abc123?t=61s');
  assert.equal(momentLink('https://news.example/live/debate#comments', 61), 'https://news.example/live/debate', 'other pages as they are, no fragment');
  for (const bad of ['http://news.example/debate', 'javascript:alert(1)', 'file:///Users/x/video.mp4', 'chrome-extension://abc/panel.html', '', undefined]) {
    assert.equal(momentLink(bad, 10), null, String(bad));
  }
  const link = cardParts(FLAG(1), DONE, TAB, labels).link;
  for (const words of ['every car', 'stronger position', 'straw']) assert.ok(!decodeURIComponent(link).includes(words), words);
  assert.equal(cardParts(FLAG(1, { video: { replayable: false } }), DONE, TAB, labels).link, null, 'no link when the moment is not in the video');
  assert.equal(siteName('https://www.youtube.com/watch?v=1'), 'youtube.com');
  assert.equal(siteName('about:blank'), null);
});

test('every card says "possible", the confidence and the footer, with the fair version and the question', () => {
  const parts = cardParts(FLAG(1), DONE, TAB, labels);
  const text = cardText(parts);
  assert.match(text, /^“So they want every car off the road by next summer\.”/, 'the exact words, quoted');
  assert.match(text, /\nPossible straw man \(Fairly sure, 86%\)\n/);
  assert.match(text, /At 12:04 in the video on youtube\.com/);
  assert.ok(text.includes(DONE.text) && text.includes(`At its strongest: ${DONE.fair}`) && text.includes(`A question to ask: ${DONE.question}`));
  assert.ok(text.endsWith(FOOTER));
  assert.match(FOOTER, /possible fallacy, not a ruling on who is right/i);
  assert.doesNotMatch(text, /[—·]/, 'no em dash, and no middle dot outside the panel');
  assert.match(cardText(cardParts(FLAG(2, { confidence: 0.62 }), DONE, TAB, labels)), /Possible straw man \(Less sure, 62%\)/);
  // Without the explanation (or with the fair parts left out by the API), the one-line reason, and nothing more.
  const bare = cardText(cardParts(FLAG(3), undefined, TAB, labels));
  assert.ok(bare.includes(FLAG(3).explanation));
  assert.doesNotMatch(bare, /At its strongest|A question to ask/);
  assert.doesNotMatch(cardText(cardParts(FLAG(1), DONE, TAB, labels, { ...SHARE_DEFAULTS, fairOnCard: false })), /At its strongest|A question to ask/);
});

test('verdict words never reach a card, and the page title shows only when chosen', () => {
  const ruling = { ...DONE, text: 'The speaker is lying about the other side.', fair: 'Their claim is false.', question: 'Why is the speaker being dishonest?' };
  const parts = cardParts(FLAG(1, { explanation: 'A misleading claim.' }), ruling, TAB, labels);
  assert.equal(parts.reason, 'This may be a possible straw man.');
  assert.equal(parts.fair, null);
  assert.equal(parts.question, null);
  assert.equal(cardParts(FLAG(1), ruling, TAB, labels).reason, FLAG(1).explanation, 'the one-line reason when only the explanation fails');

  assert.doesNotMatch(cardText(cardParts(FLAG(1), DONE, TAB, labels)), /Councillor Smith/, 'site name only, by default');
  assert.match(cardText(cardParts(FLAG(1), DONE, TAB, labels, { ...SHARE_DEFAULTS, title: 'page' })), /on Councillor Smith on the Harbour Street bypass/);
  assert.doesNotMatch(cardText(cardParts(FLAG(1), DONE, TAB, labels, { ...SHARE_DEFAULTS, title: 'none' })), / on youtube\.com/);
  // The list of verdict words is the API's own (proxy/review.js), so the two cannot drift apart.
  const api = readFileSync(new URL('./review.js', import.meta.url), 'utf8').match(/^const VERDICT = (\/.*\/i);$/m)[1];
  assert.equal(VERDICT.toString(), api);
});

test('the summary lists the visible flags in time order, with the overall note, "possible" and the footer', () => {
  const flags = [FLAG(5, { video: { replayable: true, start: 900 } }), FLAG(3, { video: { replayable: true, start: 372 } }), FLAG(8, { hidden: true }), FLAG(9, { video: { replayable: true, start: 600 } })];
  const explanations = new Map([[3, DONE]]);
  const summary = summaryParts(flags, explanations, 'Bluff noticed three possible fallacies.', TAB, labels);
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.cards.map((c) => c.when), ['At 6:12 in the video', 'At 10:00 in the video', 'At 15:00 in the video']);
  const text = summaryText(summary);
  assert.match(text, /^Bluff’s notes on youtube\.com: 3 possible fallacies\n\nBluff noticed three possible fallacies\./);
  assert.equal(text.match(/^\d\. Possible straw man/gm).length, 3);
  assert.ok(text.endsWith(FOOTER));
  assert.doesNotMatch(text, /[—·]/);
  assert.equal(summaryParts(flags, explanations, 'They are all lies.', TAB, labels).overall, null, 'a verdict in the overall note is left out');
});
