// Task P4-03 prototype behaviour: the hold-to-compare note, the chapter bar, the try-it marking and the deck.
// Plain JS, no dependency. Nothing here animates by itself; motion is CSS, with --ease-ink.

// ---- Hold to see a less sure note. Press and hold shows it while held; a quick press switches it and keeps it.
// Keyboard: hold Space or Enter, or press once to switch (aria-pressed says which is shown).
(() => {
  const button = document.getElementById('hold');
  const card = document.getElementById('hero-note');
  if (!button || !card) return;
  const QUICK_MS = 250;
  let pinned = false;
  let downAt = 0;
  const show = (less) => {
    card.dataset.sure = less ? 'less' : 'fairly';
    button.textContent = less ? 'Release to see the fairly sure note' : 'Hold to see a less sure note';
  };
  const press = () => { downAt = performance.now(); button.classList.add('is-holding'); show(true); };
  const release = () => {
    if (!downAt) return;
    const quick = performance.now() - downAt < QUICK_MS;
    downAt = 0;
    button.classList.remove('is-holding');
    if (quick) pinned = !pinned; // a quick press switches
    button.setAttribute('aria-pressed', String(pinned));
    show(pinned);
    if (pinned) button.textContent = 'Showing the less sure note: press to switch back';
  };
  button.addEventListener('pointerdown', (e) => { if (e.button === 0) { button.setPointerCapture(e.pointerId); press(); } });
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(); }
  });
  button.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
  button.addEventListener('click', (e) => e.preventDefault()); // handled by press and release
})();

// ---- The chapter bar: the current step from the scroll position (or the visible caption, when still).
(() => {
  const demo = document.getElementById('demo');
  const links = [...document.querySelectorAll('.chapters a')];
  if (!demo || !links.length) return;
  const animated = () => CSS.supports('animation-timeline: view()') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const captions = [...document.querySelectorAll('.caption')];
  const setCurrent = (i) => links.forEach((a, n) => (n === i ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  const progress = () => {
    const r = demo.getBoundingClientRect();
    const span = r.height - innerHeight;
    return span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
  };
  const update = () => {
    if (animated()) { setCurrent(Math.min(3, Math.floor(progress() * 4))); return; }
    const line = innerHeight * 0.45;
    let current = 0;
    captions.forEach((c, i) => { if (c.getBoundingClientRect().top < line) current = i; });
    setCurrent(current);
  };
  let queued = false;
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; update(); }); } }, { passive: true });
  addEventListener('resize', update);
  update();
  // In the animated demo the chapters are points in its scroll, not elements on the page.
  links.forEach((a, i) => a.addEventListener('click', (e) => {
    if (!animated()) return;
    e.preventDefault();
    const top = demo.getBoundingClientRect().top + scrollY;
    const span = demo.offsetHeight - innerHeight;
    scrollTo({ top: top + span * ((i + 0.5) / 4), behavior: 'smooth' });
  }));
})();

// ---- Try it: select words in the quote, or choose a phrase; the margin note inks in.
(() => {
  const quote = document.getElementById('try-quote');
  const note = document.getElementById('try-note');
  const kind = document.getElementById('try-kind');
  const reason = document.getElementById('try-reason');
  if (!quote) return;
  const NOTES = {
    a: ['Possible appeal to authority, but not the weak step here.', 'Unnamed experts agreeing is thin support, but the bigger jump comes next. Try the middle words.'],
    b: ['Possible ad hominem.', 'It dismisses everyone who disagrees as not understanding, instead of answering what they say.'],
    c: ['Not a weak step on its own.', 'It is a claim about the figures. Whether it holds depends on the figures, not on the reasoning. Try the middle words.'],
  };
  const parts = Object.fromEntries([...quote.querySelectorAll('[data-part]')].map((el) => [el.dataset.part, el]));
  const chips = [...document.querySelectorAll('[data-pick]')];
  const ink = (part) => {
    Object.values(parts).forEach((el) => el.classList.toggle('is-marked', el.dataset.part === part));
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.pick === part)));
    note.classList.remove('is-inked');
    void note.offsetWidth; // restart the ink-in
    [kind.textContent, reason.textContent] = NOTES[part];
    note.classList.add('is-inked');
  };
  chips.forEach((c) => c.addEventListener('click', () => ink(c.dataset.pick)));
  // A selection inside the quote: the part it covers most (measured as the overlap of the two ranges).
  const fromSelection = () => {
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    if (!quote.contains(range.commonAncestorContainer)) return;
    let best = null;
    let most = 0;
    for (const [key, el] of Object.entries(parts)) {
      if (!range.intersectsNode(el)) continue;
      const part = document.createRange();
      part.selectNodeContents(el);
      const overlap = document.createRange();
      const startsLater = range.compareBoundaryPoints(Range.START_TO_START, part) > 0;
      overlap.setStart(startsLater ? range.startContainer : part.startContainer, startsLater ? range.startOffset : part.startOffset);
      const endsSooner = range.compareBoundaryPoints(Range.END_TO_END, part) < 0;
      overlap.setEnd(endsSooner ? range.endContainer : part.endContainer, endsSooner ? range.endOffset : part.endOffset);
      const length = overlap.toString().trim().length;
      if (length > most) { most = length; best = key; }
    }
    if (best) ink(best);
  };
  quote.addEventListener('mouseup', fromSelection);
  quote.addEventListener('keyup', fromSelection);
  quote.addEventListener('touchend', () => setTimeout(fromSelection, 50));
})();

// ---- The twelve, as a deck. Buttons, or the arrow keys while the deck has focus.
(() => {
  const TYPES = [
    ['Ad hominem', 'Attacking the person instead of their argument.', '“Why listen to him on tax? He failed his driving test twice.”'],
    ['Straw man', 'Answering a weaker or twisted version of what was said.', '“So she wants every car off the road by next summer.”'],
    ['False dilemma', 'Offering two options when there are more.', '“We patch the bridge, or the town falls apart.”'],
    ['Slippery slope', 'Claiming one step must lead to an extreme end.', '“Allow one food van and soon the square is a car park.”'],
    ['Appeal to authority', 'Treating someone’s say-so as proof, outside what they know.', '“A famous chef says the bypass is wrong, so it is.”'],
    ['Appeal to emotion', 'Using feelings in place of reasons.', '“Think of the children, and you’ll vote yes.”'],
    ['Circular reasoning', 'Using the conclusion as its own proof.', '“The plan is trustworthy because it’s a plan you can trust.”'],
    ['Hasty generalisation', 'A broad claim from a few examples.', '“Everyone I met in Leeds hates the scheme.”'],
    ['Red herring', 'Changing the subject to avoid the point.', '“Never mind the budget. Look at the new logo.”'],
    ['Tu quoque', 'Dismissing a point because the speaker doesn’t follow it.', '“You drive too, so you can’t talk about traffic.”'],
    ['No true Scotsman', 'Redefining a group to dodge a counter-example.', '“No real local would ever object to this.”'],
    ['Post hoc', 'Assuming that what came first caused what came next.', '“The park opened, then crime fell. The park did that.”'],
  ];
  const holder = document.getElementById('deck-cards');
  const count = document.getElementById('deck-count');
  const deck = document.getElementById('deck');
  if (!holder) return;
  const cards = TYPES.map(([name, plain, example], i) => {
    const card = document.createElement('article');
    card.className = 'card';
    card.setAttribute('aria-label', `${i + 1} of 12: possible ${name.toLowerCase()}`);
    card.innerHTML = '<div><p class="card__name"></p><p class="card__plain"></p></div><p class="card__example"></p>';
    card.querySelector('.card__name').textContent = `Possible ${name.toLowerCase()}`;
    card.querySelector('.card__plain').textContent = plain;
    card.querySelector('.card__example').textContent = example;
    holder.append(card);
    return card;
  });
  let at = 0;
  const render = () => {
    cards.forEach((c, i) => {
      const d = i - at;
      c.dataset.pos = d < 0 ? 'gone' : d > 2 ? 'hidden' : String(d);
      c.style.zIndex = String(20 - Math.abs(d));
      c.toggleAttribute('inert', d !== 0);
    });
    count.textContent = `${at + 1} of 12`;
  };
  const go = (step) => { at = (at + step + cards.length) % cards.length; render(); };
  document.getElementById('deck-prev').addEventListener('click', () => go(-1));
  document.getElementById('deck-next').addEventListener('click', () => go(1));
  deck.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  });
  let startX = null;
  holder.addEventListener('pointerdown', (e) => { startX = e.clientX; });
  holder.addEventListener('pointerup', (e) => { if (startX !== null && Math.abs(e.clientX - startX) > 40) go(e.clientX < startX ? 1 : -1); startX = null; });
  render();
})();
