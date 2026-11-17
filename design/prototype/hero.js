// The animated hero (P4-04, P4-05). DOM, SVG and CSS only; no sound, no video. Motion uses --ease-ink.
//   default (no parameter): the sound resolves into the first quote once (2), then the debates rotate (3).
//   ?hero=2 Sound to words:   a waveform runs, then resolves into each quote, which is marked and annotated.
//   ?hero=3 Rotating debates: one quote at a time from a different setting, wiped in with ink, about every 6 s.
//   ?hero=0 the still hero.
// The Pause button stops everything until pressed again (WCAG 2.2.2: the motion lasts more than 5 s). Hover
// or focus on the quote or its note holds the current quote, but only once it is whole: a reveal is never
// frozen halfway (a pointer resting there on load froze the old live captions at their first word, P4-05).
// With reduced motion it does nothing, so the still marked quote stays.
(() => {
  const variant = new URLSearchParams(location.search).get('hero');
  const switcher = [...document.querySelectorAll('.hero-switch a')];
  switcher.forEach((a) => {
    const v = new URL(a.href).searchParams.get('hero');
    if (v === variant || (!v && !['0', '2', '3'].includes(variant))) a.setAttribute('aria-current', 'page');
  });
  if (variant === '0' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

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

  const mode = ['2', '3'].includes(variant) ? variant : 'combined';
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
  const sync = () => figure.classList.toggle('is-paused', byButton);
  pause.addEventListener('click', () => {
    byButton = !byButton;
    pause.setAttribute('aria-pressed', String(byButton));
    pause.textContent = byButton ? 'Play' : 'Pause';
    sync();
  });
  // Hover and focus count on the quote and on its note, not the whole opening.
  for (const el of [figure.querySelector('.hero-quote__words'), card.closest('.hero-note')]) {
    el.addEventListener('mouseenter', () => { byHover = true; });
    el.addEventListener('mouseleave', () => { byHover = false; });
    el.addEventListener('focusin', () => { byFocus = true; });
    el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget)) byFocus = false; });
  }
  // A reveal step waits on the button only; a hold (the whole quote, read) also waits on hover and focus.
  const wait = async (ms, held) => {
    let left = ms;
    while (left > 0) {
      await new Promise((r) => setTimeout(r, 50));
      if (!(held() || byButton)) left -= 50;
    }
  };
  const sleep = (ms) => wait(ms, () => false);
  const hold = (ms) => wait(ms, paused);

  // ---- The quote, as word spans; the marked words carry the ochre rule.
  const words = figure.querySelector('.hero-quote__words');
  const source = figure.querySelector('.hero-quote__source');
  words.classList.add('hero-anim', `hero-anim--${mode}`);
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
  document.fonts.ready.then(reserve); // the serif's metrics differ from the fallback's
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
    // 2. Sound to words.
    async 2(q, handover = false) {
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
      await hold(handover ? 3600 : 4200);
      hideNote();
      if (handover) { // leave the way the rotating debates do, so the hand-over is seamless
        quote.classList.add('is-wiping', 'is-in');
        void quote.offsetWidth;
        quote.classList.add('is-out');
        await sleep(750);
        return;
      }
      words.classList.add('is-leaving');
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
      await hold(3600);
      quote.classList.add('is-out');
      hideNote();
      await sleep(750);
    },
  };

  (async () => {
    hideNote();
    if (mode === 'combined') {
      await RUNS[2](QUOTES[0], true);
      for (let i = 1; ; i = (i + 1) % QUOTES.length) await RUNS[3](QUOTES[i]);
    }
    for (let i = 0; ; i = (i + 1) % QUOTES.length) await RUNS[mode](QUOTES[i]);
  })();
})();
