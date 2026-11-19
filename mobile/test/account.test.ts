// "Delete account" (task P4-17): the app opens the website's delete-only page in the system browser, at the
// site's own address, and that page is on the site's route list. Nothing else in the app links to the site.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DELETE_ACCOUNT, SITE_URL } from '../src/account.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the delete item opens the delete-only page on the site, in the system browser', () => {
  assert.ok(read('../../extension/site-url.js').includes(`'${SITE_URL}'`), 'the site address is the extension\'s');
  assert.equal(DELETE_ACCOUNT.url, `${SITE_URL}/delete-account`);
  assert.equal(DELETE_ACCOUNT.label, 'Delete account');
  assert.match(read('../../site/lib/routes.js'), /\{ path: '\/delete-account', kind: 'page', user: 'session' \}/);
  const app = read('../App.tsx');
  assert.match(app, /label=\{DELETE_ACCOUNT\.label\} onPress=\{\(\) => \{ WebBrowser\.openBrowserAsync\(DELETE_ACCOUNT\.url\)/);
  assert.doesNotMatch(app, /https?:\/\/|pricing|subscribe|checkout/i, 'no other link to the site, and nothing about paying');
});
