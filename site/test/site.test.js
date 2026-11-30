// The site's public pages (plan task 9, part a), against the production build. One test per risk:
// a page missing or broken, a security header missing on some response, a script the CSP would block or a
// nonce that repeats, something loaded from another origin, the tokens drifting from design/tokens.css, and
// the landing page's fallacy list drifting from the analyser's.
// The scroll demo showing on How it works before BLUFF_SCROLL_DEMO is switched on (task P4-04b).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { parseFallacies } from '../../proxy/fallacies.js';
import { startSite } from './server.js';

// Path, status and the page's h1.
const PAGES = [
  ['/', 200, 'Notes in the margin of every argument you hear.'],
  ['/pricing', 200, 'One plan, with a monthly usage cap'],
  ['/install', 200, 'Install Bluff for Chrome'],
  ['/how-it-works', 200, 'How Bluff works'],
  ['/faq', 200, 'Questions about Bluff'],
  ['/sign-up', 200, 'Create your account'],
  ['/log-in', 200, 'Log in'],
  ['/privacy', 200, 'Privacy policy'],
  ['/terms', 200, 'Terms'],
  ['/no-such-page', 404, 'Page not found'],
];

let site;
const pages = new Map(); // path -> { response, html }
before(async () => {
  site = await startSite();
  for (const [path] of PAGES) {
    const response = await fetch(site.url + path, { signal: AbortSignal.timeout(5000) });
    pages.set(path, { response, html: await response.text() });
  }
});
after(() => site?.close());

const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) ?? [];
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1];
const stylesheets = (html) => tags(html, 'link').filter((t) => attr(t, 'rel') === 'stylesheet').map((t) => attr(t, 'href'));

test('each page renders with its heading, and none has a form', () => {
  for (const [path, status, heading] of PAGES) {
    const { response, html } = pages.get(path);
    assert.equal(response.status, status, path);
    assert.match(response.headers.get('content-type'), /^text\/html/, path);
    assert.match(html, /<html lang="en-GB"/, path);
    assert.ok(html.includes(`<h1>${heading}</h1>`), `${path}: h1 "${heading}"`);
    assert.equal(tags(html, 'form').length + tags(html, 'input').length, 0, `${path}: no form or input`);
  }
  // Sign-up and log-in send the browser to the tenant's own page (task P3-09b): a link, never a password field.
  assert.ok(pages.get('/sign-up').html.includes('href="/auth/sign-up"'));
  assert.ok(pages.get('/log-in').html.includes('href="/auth/log-in"'));
  for (const path of ['/sign-up', '/log-in']) assert.doesNotMatch(pages.get(path).html, /type="password"/, path);
});

test('every response carries the security headers, including the 404 page and static files', async () => {
  const css = stylesheets(pages.get('/').html)[0];
  assert.ok(css, 'the landing page links a stylesheet');
  const extra = await fetch(site.url + css, { signal: AbortSignal.timeout(5000) });
  await extra.arrayBuffer();
  const responses = [...[...pages].map(([path, { response }]) => [path, response]), [css, extra]];
  for (const [path, response] of responses) {
    const h = (name) => response.headers.get(name) ?? '';
    assert.equal(h('strict-transport-security'), 'max-age=63072000; includeSubDomains', path);
    assert.equal(h('x-content-type-options'), 'nosniff', path);
    assert.equal(h('referrer-policy'), 'strict-origin-when-cross-origin', path);
    assert.equal(h('permissions-policy'), 'camera=(), microphone=(), geolocation=(), display-capture=()', path);
    assert.equal(response.headers.get('x-powered-by'), null, path);
    const csp = Object.fromEntries(h('content-security-policy').split(';').map((d) => {
      const [name, ...values] = d.trim().split(/\s+/);
      return [name, values];
    }));
    const [self, nonce, strictDynamic, ...more] = csp['script-src'] ?? [];
    assert.deepEqual([self, strictDynamic, more], ["'self'", "'strict-dynamic'", []], `${path}: script-src`);
    assert.match(nonce, /^'nonce-[A-Za-z0-9+/]{22}=='$/, `${path}: script nonce`);
    assert.deepEqual(csp['style-src'], ["'self'", nonce], `${path}: style-src`);
    assert.deepEqual(csp['default-src'], ["'self'"], path);
    assert.deepEqual(csp['object-src'], ["'none'"], path);
    assert.deepEqual(csp['base-uri'], ["'none'"], path);
    assert.deepEqual(csp['frame-ancestors'], ["'none'"], path);
  }
});

test('every script carries this response\'s nonce, and the nonce is new for each response', () => {
  const nonces = new Set();
  for (const [path, { response, html }] of pages) {
    const nonce = response.headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1];
    nonces.add(nonce);
    const scripts = tags(html, 'script');
    assert.ok(scripts.length > 0, path);
    for (const script of scripts) assert.equal(attr(script, 'nonce'), nonce, `${path}: ${script}`);
    assert.doesNotMatch(html, /\sstyle="/, `${path}: no inline style attributes (style-src would block them)`);
    assert.doesNotMatch(html, /\son[a-z]+="/i, `${path}: no inline event handlers`);
  }
  assert.equal(nonces.size, pages.size);
});

test('nothing is loaded from another origin, and the CSS keeps the tokens as written', async () => {
  const sheets = new Set();
  for (const [path, { html }] of pages) {
    for (const [name, key] of [['script', 'src'], ['link', 'href'], ['img', 'src'], ['iframe', 'src']]) {
      for (const tag of tags(html, name)) {
        const value = attr(tag, key);
        if (value !== undefined) assert.match(value, /^\/(?!\/)/, `${path}: ${tag} is same-origin`);
      }
    }
    for (const sheet of stylesheets(html)) sheets.add(sheet);
  }
  assert.ok(sheets.size > 0);
  for (const sheet of sheets) {
    const css = await (await fetch(site.url + sheet, { signal: AbortSignal.timeout(5000) })).text();
    assert.doesNotMatch(css, /@import|@font-face|url\(\s*["']?(https?:)?\/\//i, `${sheet}: no external import, font or url`);
    // The build targets browsers with light-dark() (package.json browserslist), so it is not rewritten.
    assert.doesNotMatch(css, /lightningcss-(light|dark)/, `${sheet}: light-dark() is not polyfilled`);
  }
});

test('the privacy and terms drafts show every open legal point, and the processor list names each processor', () => {
  for (const path of ['/privacy', '/terms']) {
    const { html } = pages.get(path);
    const blocks = tags(html, '[a-z]+').filter((t) => attr(t, 'data-draft') === 'legal');
    assert.ok(blocks.length >= 5, `${path}: legal draft blocks`);
    for (const block of blocks) {
      // Only the Draft component may carry data-draft="legal" here: it is styled as a visible outlined box.
      assert.equal(attr(block, 'class'), 'draft', `${path}: ${block}`);
      assert.doesNotMatch(block, /\shidden|aria-hidden|style=/, `${path}: ${block}`);
    }
    assert.equal(html.split('<p class="draft__label">For Lewis to decide: ').length - 1, blocks.length, `${path}: each block is labelled`);
    assert.doesNotMatch(html, /coming soon/i, `${path}: the placeholder is gone`);
  }
  const processors = pages.get('/privacy').html.split('id="processors"')[1].split('</section>')[0];
  for (const name of ['ElevenLabs', 'Anthropic', 'Stripe', 'Microsoft Entra External ID', 'Microsoft Azure']) assert.ok(processors.includes(`<h3>${name}</h3>`), name);
});

test('app/tokens.css is an exact copy of design/tokens.css', () => {
  const design = readFileSync(new URL('../../design/tokens.css', import.meta.url), 'utf8');
  const site = readFileSync(new URL('../app/tokens.css', import.meta.url), 'utf8');
  assert.equal(site, design, 'copy design/tokens.css over site/app/tokens.css');
});

test('the landing page lists exactly the fallacies in docs/FALLACIES.md, in order', () => {
  const doc = parseFallacies(readFileSync(new URL('../../docs/FALLACIES.md', import.meta.url), 'utf8'));
  const listed = [...pages.get('/').html.matchAll(/<li class="name">([^<]*)<\/li>/g)].map((m) => m[1]);
  assert.deepEqual(listed, doc.map(({ name }) => name[0].toUpperCase() + name.slice(1)));
});

test('the privacy and terms pages say that Bluff\'s generated text is made by AI (task L-02)', () => {
  assert.ok(pages.get('/privacy').html.includes('its flags, explanations, answers and summaries are written by AI models from Anthropic, and Bluff labels them as made by AI'));
  assert.ok(pages.get('/terms').html.includes('are made by AI, and Bluff labels them as such. Card images also carry a machine-readable mark'));
});

// Task L-04 (bluff-eval/legal-risk-research.md, item 7; CAP 3.7, FTC v. Workado): no accuracy claim, and the
// plain line that Bluff is not a fact-checker or lie detector.
test('no page claims accuracy or lie detection, and the home page and FAQ say plainly what Bluff is not', () => {
  const CLAIMS = /\b\d{1,3}(\.\d+)?\s?% (accurate|accuracy|of (fallacies|lies))|\baccuracy of \d|\b(catches|finds|spots|flags) (every|all) (fallac|lie)|\blie[- ]detect(or|ion|s)?\b(?! )|\bdetects? lies\b|\b(always|100%) (right|accurate|correct)\b|\bnever (misses|wrong)\b|\bevery (possible )?fallac(y|ies) (is )?(marked|flagged|caught|found)|\b(detects?|catch(es)?|exposes?|spots?) (manipulation|spin|propaganda|dodg\w*|evasion)\b/i;
  // Saying what Bluff does not do is not a claim: those sentences are taken out first.
  const NOT = /\b(doesn't|does not|don't|do not|won't|will not|is not|not|never|no)\b[^.?]*\b(detect lies|lie detect\w*|accura\w*)[^.?]*[.?]|\bDoes Bluff [^?]*\?/gi;
  const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&rsquo;|’/g, "'");
  for (const [path, { html }] of pages) assert.doesNotMatch(text(html).replace(NOT, ''), CLAIMS, `${path}: an accuracy or lie-detection claim`);
  assert.match('Every possible fallacy marked, with a plain reason', CLAIMS, 'the old plan line would have failed');
  assert.match('Bluff detects lies in real time.', CLAIMS);
  assert.match('Bluff is 95% accurate.', CLAIMS);
  assert.match('Bluff detects spin and manipulation.', CLAIMS, 'task P4-22e');
  assert.match(text(pages.get('/').html), /It doesn't check facts or detect lies\./);
  assert.match(text(pages.get('/pricing').html), /Does Bluff check facts or detect lies\?\s+No\. Bluff doesn't check facts or detect lies\./);
  assert.match(text(pages.get('/pricing').html), /It is not a measure of how accurate Bluff is, and Bluff publishes no accuracy figure\./);
});

test('How it works shows the earlier demo while BLUFF_SCROLL_DEMO is off, and the scroll demo when it is on', async () => {
  const off = pages.get('/how-it-works').html;
  assert.equal(process.env.BLUFF_SCROLL_DEMO, undefined, 'off by default');
  assert.match(off, /<video[^>]*src="\/demo\/bluff-demo\.mp4"/);
  assert.doesNotMatch(off, /bluff-demo-scroll|class="laptop"/);
  process.env.BLUFF_SCROLL_DEMO = 'on';
  try {
    const on = await (await fetch(`${site.url}/how-it-works`, { signal: AbortSignal.timeout(5000) })).text();
    assert.match(on, /class="laptop"/);
    assert.match(on, /\/demo\/bluff-demo-scroll\.mp4/);
    assert.doesNotMatch(on, /src="\/demo\/bluff-demo\.mp4"/);
  } finally {
    delete process.env.BLUFF_SCROLL_DEMO;
  }
});

// Task P4-07: www.callbluff.app sends every request to https://callbluff.app, path and query kept, with the
// security headers; any other host (the old address included) is served as before.
test('www.callbluff.app redirects permanently to the same path and query on https://callbluff.app', async () => {
  const { request } = await import('node:http');
  const get = (host, path) => new Promise((resolve, reject) => {
    const req = request(`${site.url}${path}`, { headers: { host } }, (res) => { res.resume(); resolve(res); });
    req.on('error', reject);
    req.end();
  });
  const www = await get('www.callbluff.app', '/pricing?from=www&x=1');
  assert.equal(www.statusCode, 301);
  assert.equal(www.headers.location, 'https://callbluff.app/pricing?from=www&x=1');
  assert.match(www.headers['strict-transport-security'] ?? '', /max-age=\d+/);
  assert.equal((await get('WWW.callbluff.app:443', '/')).headers.location, 'https://callbluff.app/', 'case and port ignored');
  for (const host of ['callbluff.app', 'bluff-site-3e5ed6.azurewebsites.net']) {
    assert.equal((await get(host, '/pricing')).statusCode, 200, `${host} is served`);
  }
});
