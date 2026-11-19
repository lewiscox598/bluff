// infra/signin-branding.sh (task P4-03), offline. The script parses; a dry run prints every Graph call in
// order and makes none (a stand-in az and curl fail the test if they are run); it touches only the default
// branding, through v1.0; it never prints or passes the token on a command line; and the logos and text
// are within Graph's documented limits.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pngSize } from './package-extension.js';

const SCRIPT = new URL('../infra/signin-branding.sh', import.meta.url).pathname;
const source = readFileSync(SCRIPT, 'utf8');
const logo = (name) => new URL(`../infra/branding/${name}`, import.meta.url).pathname;

function dryRun(args) {
  const bin = mkdtempSync(join(tmpdir(), 'branding-'));
  const marker = join(bin, 'called');
  for (const tool of ['az', 'curl']) {
    writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> '${marker}'\nexit 1\n`);
    chmodSync(join(bin, tool), 0o755);
  }
  const result = spawnSync('bash', [SCRIPT, ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, DRY_RUN: '1', HOME: bin }, encoding: 'utf8' });
  const called = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, called, all: result.stdout + result.stderr };
}

test('the script parses, is strict, and needs the tenant', () => {
  assert.equal(spawnSync('bash', ['-n', SCRIPT]).status, 0);
  assert.match(source, /^set -euo pipefail$/m);
  const none = dryRun([]);
  assert.equal(none.status, 1);
  assert.match(none.all, /Usage:/);
});

test('a dry run prints the branding calls in order and makes none', () => {
  const run = dryRun(['bluffcustomers.onmicrosoft.com']);
  assert.equal(run.status, 0, run.all);
  assert.equal(run.called, '', 'az or curl was run during a dry run');
  const writes = run.stderr.split('\n').filter((l) => /^DRY RUN: (az rest --method (PATCH|PUT|POST|DELETE)|curl )/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, '{id}').replace(/ --body .*| -H .*/, ''));
  assert.deepEqual(writes, [
    "DRY RUN: az rest --method PATCH --uri 'https://graph.microsoft.com/v1.0/organization/{id}/branding' --headers 'Accept-Language=0'",
    "DRY RUN: curl -X PUT 'https://graph.microsoft.com/v1.0/organization/{id}/branding/localizations/0/bannerLogo'",
    "DRY RUN: curl -X PUT 'https://graph.microsoft.com/v1.0/organization/{id}/branding/localizations/0/squareLogo'",
  ]);
});

test('only v1.0 and only the branding; no beta, no subscription, no secret, and the token is never shown', () => {
  const code = source.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
  assert.doesNotMatch(code, /graph\.microsoft\.com\/beta/);
  assert.doesNotMatch(code, /az (group|resource|account set|ad app|ad sp)|--subscription|addPassword|passwordCredentials/);
  const paths = [...code.matchAll(/graph (?:PATCH|PUT|POST|DELETE) "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(paths, ['/organization/$TENANT_ID/branding']);
  assert.match(code, /-H @"\$TMP\/auth"/, 'the token goes in a header file');
  assert.doesNotMatch(code, /echo[^\n]*\$token|Bearer \$token|-H "Authorization/, 'the token is never echoed or put on a command line');
  assert.match(code, /umask 077/);
  assert.match(code, /trap 'rm -rf "\$TMP"' EXIT/);
});

test('the logos and the text are within Graph\'s limits', () => {
  const banner = pngSize(readFileSync(logo('banner-logo.png')).toString('latin1'));
  assert.ok(banner && banner.width <= 245 && banner.height <= 36, `banner ${JSON.stringify(banner)}`);
  const square = pngSize(readFileSync(logo('square-logo.png')).toString('latin1'));
  assert.ok(square && square.width <= 240 && square.height <= 240, `square ${JSON.stringify(square)}`);
  assert.ok(statSync(logo('square-logo.png')).size <= 10 * 1024, 'square logo at most 10 KB');
  const body = JSON.parse(/BRANDING_BODY=\$\(cat <<JSON\n(.*)\nJSON/.exec(source)[1].replaceAll('$SITE', 'https://bluff-site-3e5ed6.azurewebsites.net'));
  assert.match(body.backgroundColor, /^#[0-9A-F]{6}$/);
  assert.ok(body.signInPageText.length <= 1024);
  assert.ok(body.usernameHintText.length <= 64 && !/https?:|</.test(body.usernameHintText));
  for (const key of ['customPrivacyAndCookiesUrl', 'customTermsOfUseUrl']) assert.ok(body[key].length <= 128 && body[key].startsWith('https://'), key);
  assert.equal(body.backgroundColor.toLowerCase(), /--background: light-dark\((#[0-9a-f]{6})/.exec(readFileSync(new URL('../extension/tokens.css', import.meta.url), 'utf8'))[1], 'the brand\'s background');
});
