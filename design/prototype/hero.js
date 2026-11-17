// Task P4-04: three animated heroes for the prototype, chosen with ?hero=1, 2 or 3 (no parameter: the still
// hero). DOM, SVG and CSS only; no sound, no video. Motion uses --ease-ink (prototype.css).
//   1 Live captions:    words arrive one by one, the weak step is marked, the B pulses, the note inks in.
//   2 Sound to words:   a waveform runs, then resolves into the quote, which is marked and annotated.
//   3 Rotating debates: one quote at a time from a different setting, wiped in with ink, every 6 s or so.
// Each loops over three invented quotes. It pauses on hover or focus anywhere in the opening, and the Pause
// button stops it until pressed again (WCAG 2.2.2: the motion lasts more than 5 s). With reduced motion it
// does nothing, so the still marked quote stays. The margin note (and its hold to compare) follows the quote.
(() => {
  const variant = new URLSearchParams(location.search).get('hero');
  const switcher = [...document.querySelectorAll('.hero-switch a')];
  switcher.forEach((a) => {
    const v = new URL(a.href).searchParams.get('hero');
    if ((v ?? null) === variant || (!v && !variant)) a.setAttribute('aria-current', 'page');
  });
  if (!['1', '2', '3'].includes(variant) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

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

  const opening = document.querySelector('.opening');
  const figure = document.getElementById('hero-quote');
  const bar = figure.querySelector('.hero-bar');
  const b = figure.querySelector('.hero-b');
  const pause = document.getElementById('hero-pause');
  const card = document.getElementById('hero-note');
  document.documentElement.classList.add('hero-animated');
  bar.hidden = false;

  // ---- Pausing: the button, hover or focus. Waits count only while nothing pauses.
  let byButton = false;
  let byHover = false;
  let byFocus = false;
  const paused = () => byButton || byHover || byFocus;
  const sync = () => figure.classList.toggle('is-paused', paused());
  pause.addEventListener('click', () => {
    byButton = !byButton;
    pause.setAttribute('aria-pressed', String(byButton));
    pause.textContent = byButton ? 'Play' : 'Pause';
    sync();
  });
  opening.addEventListener('mouseenter', () => { byHover = true; sync(); });
  opening.addEventListener('mouseleave', () => { byHover = false; sync(); });
  // The pause button itself does not count as focus pausing, so pressing Play resumes at once.
  opening.addEventListener('focusin', (e) => { byFocus = e.target !== pause; sync(); });
  opening.addEventListener('focusout', (e) => { if (!opening.contains(e.relatedTarget)) { byFocus = false; sync(); } });
  const sleep = async (ms) => {
    let left = ms;
    while (left > 0) {
      await new Promise((r) => setTimeout(r, 50));
      if (!paused()) left -= 50;
    }
  };

  // ---- The quote, as word spans; the marked words carry the ochre rule.
  const words = figure.querySelector('.hero-quote__words');
  const source = figure.querySelector('.hero-quote__source');
  words.classList.add('hero-anim', `hero-anim--${variant}`);
  source.textContent = 'Invented for this page';
  function render(q, hidden) {
    words.textContent = '';
    const lead = document.createElement('span');
    lead.className = 'hero-quote__lead';
    lead.textContent = q.setting;
    const quote = document.createElement('span');
    quote.className = 'hero-quote__mark hero-anim__quote';
    const markWords = q.mark.split(' ');
    const all = q.text.split(' ');
    const start = all.findIndex((w, i) => markWords.every((m, j) => (all[i + j] ?? '').replace(/[“”.,]/g, '') === m.replace(/[“”.,]/g, '')));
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

  // ---- Hold the height of the longest quote, so nothing below the hero moves as the quotes change.
  function reserve() {
    const probe = words.cloneNode(false);
    probe.style.cssText = `position:absolute;visibility:hidden;width:${words.clientWidth}px;min-height:0`;
    probe.setAttribute('aria-hidden', 'true');
    words.after(probe);
    let tallest = 0;
    for (const q of QUOTES) {
      const saved = [...words.childNodes];
      render(q, false);
      probe.replaceChildren(...[...words.childNodes].map((n) => n.cloneNode(true)));
      words.replaceChildren(...saved);
      tallest = Math.max(tallest, probe.offsetHeight);
    }
    probe.remove();
    words.style.minHeight = `${tallest}px`;
  }
  reserve();
  let resizing;
  addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(reserve, 150); });

  // ---- The margin note follows the quote, inking in after the mark.
  function note(q) {
    card.querySelector('.hero-note__kind').textContent = q.kind;
    const reasons = card.querySelectorAll('.hero-note__reason');
    const metas = card.querySelectorAll('.hero-note__meta [data-for]');
    [reasons[0].textContent, metas[0].textContent] = q.fairly;
    [reasons[1].textContent, metas[1].textContent] = q.less;
    card.querySelector('.hero-note__meta .num').textContent = q.time;
  }
  const hideNote = () => { card.classList.remove('is-inking'); card.classList.add('is-waiting'); };
  const inkNote = () => { card.classList.remove('is-waiting'); void card.offsetWidth; card.classList.add('is-inking'); };
  const mark = async (marked) => { for (const w of marked) { w.classList.add('is-marked'); await sleep(90); } };
  const pulse = async () => { b.classList.remove('is-pulsing'); void b.offsetWidth; b.classList.add('is-pulsing'); await sleep(500); };

  // ---- The three variants.
  const RUNS = {
    // 1. Live captions.
    async 1(q) {
      words.classList.remove('is-leaving');
      const { spans, marked } = render(q, true);
      for (const w of spans) { w.classList.add('is-on'); await sleep(240); }
      await sleep(350);
      await mark(marked);
      await pulse();
      note(q);
      inkNote();
      await sleep(4200);
      words.classList.add('is-leaving');
      hideNote();
      await sleep(450);
    },
    // 2. Sound to words.
    async 2(q) {
      words.classList.remove('is-leaving');
      const { quote, spans, marked, share } = render(q, true);
      const wave = document.createElement('span');
      wave.className = 'wave';
      wave.setAttribute('aria-hidden', 'true');
      const N = 56;
      for (let i = 0; i < N; i += 1) {
        const bar = document.createElement('i');
        const h = 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43));
        bar.style.setProperty('--h', h.toFixed(2));
        bar.style.setProperty('--d', `${(i % 9) * -110}ms`);
        if (i / N >= share[0] && i / N < share[1]) bar.classList.add('is-weak');
        wave.append(bar);
      }
      quote.prepend(wave);
      await sleep(2000);
      // The sound resolves into words, left to right: the bars fold away just ahead of the words arriving.
      [...wave.children].forEach((x, i) => { x.style.transitionDelay = `${i * 11}ms`; x.classList.add('is-done'); });
      await sleep(150);
      for (const w of spans) { w.classList.add('is-on'); await sleep(110); }
      await sleep(400);
      wave.remove();
      await mark(marked);
      await pulse();
      note(q);
      inkNote();
      await sleep(4200);
      words.classList.add('is-leaving');
      hideNote();
      await sleep(450);
    },
    // 3. Rotating debates: about 6 s each, wiped in and out like ink.
    async 3(q) {
      words.classList.remove('is-leaving');
      const { quote, marked } = render(q, false);
      quote.classList.add('is-wiping');
      void quote.offsetWidth;
      quote.classList.add('is-in');
      await sleep(950);
      await mark(marked);
      await pulse();
      note(q);
      inkNote();
      await sleep(3600);
      quote.classList.add('is-out');
      hideNote();
      await sleep(750);
    },
  };

  (async () => {
    hideNote();
    for (let i = 0; ; i = (i + 1) % QUOTES.length) await RUNS[variant](QUOTES[i]);
  })();
})();
