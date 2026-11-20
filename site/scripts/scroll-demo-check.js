// Browser checks of the scroll demo on /how-it-works (task P4-04b), in the silent harness (browser.js: headless,
// --mute-audio, the pmset watchdog). The demo video has no sound track either. Run after `npm run build`:
//   node scripts/scroll-demo-check.js [--out <folder for screenshots>]      (from site/)
// It checks, and prints one line each:
// - at 390 and 1440 px wide: the page has no sideways scroll, the laptop fits the width, and a screenshot is
//   taken part-way through the scroll;
// - scrolling plays the demo (the video's time moves with the scroll, and beats are shown);
// - keyboard: Page Down and Space scroll it on as the mouse wheel does, and in reduced motion the Play button is
//   reached with Tab and starts the video with Enter;
// - prefers-reduced-motion: the still laptop with its poster and controls, no tall scroll section, nothing moving
//   until Play.
// Exits non-zero on any failure.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { startSite } from '../test/server.js';
import { openBrowser } from './browser.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/bluff-scroll-check' } } });
  const out = resolve(values.out);
  mkdirSync(out, { recursive: true });
  const site = await startSite();
  const { page, errors, close } = await openBrowser();
  const failures = [];
  const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failures.push(line); };
  const value = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const shot = async (name) => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, name), Buffer.from(data, 'base64'));
  };
  const key = async (k, code, keyCode) => {
    const text = { Enter: '\r', ' ': ' ' }[k];
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: keyCode, ...(text ? { text } : {}) });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: keyCode });
  };
  const open = async (width, height, reduced) => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: 'light' }] });
    const loaded = page.once('Page.loadEventFired');
    await page.send('Page.navigate', { url: `${site.url}/how-it-works` });
    await loaded;
    await sleep(800);
  };
  const demo = `document.querySelector('.scroll-demo')`;
  const scrollToDemoShare = async (share) => value(`(() => { const s = ${demo}; const top = s.getBoundingClientRect().top + scrollY; scrollTo(0, top + (s.offsetHeight - innerHeight) * ${share}); return true; })()`);
  const videoState = `(() => { const v = document.querySelector('.laptop__video'); return { t: v.currentTime, paused: v.paused, ready: v.readyState, controls: v.controls }; })()`;

  try {
    for (const width of [390, 1440]) {
      await open(width, width < 600 ? 844 : 900, false);
      check(await value(`${demo}.classList.contains('scroll-demo--scroll')`), `${width} px: scroll mode`);
      check(await value('document.documentElement.scrollWidth <= innerWidth'), `${width} px: no sideways scroll`);
      check(await value(`document.querySelector('.laptop').getBoundingClientRect().width <= innerWidth`), `${width} px: the laptop fits`);
      await scrollToDemoShare(0.05);
      await sleep(1500);
      const t0 = (await value(videoState)).t;
      await scrollToDemoShare(0.6);
      await sleep(1500);
      const s = await value(videoState);
      check(s.t > t0 + 2 && s.paused, `${width} px: scrolling moves the video on (${t0.toFixed(1)} to ${s.t.toFixed(1)} s), with nothing playing by itself`);
      check(await value(`document.querySelectorAll('.scroll-demo__beat--shown').length >= 1`), `${width} px: beats shown as it plays`);
      await shot(`scroll-${width}.png`);
    }

    // Keyboard, scroll mode: Page Down and Space move the demo on.
    await open(1440, 900, false);
    await scrollToDemoShare(0.05);
    await sleep(1500);
    const before = (await value(videoState)).t;
    await value('document.activeElement.blur(); document.body.focus(); true');
    for (let i = 0; i < 3; i += 1) { await key('PageDown', 'PageDown', 34); await sleep(400); }
    await key(' ', 'Space', 32);
    await sleep(1500);
    const after = (await value(videoState)).t;
    check(after > before + 1, `keyboard: Page Down and Space move the demo on (${before.toFixed(1)} to ${after.toFixed(1)} s)`);

    // Reduced motion: the still laptop, Play by keyboard.
    for (const width of [390, 1440]) {
      await open(width, width < 600 ? 844 : 900, true);
      check(await value(`${demo}.classList.contains('scroll-demo--still')`), `${width} px reduced motion: the still laptop`);
      const tall = await value(`${demo}.offsetHeight <= innerHeight * 1.5`);
      check(tall, `${width} px reduced motion: no tall scroll section`);
      const s = await value(videoState);
      check(s.paused && s.controls, `${width} px reduced motion: paused, with the video's own controls`);
      await value(`document.querySelector('.scroll-demo').scrollIntoView({ block: 'center' }); true`);
      await sleep(400);
      await shot(`reduced-${width}.png`);
    }
    // Tab to Play, then Enter (1440 px, reduced motion still loaded).
    await value('document.activeElement.blur(); scrollTo(0, 0); true');
    let reached = false;
    for (let i = 0; i < 60 && !reached; i += 1) {
      await key('Tab', 'Tab', 9);
      reached = await value(`document.activeElement?.textContent === 'Play the demo'`);
    }
    check(reached, 'keyboard, reduced motion: Tab reaches Play the demo');
    if (reached) {
      check(await value(`(() => { return getComputedStyle(document.activeElement).outlineStyle !== 'none' || getComputedStyle(document.activeElement).boxShadow !== 'none'; })()`), 'keyboard: the focused Play button shows a focus ring');
      await key('Enter', 'Enter', 13);
      await sleep(1500);
      check(!(await value(videoState)).paused, 'keyboard: Enter on Play starts the (muted, soundless) video');
    }
    check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ').slice(0, 200)}` : ''}`);
  } finally {
    await close();
    await site.close();
  }
  console.log(failures.length ? `${failures.length} failed; screenshots in ${out}` : `all passed; screenshots in ${out}`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((error) => { console.log(`scroll-demo-check: ${error.message}`); process.exit(1); });
