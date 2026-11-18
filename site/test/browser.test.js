// The site in a real browser (task P4-06), against the production build, in the silent harness
// (scripts/browser.js: headless, --mute-audio, the pmset watchdog; the pages have no media). One test per risk:
// - a page whose scripts or styles the CSP blocks (every public page, and the 404 page);
// - the hero moving for someone who asked for reduced motion;
// - the hero's Pause control not stopping it, or not starting it again (WCAG 2.2.2), and a pointer resting on
//   the quote from load freezing a reveal (the P4-05 bug);
// - a widget that only works by pointer: hold to compare, the try-it phrases, the deck, the chapter bar, the
//   hotspots and the hidden layer, each driven here by keyboard alone.
// Skipped, with the reason, when no headless browser is installed.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { startSite } from './server.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }

let site;
let browser;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
before(async () => {
  if (browserMissing) return;
  site = await startSite();
  browser = await openBrowser();
});
after(async () => { browser?.close(); await site?.close(); });

const value = async (expression) => {
  const { result, exceptionDetails } = await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
async function open(path, { reduced = false, width = 1440, pointer = null } = {}) {
  browser.errors.length = 0;
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] });
  if (pointer) await browser.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pointer });
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: site.url + path });
  await loaded;
  if (pointer) await browser.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pointer.x + 1, y: pointer.y });
  await value('document.fonts.ready.then(() => true)');
  await value('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
}
const KEYS = { ' ': ['Space', 32, ' '], Enter: ['Enter', 13, '\r'], ArrowRight: ['ArrowRight', 39], ArrowLeft: ['ArrowLeft', 37], Tab: ['Tab', 9] };
const key = async (name, type) => {
  const [code, windowsVirtualKeyCode, text] = KEYS[name];
  await browser.page.send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode, ...(type === 'keyDown' && text ? { text } : {}) });
};
const press = async (name, holdMs = 0) => { await key(name, 'keyDown'); if (holdMs) await wait(holdMs); await key(name, 'keyUp'); await wait(120); };
const until = async (expression, ms = 12000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await value(expression)) return true; await wait(100); }
  return false;
};
const STAGE = "document.querySelector('.hero-anim').innerHTML + '|' + document.getElementById('hero-note').className";

test('no page breaks the CSP or logs an error, the 404 page included', { skip: browserMissing }, async () => {
  for (const path of ['/', '/pricing', '/install', '/how-it-works', '/faq', '/sign-up', '/log-in', '/privacy', '/terms', '/no-such-page']) {
    await open(path);
    await wait(path === '/' ? 1500 : 300);
    assert.deepEqual(await value('window.__csp ?? []'), [], `${path}: CSP violations`);
    const errors = browser.errors.filter((e) => !(path === '/no-such-page' && /status of 404/.test(e)));
    assert.deepEqual(errors, [], `${path}: console or page errors`);
  }
});

test('with reduced motion the hero is the still marked quote, and stays still', { skip: browserMissing }, async () => {
  await open('/', { reduced: true });
  await wait(1200);
  const still = "[document.querySelector('blockquote.hero-quote__words').hidden, document.querySelector('.hero-anim').hidden, document.querySelector('.hero-bar').hidden, document.querySelector('blockquote.hero-quote__words').textContent.replace(/\\s/g, ' ')]";
  const first = await value(still);
  assert.deepEqual(first.slice(0, 3), [false, true, true], 'still quote shown; stage and pause bar hidden');
  assert.match(first[3], /only two choices/);
  await wait(2500);
  assert.deepEqual(await value(still), first, 'nothing changed');
  assert.equal(await value("document.querySelector('.hero-anim').childElementCount"), 0, 'the animation never started');
});

test('the Pause control stops the hero and Play starts it again, by keyboard; a resting pointer never freezes a reveal', { skip: browserMissing }, async () => {
  // A pointer resting on the quote from load: the first quote still arrives whole.
  await open('/', { pointer: { x: 400, y: 400 } });
  assert.ok(await until("document.querySelectorAll('.hero-anim .w.is-on').length > 0 && document.querySelectorAll('.hero-anim .w.is-on').length === document.querySelectorAll('.hero-anim .w').length"), 'every word of the first quote arrives');
  await browser.page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  await value("document.querySelector('.hero-pause').focus()");
  await press('Enter');
  assert.equal(await value("document.querySelector('.hero-pause').getAttribute('aria-pressed')"), 'true');
  assert.equal(await value("document.querySelector('.hero-pause').textContent"), 'Play');
  const before = await value(STAGE);
  await wait(4000); // longer than any step or hold
  assert.equal(await value(STAGE), before, 'nothing moves while paused');
  assert.equal(await value("document.querySelector('.hero-quote').classList.contains('is-paused')"), true, 'the waveform is paused too');

  await press(' ');
  assert.equal(await value("document.querySelector('.hero-pause').getAttribute('aria-pressed')"), 'false');
  // Focus is on the Pause button, inside the figure but not on the quote or note, so the hero resumes.
  assert.ok(await until(`(${STAGE}) !== ${JSON.stringify(before)}`, 9000), 'the hero moves again after Play');
});

test('every widget works from the keyboard alone', { skip: browserMissing }, async () => {
  await open('/', { reduced: true });
  // Hold to compare: hold Space for the less sure note; release for the fairly sure one; a quick press keeps it.
  await value("document.getElementById('hold').focus()");
  await key(' ', 'keyDown');
  await wait(400);
  assert.equal(await value("document.getElementById('hero-note').dataset.sure"), 'less', 'held: less sure');
  await key(' ', 'keyUp');
  await wait(120);
  assert.equal(await value("document.getElementById('hero-note').dataset.sure"), 'fairly', 'released: fairly sure');
  await press('Enter');
  assert.deepEqual(await value("[document.getElementById('hero-note').dataset.sure, document.getElementById('hold').getAttribute('aria-pressed')]"), ['less', 'true'], 'a quick press keeps the less sure note');

  // Try it: a phrase chosen with Enter marks the words and inks the note.
  await value("document.querySelector('[data-pick=b]').focus()");
  await press('Enter');
  assert.deepEqual(await value("[document.querySelector('.try__kind').textContent, document.querySelector('[data-part=b]').className, document.querySelector('[data-pick=b]').getAttribute('aria-pressed')]"),
    ['Possible ad hominem.', 'is-marked', 'true']);

  // The deck: the arrow keys while it has focus, and the buttons.
  await value("document.getElementById('deck').focus()");
  await press('ArrowRight');
  await press('ArrowRight');
  assert.equal(await value("document.getElementById('deck-count').textContent"), '3 of 12');
  await press('ArrowLeft');
  assert.equal(await value("document.getElementById('deck-count').textContent"), '2 of 12');
  assert.equal(await value("document.querySelector('.type-card[data-pos=\"0\"]').getAttribute('aria-label')"), '2 of 12: possible straw man');
  assert.equal(await value("document.querySelectorAll('.type-card:not([inert])').length"), 1, 'only the top card is reachable');
  await value("document.getElementById('deck-next').focus()");
  await press('Enter');
  assert.equal(await value("document.getElementById('deck-count').textContent"), '3 of 12');

  // The chapter bar: Enter on a chapter moves to it and marks it current.
  await value("document.querySelector('.chapters a[href=\"#ch-explain\"]').focus()");
  await press('Enter');
  assert.ok(await until("document.querySelector('.chapters a[aria-current=step]')?.textContent === 'Explain'", 4000), 'Explain is the current chapter');

  // A hotspot shows its note on keyboard focus (Tab gives keyboard focus, so :focus-visible applies); the
  // next passage, reached with Tab, lifts to show its reason.
  await value("document.querySelector('.hotspot--3').focus()");
  await press('Tab');
  assert.deepEqual(await value("[document.activeElement.className, getComputedStyle(document.activeElement.nextElementSibling).opacity]"), ['hotspot hotspot--4', '1']);
  await value("document.querySelector('.layer').focus()");
  await press('Tab');
  assert.equal(await value("document.activeElement === document.querySelectorAll('.layer')[1]"), true);
  assert.notEqual(await value("getComputedStyle(document.activeElement.querySelector('.layer__words')).transform"), 'none', 'the passage lifts');
});
