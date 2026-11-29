// The on-page B (task P3-12a, design/mockups/11-page-b.html). Injected into the captured tab with the
// activeTab grant when listening starts, after labels.js and replay.js, never declared for any site. It
// lives in a closed shadow root; the service worker passes in the styles (tokens.css, then page-b.css).
//
// - A quiet B at the top right of the window. New flags give it a count and one pulse (none under
//   prefers-reduced-motion, by CSS), and a polite status region says how many.
// - Clicking it opens a non-modal dialog (popover="manual") with the newest unseen flags, "1 of 3". If the
//   flag can be replayed, the video seeks to the quote, plays it and pauses at its end; "Back to where I
//   was" and "Keep watching from here" show from the seek. × and Esc close it and leave the video alone.
// - Bluff never reads or changes the video's muted state or volume (replay.js).
// - Flag text is inserted as text, never as HTML.
(() => {
  if (globalThis.bluffPageB) return; // Already injected into this page.
  const { confidenceLabel, clock, notRuling } = globalThis.BluffLabels;
  const { createTimeline, createReplay, hostParent } = globalThis.BluffReplay;

  const Z_OVERLAY = '2147483000'; // --z-overlay. The host sits outside the shadow root, so the token cannot reach it.
  const SAMPLE_MS = 1000;
  const SVG = 'http://www.w3.org/2000/svg';

  let css = '';
  let sheet = null;
  let fallbackStyle = null;
  let host = null;
  let parts = null;
  let sampleTimer = null;
  let watched = null; // the video whose events are being sampled
  let panelOpen = false;
  let frame = null;
  const timeline = createTimeline();
  const flags = new Map(); // id -> flag, with startWall, endWall, sinceStart, seen
  let view = null; // the open dialog: { list: [ids], index, replay, video }

  // The page's player: the largest visible video. Several visible videos, or a live stream, cannot be
  // replayed: those flags show the time since listening started instead.
  function videos() {
    return [...document.querySelectorAll('video')].filter((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && (!v.checkVisibility || v.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    });
  }

  function mainVideo() {
    const list = videos();
    if (list.length !== 1) return null;
    const [v] = list;
    return Number.isFinite(v.duration) ? v : null;
  }

  function sample() {
    const v = mainVideo();
    if (v !== watched) {
      for (const type of ['play', 'pause', 'seeked', 'ratechange']) {
        watched?.removeEventListener(type, sample);
        v?.addEventListener(type, sample);
      }
      watched = v;
    }
    if (v) timeline.record({ wall: Date.now(), time: v.currentTime, paused: v.paused, rate: v.playbackRate, src: v.currentSrc });
  }

  // Where a flag is in the video, from the wall times of its audio. Null start means it cannot be replayed.
  function videoTimes(flag) {
    const v = mainVideo();
    if (!v || typeof flag.startWall !== 'number' || typeof flag.endWall !== 'number') return { replayable: false };
    const a = timeline.at(flag.startWall);
    const b = timeline.at(flag.endWall);
    if (!a || !b || a.src !== v.currentSrc || b.src !== v.currentSrc || b.time < a.time) return { replayable: false };
    return { replayable: true, start: a.time, end: b.time };
  }

  function report(flag) {
    flag.video = videoTimes(flag);
    chrome.runtime.sendMessage({ target: 'background', type: 'flag-video', id: flag.id, video: flag.video }).catch(() => {});
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function icon(d) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  }

  function iconButton(label, d) {
    const b = element('button', 'icon-button');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.append(icon(d));
    return b;
  }

  function create() {
    host = document.createElement('bluff-b');
    // Not "all: initial" here: inline !important would also reset color-scheme and break dark mode.
    host.style.cssText = `display: block !important; position: fixed !important; top: 16px !important; right: 16px !important; z-index: ${Z_OVERLAY} !important;`
      + ' margin: 0 !important; padding: 0 !important; border: 0 !important; transform: none !important; filter: none !important;'
      + ' opacity: 1 !important; visibility: visible !important; width: auto !important; height: auto !important;';
    const shadow = host.attachShadow({ mode: 'closed' });
    // A constructed sheet is not blocked by the page's style policy. If this browser cannot adopt one
    // here, a <style> element does the same job.
    try {
      sheet = new CSSStyleSheet();
      shadow.adoptedStyleSheets = [sheet];
    } catch {
      sheet = null;
      fallbackStyle = document.createElement('style');
      shadow.append(fallbackStyle);
    }

    const root = element('div', 'page-b');
    const button = element('button', 'page-b__button', 'B');
    button.type = 'button';
    button.setAttribute('aria-label', 'Bluff');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'b-dropdown');
    const count = element('span', 'page-b__count');
    count.setAttribute('aria-hidden', 'true');
    count.hidden = true;
    button.append(count);
    const status = element('span', 'visually-hidden');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    const dropdown = element('div', 'dropdown');
    dropdown.id = 'b-dropdown';
    dropdown.setAttribute('popover', 'manual');
    dropdown.setAttribute('role', 'dialog');
    dropdown.setAttribute('aria-labelledby', 'b-title');
    dropdown.tabIndex = -1;
    const bar = element('div', 'dropdown__bar');
    const pager = element('span', 'dropdown__pager');
    const prev = iconButton('Previous flag', 'M10 4l-4 4 4 4');
    const position = element('span', '', '');
    const next = iconButton('Next flag', 'M6 4l4 4-4 4');
    pager.append(prev, position, next);
    const close = iconButton('Close (Esc)', 'M4 4l8 8M12 4l-8 8');
    bar.append(pager, close);
    const time = element('p', 'flag__time');
    const title = element('h3', 'flag__title');
    title.id = 'b-title';
    const progress = element('div', 'replay');
    progress.setAttribute('aria-hidden', 'true');
    const progressBar = element('div', 'replay__bar');
    progress.append(progressBar);
    const quote = element('blockquote', 'flag__quote');
    const reason = element('p', 'explain__text');
    // Task P4-18: the point at its strongest, and a question to ask, under the explanation when they came.
    const fairHeading = element('p', 'explain__heading', 'At its strongest');
    const fair = element('p', 'explain__fair');
    const questionHeading = element('p', 'explain__heading', 'A question to ask');
    const question = element('p', 'explain__question');
    for (const part of [fairHeading, fair, questionHeading, question]) part.hidden = true;
    const confidence = element('p', 'flag__confidence dropdown__confidence');
    // Set for each note shown (show): a fallacy, or a possible weak step for the other kinds (P4-22g).
    const note = element('p', 'note');
    const actions = element('div', 'dropdown__actions');
    const backButton = element('button', 'button button--primary');
    backButton.type = 'button';
    const keepButton = element('button', 'button button--outline', 'Keep watching from here');
    keepButton.type = 'button';
    actions.append(backButton, keepButton);
    dropdown.append(bar, time, title, progress, quote, reason, fairHeading, fair, questionHeading, question, confidence, note, actions);

    root.append(button, status, dropdown);
    shadow.append(root);
    parts = { root, button, count, status, dropdown, prev, position, next, close, time, title, progress, progressBar, quote, reason, fairHeading, fair, questionHeading, question, confidence, note, backButton, keepButton };

    button.addEventListener('click', () => (view ? closeView() : openView()));
    close.addEventListener('click', () => closeView());
    dropdown.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); closeView(); } });
    prev.addEventListener('click', () => move(-1));
    next.addEventListener('click', () => move(1));
    backButton.addEventListener('click', () => { view?.replay?.backToWhereIWas(); choose(); });
    keepButton.addEventListener('click', () => { view?.replay?.keepWatching(); choose(); });
    button.addEventListener('animationend', () => root.classList.remove('page-b--pulse'));

    applyStyles();
    document.addEventListener('fullscreenchange', mount);
    sampleTimer = setInterval(sample, SAMPLE_MS);
    sample();
    mount();
  }

  function destroy() {
    closeView();
    clearInterval(sampleTimer);
    for (const type of ['play', 'pause', 'seeked', 'ratechange']) watched?.removeEventListener(type, sample);
    document.removeEventListener('fullscreenchange', mount);
    host?.remove();
    host = null;
    parts = null;
    flags.clear();
    delete globalThis.bluffPageB;
  }

  function applyStyles() {
    // The reset comes first, so the page's inherited styles cannot reach the B, and the tokens after it can
    // still set color-scheme for dark mode.
    const text = `:host { all: initial; }\n${css}`;
    if (sheet) sheet.replaceSync(text); else if (fallbackStyle) fallbackStyle.textContent = text;
  }

  // In full screen only the fullscreen element and its children are drawn, so the host moves inside it;
  // when the <video> itself is full screen it draws no children, and the B hides until full screen ends.
  function mount() {
    if (!host) return;
    const parent = hostParent(document.fullscreenElement, document.documentElement, (el) => el instanceof HTMLMediaElement);
    if (!parent) {
      host.style.setProperty('display', 'none', 'important');
      if (view) parts.dropdown.hidePopover();
      return;
    }
    host.style.setProperty('display', 'block', 'important');
    if (host.parentNode !== parent) parent.append(host);
    // A popover shown before full screen began would sit under the fullscreen element: show it again on top.
    if (view) { parts.dropdown.hidePopover(); place(); parts.dropdown.showPopover(); }
  }

  const unseen = () => [...flags.values()].filter((f) => !f.seen);

  function updateCount() {
    const n = unseen().length;
    parts.count.hidden = n === 0;
    parts.root.classList.toggle('page-b--new', n > 0);
    parts.count.textContent = String(n);
    parts.status.textContent = n ? `${n} new possible ${n === 1 ? 'fallacy' : 'fallacies'}` : '';
    chrome.runtime.sendMessage({ target: 'background', type: 'unseen', count: n }).catch(() => {});
  }

  function pulse() {
    parts.root.classList.remove('page-b--pulse');
    void parts.root.offsetWidth; // restart the animation for each new flag
    parts.root.classList.add('page-b--pulse');
  }

  // The dropdown sits under the B, its right edge in line with the B's.
  function place() {
    const r = parts.button.getBoundingClientRect();
    parts.dropdown.style.setProperty('top', `${r.bottom + 8}px`);
    parts.dropdown.style.setProperty('right', `${Math.max(8, innerWidth - r.right)}px`);
  }

  function openView({ id = null, focus = true } = {}) {
    if (!host || !flags.size) return;
    const fresh = unseen().map((f) => f.id);
    const list = fresh.length ? fresh : [...flags.keys()];
    const index = id === null ? 0 : Math.max(0, list.indexOf(id));
    if (id !== null && !list.includes(id)) list.splice(0, 0, id);
    view = { list, index, replay: null, video: null };
    parts.button.setAttribute('aria-expanded', 'true');
    parts.root.classList.add('page-b--open');
    place();
    parts.dropdown.showPopover();
    show();
    if (focus) parts.dropdown.focus();
  }

  function closeView({ refocus = true } = {}) {
    if (!view) return;
    view.replay?.close();
    view = null;
    cancelAnimationFrame(frame);
    if (!parts) return;
    parts.dropdown.hidePopover();
    parts.button.setAttribute('aria-expanded', 'false');
    parts.root.classList.remove('page-b--open');
    if (refocus && parts.dropdown.matches(':focus-within, :focus')) parts.button.focus();
  }

  function move(step) {
    if (!view) return;
    view.index = Math.min(view.list.length - 1, Math.max(0, view.index + step));
    show();
  }

  // A choice was made: that flag is seen, and the dialog closes.
  function choose() {
    const flag = view && flags.get(view.list[view.index]);
    if (flag) flag.seen = true;
    closeView();
    updateCount();
  }

  function show() {
    const flag = flags.get(view.list[view.index]);
    if (!flag) return closeView();
    const n = view.list.length;
    parts.position.textContent = `${view.index + 1} of ${n}`;
    parts.prev.disabled = view.index === 0;
    parts.next.disabled = view.index === n - 1;
    parts.prev.setAttribute('aria-label', `Previous flag, ${Math.max(1, view.index)} of ${n}`);
    parts.next.setAttribute('aria-label', `Next flag, ${Math.min(n, view.index + 2)} of ${n}`);
    parts.title.replaceChildren('Possible ', element('span', 'flag__name', flag.fallacy));
    parts.quote.textContent = `“${flag.quote}”`;
    parts.note.textContent = `${notRuling(flag)} Made by AI (Bluff).`;
    showExplanation(flag);
    const c = confidenceLabel(flag.confidence, flag.label);
    parts.confidence.replaceChildren(element('span', 'flag__marker'), c.text);
    parts.dropdown.classList.toggle('flag--lower', c.lower);

    flag.video = videoTimes(flag);
    const video = mainVideo();
    if (flag.video.replayable && video) {
      if (!view.replay || view.video !== video) {
        view.replay = createReplay(video, { onEnd: () => showTime(flag, true) });
        view.video = video;
      }
      view.replay.open(flag.video);
      parts.backButton.textContent = `Back to where I was (${clock(view.replay.backTime ?? 0)})`;
      parts.backButton.hidden = false;
      parts.keepButton.textContent = 'Keep watching from here';
      parts.progress.hidden = false;
      showTime(flag, false);
      watch(flag);
    } else {
      // Live streams and pages with several videos: no replay, as decided. Only the way out.
      parts.time.textContent = `At ${clock(flag.sinceStart ?? 0)} since you started`;
      parts.backButton.hidden = true;
      parts.keepButton.textContent = 'Done';
      parts.progress.hidden = true;
    }
  }

  // The plain explanation (task P3-12b), asked for once per flag; "Explaining…" while it comes, and the
  // one-line reason if it cannot be had.
  function showExplanation(flag) {
    parts.reason.classList.toggle('is-loading', flag.plain === undefined);
    for (const [heading, part, text] of [[parts.fairHeading, parts.fair, flag.fair], [parts.questionHeading, parts.question, flag.question]]) {
      heading.hidden = !text;
      part.hidden = !text;
      part.textContent = text ?? ''; // as text, never HTML
    }
    if (flag.plain !== undefined) { parts.reason.textContent = flag.plain ?? flag.explanation; return; }
    parts.reason.textContent = 'Explaining…';
    if (flag.asking) return;
    flag.asking = true;
    chrome.runtime.sendMessage({ target: 'background', type: 'explain', id: flag.id })
      .then((answer) => answer ?? null, () => null)
      .then((answer) => {
        flag.asking = false;
        flag.plain = answer?.text ?? null;
        flag.fair = typeof answer?.fair === 'string' ? answer.fair : null;
        flag.question = typeof answer?.question === 'string' ? answer.question : null;
        if (view && view.list[view.index] === flag.id) showExplanation(flag);
      });
  }

  function showTime(flag, ended) {
    parts.time.textContent = ended
      ? `Paused at ${clock(flag.video.end)}, the end of the quote`
      : `Playing the flagged words from ${clock(flag.video.start)}`;
    parts.progress.hidden = ended;
  }

  // While replaying, every frame: move the progress bar and pause at the quote's end.
  function watch(flag) {
    cancelAnimationFrame(frame);
    const step = () => {
      if (!view?.replay || !view.video) return;
      const { start, end } = flag.video;
      const done = Math.min(1, Math.max(0, (view.video.currentTime - start) / Math.max(0.1, end - start)));
      parts.progressBar.style.setProperty('width', `${Math.round(done * 100)}%`);
      if (view.replay.tick()) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  const isFlag = (f) => f && typeof f.id === 'number' && typeof f.quote === 'string' && typeof f.fallacy === 'string'
    && typeof f.explanation === 'string' && typeof f.confidence === 'number';

  // For the latency log: when a flag arrived here, and the next animation frame after the B changed.
  function reportRendered(flag, receivedAt) {
    requestAnimationFrame(() => {
      chrome.runtime.sendMessage({ target: 'background', type: 'rendered', id: flag.id, receivedAt, renderedAt: Date.now() })
        .catch(() => {});
    });
  }

  function add(list) {
    if (!host) create();
    const receivedAt = Date.now();
    // Unsupported claims (task P4-22) wait for the panel's breakdown; the B never shows them live.
    for (const flag of list.filter((f) => isFlag(f) && f.family !== 'unsupported')) {
      if (flags.has(flag.id)) continue;
      // While the side panel is open the flag is seen there, so the B stays quiet.
      flags.set(flag.id, { ...flag, seen: panelOpen });
      report(flags.get(flag.id));
      reportRendered(flag, receivedAt);
    }
    if (!panelOpen) pulse();
    updateCount();
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.target !== 'content') return false;
    if (message.type === 'flags' && Array.isArray(message.flags)) add(message.flags);
    if (message.type === 'flag-times') {
      const flag = flags.get(message.id);
      if (flag) { Object.assign(flag, { startWall: message.startWall, endWall: message.endWall }); report(flag); }
    }
    // A withdrawn flag goes quietly.
    if (message.type === 'retract' && flags.delete(message.id)) {
      if (view?.list.includes(message.id)) closeView({ refocus: false });
      updateCount();
    }
    if (message.type === 'jump' && flags.has(message.id)) {
      closeView({ refocus: false });
      openView({ id: message.id, focus: false });
    }
    if (message.type === 'panel') globalThis.bluffPageB?.setPanelOpen(message.open);
    if (message.type === 'videos') {
      sendResponse(Object.fromEntries([...flags.values()].map((f) => [f.id, videoTimes(f)])));
      return false;
    }
    // Listening stopped: no more flags come, and the B stays quiet so Jump still works from the panel.
    if (message.type === 'stopped' && host) { for (const f of flags.values()) f.seen = true; updateCount(); }
    if (message.type === 'clear') destroy();
    return false;
  });

  globalThis.bluffPageB = {
    setStyles(text) {
      css = text;
      if (!host) create();
      applyStyles();
    },
    // Opening the panel shows every flag there, so they all count as seen.
    setPanelOpen(open) {
      panelOpen = open;
      if (open && host) { for (const f of flags.values()) f.seen = true; updateCount(); }
    },
  };
})();
