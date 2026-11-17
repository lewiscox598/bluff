'use client';
// The home page's interactive parts (task P4-06, from design/prototype/prototype.js): the demo's chapter bar,
// "mark the weak step yourself", and the deck of the twelve. Each works by pointer and by keyboard, and none
// needs motion to be understood: with reduced motion the same states show, without the movement.
import { useEffect, useRef, useState } from 'react';

const CHAPTERS = [['ch-listen', 'Listen'], ['ch-flag', 'Flag'], ['ch-jump', 'Jump back'], ['ch-explain', 'Explain']];

// Scroll-driven when the browser supports it and the visitor has not asked for reduced motion.
const scrollDriven = () => CSS.supports('animation-timeline: view()') && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// The chapter bar: the current step from the scroll position (or from the visible caption, when still).
// In the scroll-driven demo a chapter is a point in its scroll, so a link scrolls there instead of jumping.
export function Chapters() {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const demo = document.getElementById('demo');
    const captions = CHAPTERS.map(([id]) => document.getElementById(id));
    const update = () => {
      if (scrollDriven()) {
        const r = demo.getBoundingClientRect();
        const span = r.height - innerHeight;
        const progress = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
        setCurrent(Math.min(3, Math.floor(progress * 4)));
        return;
      }
      let at = 0;
      captions.forEach((c, i) => { if (c.getBoundingClientRect().top < innerHeight * 0.45) at = i; });
      setCurrent(at);
    };
    let queued = false;
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; update(); }); } };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', update);
    update();
    return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', update); };
  }, []);
  const go = (i) => (e) => {
    if (!scrollDriven()) return;
    e.preventDefault();
    const demo = document.getElementById('demo');
    const top = demo.getBoundingClientRect().top + scrollY;
    scrollTo({ top: top + (demo.offsetHeight - innerHeight) * ((i + 0.5) / 4), behavior: 'smooth' });
  };
  return (
    <nav className="chapters" aria-label="Demo chapters">
      <ol>
        {CHAPTERS.map(([id, label], i) => (
          <li key={id}><a href={`#${id}`} aria-current={i === current ? 'step' : undefined} onClick={go(i)}>{label}</a></li>
        ))}
      </ol>
    </nav>
  );
}

// Mark the weak step yourself: select words in the quote, or choose a phrase; the margin note answers.
const PARTS = [
  ['a', '“Every expert I’ve asked agrees with me,', '“Every expert I’ve asked agrees with me”',
    'Possible appeal to authority, but not the weak step here.', 'Unnamed experts agreeing is thin support, but the bigger jump comes next. Try the middle words.'],
  ['b', 'so anyone who disagrees simply doesn’t understand the subject.', '“so anyone who disagrees simply doesn’t understand”',
    'Possible ad hominem.', 'It dismisses everyone who disagrees as not understanding, instead of answering what they say.'],
  ['c', 'The figures speak for themselves.”', '“The figures speak for themselves”',
    'Not a weak step on its own.', 'It is a claim about the figures. Whether it holds depends on the figures, not on the reasoning. Try the middle words.'],
];

export function TryIt() {
  const [picked, setPicked] = useState(null);
  const [inks, setInks] = useState(0); // a new key restarts the ink-in
  const quote = useRef(null);
  const pick = (key) => { setPicked(key); setInks((n) => n + 1); };
  // A selection inside the quote: the part it covers most.
  const fromSelection = () => {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    if (!quote.current.contains(range.commonAncestorContainer)) return;
    let best = null;
    let most = 0;
    for (const el of quote.current.querySelectorAll('[data-part]')) {
      if (!range.intersectsNode(el)) continue;
      const part = document.createRange();
      part.selectNodeContents(el);
      const overlap = document.createRange();
      const startsLater = range.compareBoundaryPoints(Range.START_TO_START, part) > 0;
      overlap.setStart(startsLater ? range.startContainer : part.startContainer, startsLater ? range.startOffset : part.startOffset);
      const endsSooner = range.compareBoundaryPoints(Range.END_TO_END, part) < 0;
      overlap.setEnd(endsSooner ? range.endContainer : part.endContainer, endsSooner ? range.endOffset : part.endOffset);
      const length = overlap.toString().trim().length;
      if (length > most) { most = length; best = el.dataset.part; }
    }
    if (best) pick(best);
  };
  const chosen = PARTS.find(([key]) => key === picked);
  return (
    <>
      <div className="try">
        <blockquote className="try__quote speech" ref={quote} onMouseUp={fromSelection} onKeyUp={fromSelection} onTouchEnd={() => setTimeout(fromSelection, 50)}>
          {PARTS.map(([key, words], i) => (
            <span key={key}>{i ? ' ' : ''}<span data-part={key} className={picked === key ? 'is-marked' : undefined}>{words}</span></span>
          ))}
        </blockquote>
        <div className={`try__note${chosen ? ' is-inked' : ''}`} aria-live="polite">
          <svg className="leader" aria-hidden="true" viewBox="0 0 100 2" preserveAspectRatio="none"><line x1="0" y1="1" x2="100" y2="1" /></svg>
          <p className="try__kind" key={`k${inks}`}>{chosen ? chosen[3] : 'Your note will appear here.'}</p>
          <p className="try__reason" key={`r${inks}`}>{chosen ? chosen[4] : 'Choose some words first.'}</p>
        </div>
      </div>
      <div className="try__chips" role="group" aria-label="Or choose a phrase">
        {PARTS.map(([key, , label]) => (
          <button key={key} type="button" data-pick={key} aria-pressed={picked === key} onClick={() => pick(key)}>{label}</button>
        ))}
      </div>
    </>
  );
}

// The twelve, as a deck: the buttons, the arrow keys while the deck has focus, or a flick.
export function Deck({ types }) {
  const [at, setAt] = useState(0);
  const startX = useRef(null);
  const go = (step) => setAt((n) => (n + step + types.length) % types.length);
  return (
    <div className="deck" id="deck" tabIndex={0} role="region" aria-roledescription="card deck"
      aria-label="The twelve fallacy types. Use the left and right arrow keys, or the buttons."
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      }}>
      <div className="deck__cards"
        onPointerDown={(e) => { startX.current = e.clientX; }}
        onPointerUp={(e) => { if (startX.current !== null && Math.abs(e.clientX - startX.current) > 40) go(e.clientX < startX.current ? 1 : -1); startX.current = null; }}>
        {types.map(([name, plain, example], i) => {
          const d = i - at;
          const pos = d < 0 ? 'gone' : d > 2 ? 'hidden' : String(d);
          return (
            <article key={name} className={`type-card type-card--z${d < 0 ? 0 : Math.max(0, 3 - d)}`} data-pos={pos} inert={d !== 0}
              aria-label={`${i + 1} of ${types.length}: possible ${name.toLowerCase()}`}>
              <div><p className="type-card__name">Possible {name.toLowerCase()}</p><p className="type-card__plain">{plain}</p></div>
              <p className="type-card__example speech">{example}</p>
            </article>
          );
        })}
      </div>
      <div className="deck__controls">
        <button type="button" id="deck-prev" aria-label="Previous type" onClick={() => go(-1)}>Previous</button>
        <p className="deck__count num" id="deck-count" aria-live="polite">{at + 1} of {types.length}</p>
        <button type="button" id="deck-next" aria-label="Next type" onClick={() => go(1)}>Next</button>
      </div>
    </div>
  );
}
