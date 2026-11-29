// Moment cards and the after-debate summary (task P4-19; design: docs/P4-19_MOMENT_CARDS.md). Everything is
// made here in the side panel, from what it already holds: no request, no storage, no model call. A card goes
// only where the person pastes or saves it.
//
// Sharing is off until Lewis and a solicitor sign off the wording (P4-19d): the panel shows the share buttons
// only when chrome.storage.local has shareCards: true. The defaults below are the recommended ones, each
// switchable here.
export const SHARE_DEFAULTS = {
  title: 'site', // 'site' (the site's name only), 'page' (the page's own title) or 'none'
  fairOnCard: true, // the fair version and the question to ask, when the flag has them
  formats: ['text', 'image'],
};

// AI disclosure (task L-02; EU AI Act Art. 50): every generated text is labelled where it is shown, and card
// and summary images also carry machine-readable marking (markPng, below).
export const AI_LABEL = 'Made by AI (Bluff)';

export const TRANSCRIPT_NOTE = 'Automatic transcript, may contain errors.';

// The footer, for one note or a list: "A possible weak step" when a note is of another kind (task P4-22g).
export const footer = (labels, flagOrList) => `Bluff suggests; it does not judge. ${labels.notRuling(flagOrList)} Words are transcribed automatically and may be misheard.`;

// The same wording check as proxy/wording.js (a test keeps the two equal). A reason that uses one is
// replaced on a card by a plain line that only names the possible fallacy.
export const VERDICT = /\b(wrong|incorrect|false(hood)?|untrue|lies?|lied|lying|liars?|dishonest\w*|misleading|misled|deceiv\w*|deceptive|verdict|ruling|stupid|idiot\w*|fool\w*|ignorant|hypocri\w*|propaganda|disinformation|misinformation|fake|corrupt\w*|crook\w*|fraud\w*|cheat\w*|con (artist|man|men)|manipulat\w*|untrustworthy|bad faith|scam\w*|shameless\w*|disgrace\w*|evad(e|ed|es|ing)|evasion|evasive|refused to answer|unproven|made up|baseless|dubious|bogus)\b/i;
export const FALLACY_NAMES_IN_TEXT = /\bfalse (dilemma|dichotomy|choice)s?\b/gi;
export const rulesOnSomeone = (text) => typeof text === 'string' && VERDICT.test(text.replace(FALLACY_NAMES_IN_TEXT, ''));
const safe = (text) => typeof text === 'string' && text.trim() !== '' && !rulesOnSomeone(text);

// The site's name from a page address: "www.youtube.com" -> "youtube.com". Null for anything not http(s).
export function siteName(url) {
  try {
    const u = new URL(url);
    if (!['https:', 'http:'].includes(u.protocol)) return null;
    return u.hostname.replace(/^www\./, '');
  } catch { return null; }
}

// The link to the moment: YouTube addresses get t=<seconds>s; any other https page is linked as it is (the
// text says the time). Never anything but https, and never the quote or the note in the address.
export function momentLink(url, seconds) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const t = Math.max(0, Math.floor(seconds ?? 0));
  const host = u.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtube.com' && u.pathname === '/watch' && u.searchParams.get('v')) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(u.searchParams.get('v'))}&t=${t}s`;
  }
  if (host === 'youtu.be' && u.pathname.length > 1) return `https://youtu.be/${encodeURIComponent(u.pathname.slice(1))}?t=${t}s`;
  u.hash = '';
  return u.href;
}

// Where the card says the moment came from, by the title setting.
function source(tab, settings) {
  if (settings.title === 'none') return null;
  if (settings.title === 'page' && tab?.title) return tab.title;
  return siteName(tab?.url);
}

// The parts of one card: what both the text and the image show. labels: globalThis.BluffLabels.
export function cardParts(flag, explanation, tab, labels, settings = SHARE_DEFAULTS) {
  const replayable = flag.video?.replayable === true;
  const seconds = replayable ? flag.video.start : null;
  const confidence = labels.confidenceLabel(flag.confidence, flag.label);
  const done = explanation?.status === 'done';
  const reason = [done ? explanation.text : null, flag.explanation].find(safe) ?? `This may be a possible ${flag.fallacy}.`;
  const fair = settings.fairOnCard && done && safe(explanation.fair) ? explanation.fair : null;
  const question = settings.fairOnCard && done && safe(explanation.question) ? explanation.question : null;
  return {
    quote: flag.quote,
    title: `Possible ${flag.fallacy}`,
    confidence: confidence.text.replace(' · ', ', '), // "Fairly sure, 86%": no middle dot outside the panel
    lower: confidence.lower,
    when: replayable ? `At ${labels.clock(seconds)} in the video` : `At ${labels.clock(flag.sinceStart ?? 0)} into listening`,
    source: source(tab, settings),
    link: replayable ? momentLink(tab?.url, seconds) : null,
    reason, fair, question,
    footer: footer(labels, flag),
  };
}

// The card as plain text, for the clipboard.
export function cardText(parts) {
  const lines = [`“${parts.quote}”`, TRANSCRIPT_NOTE, '', `${parts.title} (${parts.confidence})`];
  lines.push([parts.when, parts.source && `on ${parts.source}`].filter(Boolean).join(' '));
  if (parts.link) lines.push(parts.link);
  lines.push('', parts.reason);
  if (parts.fair) lines.push('', `At its strongest: ${parts.fair}`);
  if (parts.question) lines.push('', `A question to ask: ${parts.question}`);
  lines.push('', `${AI_LABEL}. ${parts.footer}`);
  return lines.join('\n');
}

// The after-debate summary as plain text: every visible flag in time order, with the overall note.
export function summaryParts(flags, explanations, overallText, tab, labels, settings = SHARE_DEFAULTS) {
  const at = (f) => (f.video?.replayable ? f.video.start : f.sinceStart ?? 0);
  const cards = flags.filter((f) => !f.hidden).sort((a, b) => at(a) - at(b))
    .map((f) => cardParts(f, explanations.get(f.id), tab, labels, settings));
  const shown = flags.filter((f) => !f.hidden);
  return { cards, overall: safe(overallText) ? overallText : null, source: source(tab, settings), count: cards.length,
    noun: labels.noteNoun(shown), footer: footer(labels, shown) };
}

export function summaryText(summary) {
  const head = `Bluff’s notes${summary.source ? ` on ${summary.source}` : ''}: ${summary.count} possible ${summary.noun}`;
  const lines = [head];
  if (summary.overall) lines.push('', summary.overall);
  summary.cards.forEach((c, i) => {
    lines.push('', `${i + 1}. ${c.title} (${c.confidence}), ${c.when.charAt(0).toLowerCase()}${c.when.slice(1)}`, `“${c.quote}”`, TRANSCRIPT_NOTE);
    if (c.link) lines.push(c.link);
    lines.push(c.reason);
    if (c.fair) lines.push(`At its strongest: ${c.fair}`);
    if (c.question) lines.push(`A question to ask: ${c.question}`);
  });
  lines.push('', `${AI_LABEL}. ${summary.footer}`);
  return lines.join('\n');
}

// ---- Images: drawn on a canvas, text as text. Light paper always, so a shared card looks the same everywhere.
const INK = '#1f1c17';
const MUTED = '#5c564c';
const PAPER = '#f7f5f0';
const CARD = '#fffdf9';
const OCHRE = '#9a5508';
const SERIF = 'ui-serif, "New York", Georgia, "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const CARD_WIDTH = 1200;
const PAD = 72;

// Splits text into lines that fit width with the context's current font.
export function wrap(g, text, width) {
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

// Draws blocks top to bottom and returns the height used; with draw false it only measures.
function layout(g, blocks, width, draw) {
  let y = 0;
  for (const b of blocks) {
    y += b.before ?? 0;
    g.font = b.font;
    const lines = wrap(g, b.text, width);
    for (const line of lines) {
      y += b.lineHeight;
      if (draw) {
        g.fillStyle = b.color;
        g.fillText(line, PAD, y - b.lineHeight * 0.28);
        if (b.mark) { // the ochre mark under the speaker's words, line by line
          g.fillStyle = OCHRE;
          g.fillRect(PAD, y - b.lineHeight * 0.12, g.measureText(line).width, 3);
        }
      }
    }
  }
  return y;
}

function cardBlocks(parts) {
  const blocks = [
    { text: `“${parts.quote}”`, font: `italic 44px ${SERIF}`, lineHeight: 60, color: INK, mark: true },
    { text: TRANSCRIPT_NOTE, font: `20px ${SANS}`, lineHeight: 30, color: MUTED, before: 6 },
    { text: `${parts.title} (${parts.confidence})`, font: `600 30px ${SANS}`, lineHeight: 40, color: INK, before: 36 },
    { text: [parts.when, parts.source && `on ${parts.source}`].filter(Boolean).join(' '), font: `24px ${SANS}`, lineHeight: 34, color: MUTED, before: 4 },
    { text: parts.reason, font: `26px ${SANS}`, lineHeight: 38, color: INK, before: 24 },
  ];
  if (parts.fair) blocks.push({ text: 'At its strongest', font: `600 22px ${SANS}`, lineHeight: 32, color: MUTED, before: 22 }, { text: parts.fair, font: `24px ${SANS}`, lineHeight: 36, color: INK });
  if (parts.question) blocks.push({ text: 'A question to ask', font: `600 22px ${SANS}`, lineHeight: 32, color: MUTED, before: 18 }, { text: parts.question, font: `italic 24px ${SANS}`, lineHeight: 36, color: INK });
  return blocks;
}

// Paints one image from groups of blocks (one group per card), with the wordmark at the top and the footer.
function paint(canvas, groups, heading, footerText) {
  const g = canvas.getContext('2d');
  const width = CARD_WIDTH - PAD * 2;
  const head = [{ text: 'Bluff', font: `600 34px ${SANS}`, lineHeight: 44, color: INK }];
  if (heading) head.push({ text: heading, font: `24px ${SANS}`, lineHeight: 34, color: MUTED, before: 8 });
  const footer = [{ text: `${AI_LABEL}. ${footerText}`, font: `20px ${SANS}`, lineHeight: 30, color: MUTED }];
  const inner = width - 48 * 2; // the card's padding on both sides
  const heights = groups.map((blocks) => layout(g, blocks, inner, false) + 48 * 2);
  const total = PAD + layout(g, head, width, false) + 32 + heights.reduce((a, h) => a + h + 24, 0) + layout(g, footer, width, false) + PAD;
  canvas.width = CARD_WIDTH;
  canvas.height = Math.ceil(Math.max(630, total));
  g.fillStyle = PAPER;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.save(); g.translate(0, PAD); const headHeight = layout(g, head, width, true); g.restore();
  g.font = `600 34px ${SANS}`;
  g.fillStyle = OCHRE;
  g.fillRect(PAD + g.measureText('B').width + 2, PAD + 44 - 6, g.measureText('luff').width, 3); // the wordmark's rule
  let y = PAD + headHeight + 32;
  groups.forEach((blocks, i) => {
    g.fillStyle = CARD;
    g.strokeStyle = '#e2ded4';
    g.lineWidth = 2;
    g.beginPath(); g.roundRect(PAD, y, width, heights[i], 12); g.fill(); g.stroke();
    g.save(); g.translate(48, y + 48); layout(g, blocks, inner, true); g.restore();
    y += heights[i] + 24;
  });
  g.save(); g.translate(0, y); layout(g, footer, width, true); g.restore();
  return canvas;
}

export function drawCard(canvas, parts) {
  return paint(canvas, [cardBlocks(parts)], null, parts.footer);
}

export function drawSummary(canvas, summary) {
  const heading = `${summary.count} possible ${summary.noun}${summary.source ? ` on ${summary.source}` : ''}`;
  const groups = summary.cards.map((c) => cardBlocks(c));
  if (summary.overall) groups.unshift([{ text: summary.overall, font: `26px ${SANS}`, lineHeight: 38, color: INK }]);
  return paint(canvas, groups, heading, summary.footer);
}

// ---- Machine-readable marking (task L-02; EU AI Act Art. 50(2)): an XMP packet in a PNG iTXt chunk, right
// after the header, saying the image is AI-made in IPTC's vocabulary (DigitalSourceType trainedAlgorithmicMedia).
// The URIs below are names in that vocabulary, not addresses anything is sent to.
export const AI_XMP = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
  + '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/"'
  + ' Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia" xmp:CreatorTool="Bluff"/>'
  + '</rdf:RDF></x:xmpmeta>';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// The PNG's bytes with the marking added after IHDR. Anything that is not a PNG is returned unchanged.
export function markPng(png) {
  const bytes = png instanceof Uint8Array ? png : new Uint8Array(png);
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || signature.some((b, i) => bytes[i] !== b)) return bytes;
  const ihdrEnd = 8 + 4 + 4 + 13 + 4;
  const enc = new TextEncoder();
  // iTXt: keyword, null, compression flag 0, method 0, language "", null, translated keyword "", null, text.
  const data = new Uint8Array([...enc.encode('XML:com.adobe.xmp'), 0, 0, 0, 0, 0, ...enc.encode(AI_XMP)]);
  const typeAndData = new Uint8Array([...enc.encode('iTXt'), ...data]);
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(typeAndData, 4);
  view.setUint32(8 + data.length, crc32(typeAndData));
  const out = new Uint8Array(bytes.length + chunk.length);
  out.set(bytes.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(bytes.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return out;
}
