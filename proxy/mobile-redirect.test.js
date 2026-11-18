// infra/mobile-redirect.sh (task P4-14), offline. The script parses and reuses entra-setup.sh's Graph call; a
// dry run makes no call (a stand-in az fails the test if it runs); its only write is one PATCH of the
// extension's registration that keeps the current mobile redirects and adds bluff://auth, leaving the SPA list
// alone; it creates no secret, no registration and no grant, and uses no beta endpoint. The phone app's own
// redirect (mobile/src/auth-config.ts) must be the address this adds.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = new URL('../infra/mobile-redirect.sh', import.meta.url).pathname;
const source = readFileSync(SCRIPT, 'utf8');

function dryRun(args) {
  const bin = mkdtempSync(join(tmpdir(), 'mobile-redirect-'));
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

test('the script parses, is strict, signs in first and reuses entra-setup.sh\'s tested Graph call', () => {
  assert.equal(spawnSync('bash', ['-n', SCRIPT]).status, 0);
  assert.match(source, /^set -euo pipefail$/m);
  assert.match(source, /ENTRA_SETUP_FUNCTIONS_ONLY=1 source "\$COMPANION"/);
  assert.match(source, /upload both files/);
  const order = ['az account show --query tenantId', 'az login --tenant', "TENANT_ID=$(graph GET", 'case "$TENANT_ARG" in "$TENANT_ID"|"$DOMAIN")', 'Type yes to continue'];
  const at = order.map((s) => source.indexOf(s));
  assert.ok(at.every((i) => i > 0) && at.every((i, n) => n === 0 || i > at[n - 1]), 'sign in, read the tenant, check it, then ask');
});

test('a dry run makes no call; its only write is the merged PATCH of the extension\'s mobile redirects', () => {
  const run = dryRun(['bluffauth.onmicrosoft.com']);
  assert.equal(run.status, 0, run.all);
  assert.equal(run.called, '', 'az, curl or python3 was run during a dry run');
  const calls = run.stderr.split('\n').filter((l) => l.startsWith('DRY RUN: az rest'));
  const writes = calls.filter((l) => !/--method GET /.test(l)).map((l) => /--method (\w+) --uri '([^']+)'/.exec(l).slice(1).join(' ').replace('https://graph.microsoft.com/v1.0', ''));
  assert.deepEqual(writes, ['PATCH /applications/<extension>']);
  const patch = calls.find((l) => /--method PATCH/.test(l));
  assert.ok(patch.includes('{"publicClient":{"redirectUris":[<current>, "bluff://auth"]}}'), 'added to the current list, nothing else');
  assert.doesNotMatch(patch, /"spa"|requiredResourceAccess/, 'the SPA redirect and permissions untouched');
  const readAt = calls.findIndex((l) => /select=publicClient/.test(l));
  assert.ok(readAt >= 0 && readAt < calls.indexOf(patch), 'the current list is read first');
});

test('no secret, no new registration or grant, no beta endpoint; the app\'s redirect is the one added', () => {
  assert.doesNotMatch(source, /passwordCredentials|addPassword|keyCredentials|oauth2PermissionGrants|POST \/applications|graph\.microsoft\.com\/beta|az account set|--subscription|isFallbackPublicClient/);
  const app = readFileSync(new URL('../mobile/src/auth-config.ts', import.meta.url), 'utf8');
  assert.match(app, /redirectUri: 'bluff:\/\/auth'/);
  assert.match(readFileSync(new URL('../mobile/app.json', import.meta.url), 'utf8'), /"scheme": "bluff"/);
  const run = dryRun([]);
  assert.equal(run.status, 1);
  assert.equal(run.called, '');
});
