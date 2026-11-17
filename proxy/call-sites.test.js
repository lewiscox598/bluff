// Live calls and meetings (task L-01, extension/call-sites.js): the list matches the call sites and their
// subdomains, never a look-alike, and the service worker refuses them before anything else happens.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CALL_SITES, CALL_SITE_REASON, isCallSite } from '../extension/call-sites.js';

test('known call and meeting sites, and their subdomains, are matched', () => {
  for (const url of [
    'https://meet.google.com/abc-defg-hij', 'https://app.zoom.us/wc/123/join', 'https://us02web.zoom.us/j/123', 'https://zoom.us/wc/join/1',
    'https://teams.microsoft.com/_#/calling', 'https://teams.live.com/meet/123', 'https://acme.webex.com/meet/jo', 'https://whereby.com/room',
    'https://discord.com/channels/1/2', 'https://ptb.discord.com/channels/1', 'https://web.whatsapp.com/', 'https://www.messenger.com/t/1',
    'https://www.facebook.com/messages/t/1', 'https://www.facebook.com/groupcall/ROOM', 'https://www.instagram.com/direct/inbox/',
    'https://meet.jit.si/Room', 'https://facetime.apple.com/join', 'https://app.slack.com/huddle/T1/C1', 'HTTPS://MEET.GOOGLE.COM/x',
    'https://meet.google.com./abc',
  ]) assert.equal(isCallSite(url), true, url);
});

test('look-alikes, other pages of the same company, and anything that is not a web address are not', () => {
  for (const url of [
    'https://zoom.us.example.com/', 'https://notzoom.us/', 'https://meet.google.com.example.org/', 'https://example.com/meet.google.com',
    'https://www.google.com/search?q=meet', 'https://www.youtube.com/watch?v=1', 'https://www.facebook.com/watch/?v=1', 'https://www.facebook.com/messagesx',
    'https://www.instagram.com/reel/1', 'https://www.microsoft.com/teams', 'https://news.example/zoom.us', 'chrome://newtab/', 'file:///meet.google.com',
    '', undefined, null, 'not a url',
  ]) assert.equal(isCallSite(url), false, String(url));
});

test('one clean list, and the reason in plain words', () => {
  for (const [site, prefix] of CALL_SITES) {
    assert.equal(site, site.toLowerCase(), site);
    assert.doesNotMatch(site, /^www\.|\/|:/, `${site}: a bare host`);
    if (prefix !== null) assert.match(prefix, /^\/[a-z]+$/, `${site}: a path prefix`);
  }
  assert.equal(new Set(CALL_SITES.map(([s, p]) => `${s}${p ?? ''}`)).size, CALL_SITES.length, 'no repeats');
  assert.equal(CALL_SITE_REASON, 'Bluff doesn’t listen to live calls, where everyone would need to agree to being recorded.');
});

test('the service worker refuses a call site before the sign-in, the stream or the offscreen document', () => {
  const source = readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function startCapture(');
  const body = source.slice(start, source.indexOf('\n}\n', start));
  const check = body.indexOf('if (isCallSite(tab?.url))');
  assert.ok(check > 0, 'startCapture checks the tab');
  for (const later of ['currentCredential()', 'getMediaStreamId', 'offscreen.createDocument']) assert.ok(body.indexOf(later) > check, `${later} comes after the check`);
  assert.match(body.slice(check, check + 200), /return \{ started: false \};/);
});
