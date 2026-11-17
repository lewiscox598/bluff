'use client';
// The home page's opening (task P4-06, from design/prototype/ P4-03 to P4-05): the marked quote as the hero,
// with Bluff's margin note beside it and hold-to-compare under the note.
//
// The server renders the still version: one quote, marked, and its note. After hydration, unless the visitor
// asks for reduced motion, the hero animates. A waveform resolves into the first quote once, then quotes from
// other settings rotate, each wiped in like ink, marked, and annotated. The animation writes only into its own
// stage element, which React renders empty and never touches again; the note is React state.
//
// Pausing (WCAG 2.2.2, as the motion runs for more than 5 s): the Pause button stops everything until pressed
// again. Hover or focus on the quote or the note holds the current quote, but only once it is whole, so a
// pointer resting there on load never freezes a reveal halfway (the P4-05 fix).
// No inline style attributes (the CSP): the waveform's heights are set through the CSSOM, which it allows.
import { useEffect, useRef, useState } from 'react';

// Invented examples, attributed to nobody: three settings, three different fallacies.
const QUOTES = [
  {
    setting: 'A debate in parliament',
    text: '“If we don’t pass this bill tonight, by next year there won’t be a single library left in this country.”',
    mark: 'there won’t be a single library left',
    kind: 'Possible slippery slope', time: '14:21',
    fairly: ['It jumps from one vote to the loss of every library, without showing the steps between.', 'Fairly sure, 84%'],
    less: ['This may leap from one vote to an extreme end. Listen for whether the steps between are explained.', 'Less sure, 73%'],
  },
  {
    setting: 'A television interview',
    text: '“My opponent has never run a business, so his economic plan simply can’t work.”',
    mark: 'so his economic plan simply can’t work',
    kind: 'Possible ad hominem', time: '6:48',
    fairly: ['Whether he has run a business says nothing about whether the plan adds up.', 'Fairly sure, 88%'],
    less: ['This may judge the plan by the person. Listen for whether the plan itself is ever discussed.', 'Less sure, 71%'],
  },
  {
    setting: 'A podcast',
    text: '“Everyone I’ve spoken to hates the new scheme, so it’s clearly a failure.”',
    mark: 'so it’s clearly a failure',
    kind: 'Possible hasty generalisation', time: '32:05',
    fairly: ['The people one person has spoken to may not be everyone the scheme affects.', 'Fairly sure, 82%'],
    less: ['A few conversations may not show what most people think. Listen for any wider evidence.', 'Less sure, 70%'],
  },
];

// The still hero's note.
const STILL_NOTE = {
  kind: 'Possible false dilemma', time: '12:02',
  fairly: ['Only two options are offered. Mending the bridge properly, or running more buses, might also be possible.', 'Fairly sure, 86%'],
  less: ['This may offer only two options. Listen for whether any others come up before deciding.', 'Less sure, 72%'],
};

const QUICK_MS = 250; // a press shorter than this switches the note and keeps it

export function HeroOpening() {
  const [animated, setAnimated] = useState(false);
  const [paused, setPaused] = useState(false);
  const [note, setNote] = useState(STILL_NOTE);
  const [phase, setPhase] = useState('still'); // still | waiting | inking
  const [inkKey, setInkKey] = useState(0); // a new key restarts the ink-in
  const stage = useRef(null);
  const b = useRef(null);
  const holds = useRef({ button: false, hover: false, focus: false });

  // Hold to compare: press and hold shows the less sure note; a quick press switches it and keeps it.
  const [sure, setSure] = useState('fairly');
  const [pinned, setPinned] = useState(false);
  const downAt = useRef(0);
  const press = () => { downAt.current = performance.now(); setSure('less'); };
  const release = () => {
    if (!downAt.current) return;
    const quick = performance.now() - downAt.current < QUICK_MS;
    downAt.current = 0;
    const next = quick ? !pinned : pinned;
    setPinned(next);
    setSure(next ? 'less' : 'fairly');
  };
  const holding = downAt.current !== 0 && sure === 'less';
  const holdLabel = pinned ? 'Showing the less sure note: press to switch back'
    : sure === 'less' ? 'Release to see the fairly sure note' : 'Hold to see a less sure note';

  const togglePause = () => {
    holds.current.button = !holds.current.button;
    setPaused(holds.current.button);
  };
  const hover = (on) => () => { holds.current.hover = on; };
  const focus = (on) => (e) => { if (on || !e.currentTarget.contains(e.relatedTarget)) holds.current.focus = on; };

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let stopped = false;
    const timers = new Set();
    const tick = () => new Promise((resolve, reject) => {
      const t = setTimeout(() => { timers.delete(t); if (stopped) reject(new Error('stopped')); else resolve(); }, 50);
      timers.add(t);
    });
    // A reveal step waits on the button only; a hold (the whole quote, read) also waits on hover and focus.
    const wait = async (ms, held) => {
      let left = ms;
      while (left > 0) {
        await tick();
        if (!(held() || holds.current.button)) left -= 50;
      }
    };
    const sleep = (ms) => wait(ms, () => false);
    const hold = (ms) => wait(ms, () => holds.current.hover || holds.current.focus);

    const words = stage.current;
    function render(q, hidden) {
      words.replaceChildren();
      const lead = document.createElement('span');
      lead.className = 'hero-quote__lead';
      lead.textContent = q.setting;
      const quote = document.createElement('span');
      quote.className = 'hero-quote__mark hero-anim__quote';
      const markWords = q.mark.split(' ');
      const all = q.text.split(' ');
      const bare = (w) => w.replace(/[“”.,]/g, '');
      const start = all.findIndex((_, i) => markWords.every((m, j) => bare(all[i + j] ?? '') === bare(m)));
      all.forEach((w, i) => {
        const span = document.createElement('span');
        span.className = 'w';
        if (i >= start && i < start + markWords.length) span.classList.add('w--mark');
        if (i === start + markWords.length - 1) span.classList.add('w--mark-end');
        if (!hidden) span.classList.add('is-on');
        span.textContent = w;
        quote.append(span, i < all.length - 1 ? ' ' : '');
      });
      words.append(lead, ' ', quote);
      return { quote, spans: [...quote.querySelectorAll('.w')], marked: [...quote.querySelectorAll('.w--mark')], share: [start / all.length, (start + markWords.length) / all.length] };
    }
    // Hold the height of the longest quote, so nothing below the hero moves as the quotes change.
    function reserve() {
      const probe = words.cloneNode(false);
      probe.classList.add('hero-anim__probe');
      probe.setAttribute('aria-hidden', 'true');
      words.after(probe);
      const saved = [...words.childNodes];
      let tallest = 0;
      for (const q of QUOTES) {
        render(q, false);
        probe.replaceChildren(...[...words.childNodes].map((n) => n.cloneNode(true)));
        tallest = Math.max(tallest, probe.offsetHeight);
      }
      words.replaceChildren(...saved);
      probe.remove();
      words.style.minHeight = `${tallest}px`;
    }
    const showNote = (q) => { setNote(q); setPhase('inking'); setInkKey((k) => k + 1); };
    const hideNote = () => setPhase('waiting');
    const mark = async (marked) => { for (const w of marked) { w.classList.add('is-marked'); await sleep(90); } };
    const pulse = async () => {
      b.current.classList.remove('is-pulsing');
      void b.current.offsetWidth;
      b.current.classList.add('is-pulsing');
      await sleep(500);
    };
    const wipeOut = async (quote) => {
      quote.classList.add('is-wiping', 'is-in');
      void quote.offsetWidth;
      quote.classList.add('is-out');
      hideNote();
      await sleep(750);
    };

    // Sound to words, once: a waveform runs, then folds away just ahead of the words arriving.
    async function soundToWords(q) {
      const { quote, spans, marked, share } = render(q, true);
      const wave = document.createElement('span');
      wave.className = 'wave';
      wave.setAttribute('aria-hidden', 'true');
      const N = 56;
      for (let i = 0; i < N; i += 1) {
        const bar = document.createElement('i');
        bar.style.setProperty('--h', (0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43))).toFixed(2));
        bar.style.setProperty('--d', `${(i % 9) * -110}ms`);
        if (i / N >= share[0] && i / N < share[1]) bar.classList.add('is-weak');
        wave.append(bar);
      }
      quote.prepend(wave);
      await sleep(2000);
      [...wave.children].forEach((x, i) => { x.style.transitionDelay = `${i * 11}ms`; x.classList.add('is-done'); });
      await sleep(150);
      for (const w of spans) { w.classList.add('is-on'); await sleep(110); }
      await sleep(400);
      wave.remove();
      await mark(marked);
      await pulse();
      showNote(q);
      await hold(3600);
      await wipeOut(quote);
    }
    // The rotating debates: each wiped in, marked and annotated, about every 6 s.
    async function debate(q) {
      const { quote, marked } = render(q, false);
      quote.classList.add('is-wiping');
      void quote.offsetWidth;
      quote.classList.add('is-in');
      await sleep(950);
      await mark(marked);
      await pulse();
      showNote(q);
      await hold(3600);
      await wipeOut(quote);
    }

    setAnimated(true);
    setPhase('waiting');
    let resizing;
    const onResize = () => { clearTimeout(resizing); resizing = setTimeout(reserve, 150); };
    (async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // the stage is shown
      if (stopped) return;
      reserve();
      document.fonts.ready.then(() => { if (!stopped) reserve(); });
      addEventListener('resize', onResize);
      await soundToWords(QUOTES[0]);
      for (let i = 1; ; i = (i + 1) % QUOTES.length) await debate(QUOTES[i]);
    })().catch(() => {}); // stopped: the component went away
    return () => {
      stopped = true;
      timers.forEach(clearTimeout);
      clearTimeout(resizing);
      removeEventListener('resize', onResize);
    };
  }, []);

  const meta = note[sure][1];
  return (
    <>
      <figure className={`hero-quote${paused ? ' is-paused' : ''}`}>
        <div className="hero-bar" hidden={!animated}>
          <span className="hero-b" ref={b} aria-hidden="true"><span className="hero-b__letter">B</span></span>
          <button type="button" className="hero-pause" aria-pressed={paused} onClick={togglePause}>{paused ? 'Play' : 'Pause'}</button>
        </div>
        <blockquote className="hero-quote__words" hidden={animated}>
          <span className="hero-quote__lead">“We patch the old bridge, or we watch this town fall apart.”</span>{' '}
          <span className="hero-quote__mark">“Those are the only <span className="inked">two{' '}choices.<svg className="underline" aria-hidden="true" viewBox="0 0 400 24" preserveAspectRatio="none"><path d="M3 15 C 60 9, 110 18, 170 12 S 290 8, 340 13 S 385 15, 397 10" /></svg></span>”</span>
        </blockquote>
        <div className="hero-quote__words hero-anim" ref={stage} hidden={!animated} onMouseEnter={hover(true)} onMouseLeave={hover(false)} />
        <figcaption className="hero-quote__source">{animated ? 'Invented for this page' : 'A councillor, invented for this page'}</figcaption>
      </figure>
      <aside className={`hero-note${animated ? ' hero-note--live' : ''}`} aria-labelledby="hero-note-kind"
        onMouseEnter={hover(true)} onMouseLeave={hover(false)} onFocus={focus(true)} onBlur={focus(false)}>
        <svg className="hero-note__leader" aria-hidden="true" viewBox="0 0 2 100" preserveAspectRatio="none"><line x1="1" y1="0" x2="1" y2="100" /></svg>
        <div key={inkKey} className={`hero-note__card is-${phase}`} id="hero-note" data-sure={sure}>
          <p className="hero-note__kind" id="hero-note-kind">{note.kind}</p>
          <p className="hero-note__reason">{note[sure][0]}</p>
          <p className="hero-note__meta"><span>{meta}</span><span className="num">{note.time}</span></p>
        </div>
        <button type="button" className={`hold${holding ? ' is-holding' : ''}`} id="hold" aria-pressed={pinned} aria-controls="hero-note"
          onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); press(); } }}
          onPointerUp={release} onPointerCancel={release}
          onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(); } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } }}
          onClick={(e) => e.preventDefault()}>{holdLabel}</button>
        <p className="hold__hint">Press and hold, or press once to switch.</p>
      </aside>
    </>
  );
}
