// infra/site-practise-scope.sh (task P4-21), offline. The script parses; a dry run prints its Graph calls in
// order and makes none (a stand-in az fails the test if it runs); the only writes are one PATCH of the site's
// registration, which keeps what is there and adds the practise callback and the API scope, and one admin
// consent grant; it creates no secret and uses no beta endpoint; and it refuses a site origin with a path.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = new URL('../infra/site-practise-scope.sh', import.meta.url).pathname;
const source = readFileSync(SCRIPT, 'utf8');
const ORIGIN = 'https://bluff-site-3e5ed6.azurewebsites.net';

function dryRun(args) {
  const bin = mkdtempSync(join(tmpdir(), 'practise-scope-'));
  const marker = join(bin, 'called');
  for (const tool of ['az', 'curl', 'python3']) {
    writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> '${marker}'\nexit 1\n`);
    chmodSync(join(bin, tool), 0o755);
  }
  const result = spawnSync('bash', [SCRIPT, ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, DRY_RUN: '1', HOME: bin }, encoding: 'utf8' });
  const called = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, called, all: result.stdout + result.stderr };
}

test('the script parses, is strict, and reuses entra-setup.sh\'s tested Graph call', () => {
  assert.equal(spawnSync('bash', ['-n', SCRIPT]).status, 0);
  assert.match(source, /^set -euo pipefail$/m);
  assert.match(source, /COMPANION="\$\(dirname "\$0"\)\/entra-setup\.sh"/);
  assert.match(source, /ENTRA_SETUP_FUNCTIONS_ONLY=1 source "\$COMPANION"/);
});

test('a dry run makes no call; its only writes are the merged PATCH of Bluff site and the admin consent', () => {
  const run = dryRun(['bluffauth.onmicrosoft.com', ORIGIN]);
  assert.equal(run.status, 0, run.all);
  assert.equal(run.called, '', 'az, curl or python3 was run during a dry run');
  const calls = run.stderr.split('\n').filter((l) => l.startsWith('DRY RUN: az rest'));
  const writes = calls.filter((l) => !/--method GET /.test(l)).map((l) => /--method (\w+) --uri '([^']+)'/.exec(l).slice(1).join(' ').replace('https://graph.microsoft.com/v1.0', ''));
  assert.deepEqual(writes, ['PATCH /applications/<site>', 'POST /oauth2PermissionGrants']);
  const patch = calls.find((l) => /--method PATCH/.test(l));
  assert.ok(patch.includes(`"redirectUris":[<current>, "${ORIGIN}/practise/token/callback"]`), 'the callback added to the current list');
  assert.ok(patch.includes('"requiredResourceAccess":[<current>, {"resourceAppId":"<api>","resourceAccess":[{"id":"<scope>","type":"Scope"}]}]'), 'the scope added to the current list');
  assert.match(calls.find((l) => /--method POST/.test(l)), /"consentType":"AllPrincipals".*"scope":"audio\.stream"/);
  // The current lists are read before the PATCH.
  const readAt = calls.findIndex((l) => /select=web,requiredResourceAccess/.test(l));
  assert.ok(readAt >= 0 && readAt < calls.indexOf(patch));
});

test('no secret, no beta endpoint, no subscription; a site origin with a path, or none, is refused', () => {
  assert.doesNotMatch(source, /passwordCredentials|addPassword|keyCredentials|graph\.microsoft\.com\/beta|az account set|--subscription/);
  for (const bad of [['bluffauth.onmicrosoft.com'], ['bluffauth.onmicrosoft.com', 'http://bluff-site.example'], ['bluffauth.onmicrosoft.com', `${ORIGIN}/practise`], ['bluffauth.onmicrosoft.com', `${ORIGIN}?x=1`]]) {
    const run = dryRun(bad);
    assert.equal(run.status, 1, bad.join(' '));
    assert.equal(run.called, '');
    assert.doesNotMatch(run.stderr, /DRY RUN: az rest/, 'nothing attempted');
  }
});

test('without its companion, entra-setup.sh, it stops first, says to upload it, and calls nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'practise-scope-alone-'));
  const copy = join(dir, 'site-practise-scope.sh');
  writeFileSync(copy, source);
  const bin = mkdtempSync(join(tmpdir(), 'practise-scope-bin-'));
  const marker = join(bin, 'called');
  writeFileSync(join(bin, 'az'), `#!/bin/sh\necho "az $*" >> '${marker}'\nexit 1\n`);
  chmodSync(join(bin, 'az'), 0o755);
  const run = spawnSync('bash', [copy, 'bluffauth.onmicrosoft.com', ORIGIN], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin }, encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^STOP: entra-setup\.sh is missing\. Upload entra-setup\.sh as well, into the same folder as this script/);
  assert.equal(existsSync(marker), false, 'nothing was called');
  assert.match(source, /upload both files/);
  rmSync(dir, { recursive: true, force: true });
  rmSync(bin, { recursive: true, force: true });
});

test('when signed in to another tenant, it offers the device-code sign-in to the right one, then checks again', () => {
  assert.match(source, /az login --tenant "\$TENANT_ARG" --allow-no-subscriptions --use-device-code --output none \|\| stop 'az login did not complete\. Nothing was changed\.'/);
  const order = ['az account show --query tenantId', 'az login --tenant', "TENANT_ID=$(graph GET", 'case "$TENANT_ARG" in "$TENANT_ID"|"$DOMAIN")', 'Type yes to continue'];
  const at = order.map((s) => source.indexOf(s));
  assert.ok(at.every((i) => i > 0) && at.every((i, n) => n === 0 || i > at[n - 1]), 'sign in, then read the tenant, then check it, then ask');
  const run = dryRun(['bluffauth.onmicrosoft.com', ORIGIN]);
  assert.match(run.stderr, /DRY RUN: az login --tenant 'bluffauth\.onmicrosoft\.com' --allow-no-subscriptions --use-device-code --output none \(if not already in it\)/);
  assert.equal(run.called, '');
});
