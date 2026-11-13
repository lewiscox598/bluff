// Content script. Shows flags as callouts over the page's video player, in a closed shadow root.
// It is injected into the captured tab when capture starts, not declared for any site in the
// manifest. The service worker passes in the styles (tokens.css, then overlay.css).
//
// Rules, from design/BRIEF.md and DECISIONS.md:
// - At most 3 callouts, stacked from the top right of the player, oldest first.
// - The stack keeps --callout-clearance above the bottom of the player. When callouts do not
//   fit, the oldest are removed early, so a flag may show for under 8 seconds on small players.
// - Each callout dismisses itself after --callout-timeout (8 s). The timer pauses while the
//   callout is hovered or has keyboard focus.
// - Flag text is inserted as text, never as HTML.

(() => {
  if (globalThis.bluffOverlay) return; // Already injected into this page.

  const MAX_CALLOUTS = 3;
  const Z_OVERLAY = '2147483000'; // --z-overlay. The host sits outside the shadow root, so the token cannot reach it.
  const CHECK_PLAYER_MS = 500;
  const SVG = 'http://www.w3.org/2000/svg';

  let host = null;
  let stack = null;
  let style = null;
  let css = '';
  let timeoutMs = 8000;
  let checkTimer = null;
  let frame = null;
  const callouts = [];

  // The player is the largest video with a visible area. Without one, the viewport is used.
  function findPlayerRect() {
    let best = null;
    let bestArea = 0;
    for (const video of document.querySelectorAll('video')) {
      if (video.checkVisibility && !video.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const r = video.getBoundingClientRect();
      const width = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
      const height = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
      if (width > 0 && height > 0 && width * height > bestArea) {
        bestArea = width * height;
        best = r;
      }
    }
    if (!best) return { top: 0, left: 0, width: innerWidth, height: innerHeight };
    // Only the part of the player inside the viewport, so the stack is never placed off screen.
    const top = Math.max(best.top, 0);
    const left = Math.max(best.left, 0);
    return { top, left, width: Math.min(best.right, innerWidth) - left, height: Math.min(best.bottom, innerHeight) - top };
  }

  // In fullscreen, only the fullscreen element and its children are drawn, so the host moves inside it.
  function mount() {
    const full = document.fullscreenElement;
    const parent = full && !(full instanceof HTMLMediaElement) ? full : document.documentElement;
    if (host.parentNode !== parent) parent.append(host);
  }

  function place() {
    frame = null;
    if (!host) return;
    mount();
    const r = findPlayerRect();
    for (const [name, value] of [['top', r.top], ['left', r.left], ['width', r.width], ['height', r.height]]) {
      host.style.setProperty(name, `${value}px`, 'important');
    }
    fit();
  }

  function schedulePlace() {
    if (host && frame === null) frame = requestAnimationFrame(place);
  }

  function create() {
    host = document.createElement('bluff-overlay');
    // Not "all: initial" here: inline !important would also reset color-scheme and break dark mode.
    // The :host reset inside the shadow root stops inherited page styles; these pin the rest.
    host.style.cssText = `display: block !important; position: fixed !important; z-index: ${Z_OVERLAY} !important; pointer-events: none !important;`
      + ' margin: 0 !important; padding: 0 !important; border: 0 !important; transform: none !important; filter: none !important;'
      + ' opacity: 1 !important; visibility: visible !important; contain: none !important;';
    const shadow = host.attachShadow({ mode: 'closed' });
    style = document.createElement('style');
    stack = document.createElement('div');
    stack.className = 'callout-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    shadow.append(style, stack);
    applyStyles();
    addEventListener('resize', schedulePlace);
    addEventListener('scroll', schedulePlace, { capture: true, passive: true });
    document.addEventListener('fullscreenchange', schedulePlace);
    checkTimer = setInterval(schedulePlace, CHECK_PLAYER_MS); // Players move and resize without telling us.
    place();
  }

  function destroy() {
    while (callouts.length) remove(callouts[0]);
    removeEventListener('resize', schedulePlace);
    removeEventListener('scroll', schedulePlace, { capture: true });
    document.removeEventListener('fullscreenchange', schedulePlace);
    clearInterval(checkTimer);
    host?.remove();
    host = null;
  }

  function applyStyles() {
    if (!style) return;
    // The reset comes first, so the page's inherited styles cannot reach the callout, and the
    // tokens after it can still set color-scheme for dark mode.
    style.textContent = `:host { all: initial; }\n${css}`;
    const value = getComputedStyle(stack).getPropertyValue('--callout-timeout').trim();
    const ms = value.endsWith('ms') ? parseFloat(value) : parseFloat(value) * 1000;
    if (ms > 0) timeoutMs = ms;
  }

  // Removes the oldest callouts until the stack fits above the clearance. Always keeps the newest.
  // Uses layout heights, which ignore the entry animation's movement.
  function fit() {
    if (!stack) return;
    const gap = parseFloat(getComputedStyle(stack).rowGap) || 0;
    const needed = () => callouts.reduce((sum, c) => sum + c.el.offsetHeight, 0) + gap * (callouts.length - 1);
    while (callouts.length > 1 && needed() > stack.clientHeight) remove(callouts[0]);
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function dismissIcon() {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'callout__icon');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', 'M4 4l8 8M12 4l-8 8');
    svg.append(path);
    return svg;
  }

  function build({ quote, fallacy, explanation, confidence }) {
    const percent = Math.round(confidence * 100);
    const lower = percent < 80; // 0.70 to 0.79, as in the mockup.
    const el = element('article', `callout${lower ? ' callout--lower' : ''}`);
    el.setAttribute('aria-label', `Possible ${fallacy}${lower ? ', lower confidence' : ''}`);

    const header = element('div', 'callout__header');
    const title = element('h3', 'callout__title', 'Possible ');
    title.append(element('span', 'callout__name', fallacy));
    const dismiss = element('button', 'callout__dismiss');
    dismiss.type = 'button';
    dismiss.setAttribute('aria-label', 'Dismiss this flag');
    dismiss.append(dismissIcon());
    header.append(title, dismiss);

    const confidenceLine = element('p', 'callout__confidence');
    confidenceLine.append(element('span', 'callout__marker'), `${lower ? 'Lower confidence' : 'Confidence'} ${percent}%`);

    const timeout = element('div', 'callout__timeout');
    timeout.setAttribute('aria-hidden', 'true');
    timeout.append(element('div', 'callout__timeout-bar'));

    el.append(header, element('blockquote', 'callout__quote', `“${quote}”`), element('p', 'callout__reason', explanation), confidenceLine, timeout);
    return { el, dismiss };
  }

  function pause(c) {
    if (c.timer === null) return;
    clearTimeout(c.timer);
    c.timer = null;
    c.remaining -= performance.now() - c.startedAt;
    c.el.classList.add('is-paused');
  }

  function resume(c) {
    if (c.timer !== null || c.hovered || c.focused) return;
    c.startedAt = performance.now();
    c.timer = setTimeout(() => remove(c), Math.max(c.remaining, 0));
    c.el.classList.remove('is-paused');
  }

  function remove(c) {
    const i = callouts.indexOf(c);
    if (i === -1) return;
    clearTimeout(c.timer);
    callouts.splice(i, 1);
    c.el.remove();
  }

  function add(flag) {
    if (!host) create();
    const { el, dismiss } = build(flag);
    const c = { id: flag.id, el, timer: null, remaining: timeoutMs, startedAt: 0, hovered: false, focused: false };
    el.addEventListener('mouseenter', () => { c.hovered = true; pause(c); });
    el.addEventListener('mouseleave', () => { c.hovered = false; resume(c); });
    el.addEventListener('focusin', () => { c.focused = true; pause(c); });
    el.addEventListener('focusout', () => { c.focused = false; resume(c); });
    dismiss.addEventListener('click', () => remove(c));
    stack.append(el);
    callouts.push(c);
    while (callouts.length > MAX_CALLOUTS) remove(callouts[0]);
    resume(c);
    fit();
  }

  const isFlag = (f) => f && typeof f.quote === 'string' && typeof f.fallacy === 'string'
    && typeof f.explanation === 'string' && typeof f.confidence === 'number';

  // For the latency log: when a flag arrived here, and the next animation frame after its callout
  // was inserted, which is when the browser draws it. Sent back with the flag's id.
  function reportRendered(flag, receivedAt) {
    if (typeof flag.id !== 'number') return;
    requestAnimationFrame(() => {
      chrome.runtime.sendMessage({ target: 'background', type: 'rendered', id: flag.id, receivedAt, renderedAt: Date.now() })
        .catch(() => {});
    });
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.target !== 'content') return;
    if (message.type === 'flags' && Array.isArray(message.flags)) {
      const receivedAt = Date.now();
      message.flags.filter(isFlag).forEach((flag) => { add(flag); reportRendered(flag, receivedAt); });
    }
    // A withdrawn flag's callout is removed quietly, if it is still showing.
    if (message.type === 'retract') {
      const c = callouts.find((x) => x.id === message.id);
      if (c) remove(c);
    }
    if (message.type === 'clear') destroy();
  });

  globalThis.bluffOverlay = {
    setStyles(text) {
      css = text;
      applyStyles();
      fit();
    },
  };
})();
