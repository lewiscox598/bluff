// infra/entra-setup.sh (task P3-02b), offline. The script parses; a dry run prints every Graph call without
// making any (a stand-in az and curl fail the test if they are run); it creates no secret, uses no beta
// endpoint and touches no subscription; and it refuses to run without the tenant argument.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = new URL('../infra/entra-setup.sh', import.meta.url).pathname;
const source = readFileSync(SCRIPT, 'utf8');

function dryRun(args) {
  const bin = mkdtempSync(join(tmpdir(), 'entra-'));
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

test('the script parses and is strict', () => {
  assert.equal(spawnSync('bash', ['-n', SCRIPT]).status, 0);
  assert.match(source, /^set -euo pipefail$/m);
});

test('a dry run prints every Graph call in order and makes none', () => {
  const run = dryRun(['bluffcustomers.onmicrosoft.com']);
  assert.equal(run.status, 0, run.all);
  assert.equal(run.called, '', 'az or curl was run during a dry run');
  const calls = run.stderr.split('\n').filter((l) => l.startsWith('DRY RUN: az rest')).map((l) => {
    const [, method, uri] = /--method (\w+) --uri '([^']+)'/.exec(l);
    return `${method} ${uri.replace('https://graph.microsoft.com/v1.0', '').replace(/\?.*$/, '').replace(/<[^>]+>/g, '{id}')}`;
  });
  const writes = calls.filter((c) => !c.startsWith('GET'));
  assert.deepEqual(writes, [
    'POST /applications', // Bluff API
    'PATCH /applications/{id}', // its App ID URI, audio.stream scope and token version
    'POST /servicePrincipals',
    'POST /applications', // Bluff extension
    'POST /servicePrincipals',
    'POST /oauth2PermissionGrants', // admin consent
    'POST /applications', // Bluff site
    'POST /servicePrincipals',
    'POST /identity/authenticationEventsFlows', // SignUpSignIn
    'POST /identity/authenticationEventsFlows/{id}/conditions/applications/includeApplications',
    'POST /identity/authenticationEventsFlows/{id}/conditions/applications/includeApplications',
  ]);
  assert.ok(calls.filter((c) => c.startsWith('GET /applications')).length >= 3, 'each app is looked for by name before it is created');
  assert.match(run.all, /"spa":\{"redirectUris":\["https:\/\/ijmnaofgeenpabmhgglmpcibjnepacgf\.chromiumapp\.org\/"\]\}/);
  assert.match(run.all, /"web":\{"redirectUris":\["http:\/\/localhost:3000\/auth\/callback"\]\}/);
  assert.match(run.all, /"requestedAccessTokenVersion":2/);
  assert.match(run.all, /"value":"audio\.stream","type":"Admin","isEnabled":true/);
  assert.match(run.all, /"identityProviders":\[\{"id":"EmailPassword-OAUTH"\}\]/);
  assert.match(run.all, /"consentType":"AllPrincipals"/);
  assert.match(run.all, /DRY RUN: az login --tenant 'bluffcustomers\.onmicrosoft\.com' --allow-no-subscriptions --use-device-code/);
  for (const label of ['Tenant ID:', 'Domain:', 'OpenID metadata address:', 'Bluff API client ID:', 'Bluff extension client ID:', 'Bluff site client ID:', 'Scope:']) {
    assert.ok(run.stdout.includes(label), label);
  }
  assert.match(run.stdout, /Scope: +api:\/\/.+\/audio\.stream/);
});

test('no secret, no beta endpoint, no subscription and no Azure resource', () => {
  const code = source.replace(/^\s*#.*$/gm, '');
  for (const banned of [/passwordCredentials|addPassword|keyCredentials|clientSecret/i, /graph\.microsoft\.com\/beta/, /az (group|resource|account set|deployment|ad app credential)/, /--subscription/]) {
    assert.doesNotMatch(code, banned, String(banned));
  }
  // Each Graph endpoint the script calls has its Microsoft Learn page in a comment.
  for (const page of ['application-post-applications', 'application-update', 'application-list', 'serviceprincipal-post-serviceprincipals',
    'oauth2permissiongrant-post', 'identitycontainer-post-authenticationeventsflows', 'identitycontainer-list-authenticationeventsflows',
    'authenticationconditionsapplications-post-includeapplications', 'organization-list']) {
    assert.match(source, new RegExp(`https://learn\\.microsoft\\.com/en-us/graph/api/${page}\\?view=graph-rest-1\\.0`), page);
  }
});

test('without the tenant argument it stops before doing anything', () => {
  const run = dryRun([]);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /Usage: bash entra-setup\.sh/);
  assert.equal(run.called, '');
});
