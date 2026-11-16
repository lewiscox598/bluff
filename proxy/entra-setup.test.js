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
  ]);
  // The user flow goes through Microsoft Graph PowerShell, signed in with EventListener.ReadWrite.All,
  // which Azure CLI's token cannot carry.
  const pwsh = run.stderr.split('\n').filter((l) => l.startsWith('DRY RUN: pwsh: '));
  assert.match(pwsh[0], /^DRY RUN: pwsh: Connect-MgGraph -TenantId '[^']+' -Scopes 'EventListener\.ReadWrite\.All' -UseDeviceAuthentication -NoWelcome$/);
  const psWrites = pwsh.filter((l) => / -Method POST /.test(l)).map((l) => /-Uri '([^']+)'/.exec(l)[1].replace('https://graph.microsoft.com/v1.0', ''));
  assert.deepEqual(psWrites, [
    '/identity/authenticationEventsFlows', // SignUpSignIn
    '/identity/authenticationEventsFlows/{flow id}/conditions/applications/includeApplications',
    '/identity/authenticationEventsFlows/{flow id}/conditions/applications/includeApplications',
  ]);
  assert.match(run.stdout, /a second device code/);
  assert.match(run.stdout, /"Microsoft Graph Command Line Tools"/);
  assert.match(run.stdout, /Consent on behalf of your organization/);
  assert.match(run.stdout, /You have 2 minutes per code/);
  assert.match(run.stdout, /If you see 'Need admin approval', you are signed in with the wrong account/);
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

test('the user flow calls are made only in Graph PowerShell, with the values passed in through the environment', () => {
  const code = source.replace(/^\s*#.*$/gm, '');
  assert.doesNotMatch(code, /graph (GET|POST|PATCH) [^\n]*authenticationEventsFlows/, 'no user flow call through az rest');
  const block = source.slice(source.indexOf("<<'POWERSHELL'"), source.indexOf('\nPOWERSHELL\n'));
  assert.ok(block.length > 100, 'the PowerShell block is a quoted heredoc, so Bash puts nothing into it');
  assert.doesNotMatch(block, /\$(TENANT_ID|EXT_APP_ID|SITE_APP_ID|FLOW_ID)\b/, 'no Bash value is spliced into the PowerShell code');
  assert.match(block, /Connect-MgGraph -TenantId \$env:BLUFF_TENANT_ID -Scopes 'EventListener\.ReadWrite\.All' -UseDeviceAuthentication -NoWelcome/);
  assert.match(block, /\$context\.Scopes -contains 'EventListener\.ReadWrite\.All'/);
  const pattern = 'does not exist|NotFound|Request_ResourceNotFound|NoBackingApplicationObject|does not reference a valid application';
  assert.ok(block.includes(`$text -match '${pattern}'`), 'PowerShell retries the same not-found answers as Bash');
  assert.ok(source.includes(`NOT_FOUND='${pattern}'`));
  // Each error's text includes the error record itself, so Graph's JSON reaches the retry check and STOP.
  assert.equal((block.match(/\$text = "\$_ \$\(\$_\.Exception\.Message\) \$\(\$_\.ErrorDetails\.Message\)"/g) ?? []).length, 2);
  // A device code lasts two minutes: the sign-in is tried up to three times, each with a new code.
  assert.match(block, /for \(\$signIn = 1; ; \$signIn\+\+\) \{\n  try \{\n    Connect-MgGraph [^\n]+\n    break/);
  assert.match(block, /if \(\$signIn -lt 3 -and \$text -match 'timed out\|timeout\|expired\|code_expired'\) \{\n      Write-Host 'Sign-in timed out; a new code follows\.'/);
  assert.match(block, /STOP: paste this back to Claude Code/);
  assert.match(source, /pwsh -NoProfile -Command "\$FLOW_PS"/);
});

// Runs graph() alone, with a stand-in az that fails `failures` times with `error` before answering.
function graphWith(error, failures) {
  const bin = mkdtempSync(join(tmpdir(), 'entra-'));
  const count = join(bin, 'count');
  writeFileSync(join(bin, 'az'), `#!/bin/sh\nn=$(cat '${count}' 2>/dev/null || echo 0); n=$((n + 1)); echo $n > '${count}'\n`
    + `if [ $n -le ${failures} ]; then echo "ERROR: ${error}" >&2; exit 1; fi\necho 0000-flow\n`);
  chmodSync(join(bin, 'az'), 0o755);
  const result = spawnSync('bash', ['-c', `. '${SCRIPT}' tenant; STEP='read something'; graph GET /x '' id`], {
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, ENTRA_SETUP_FUNCTIONS_ONLY: '1', RETRY_SECONDS: '0' }, encoding: 'utf8',
  });
  const calls = Number(readFileSync(count, 'utf8'));
  rmSync(bin, { recursive: true, force: true });
  return { ...result, calls };
}

test('a "not found" answer from Graph is retried, and any other error stops at once', () => {
  const cases = [
    ['NotFound twice, then found', 'Request_ResourceNotFound: Resource does not exist', 2, 0, 3],
    ['a service principal before Graph sees its app', 'NoBackingApplicationObject: The service principal does not reference a valid application object', 1, 0, 2],
    ['still not found after six tries', 'NotFound', 9, 1, 6],
    ['another error', 'Authorization_RequestDenied: Insufficient privileges', 1, 1, 1],
  ];
  for (const [name, error, failures, status, calls] of cases) {
    const run = graphWith(error, failures);
    assert.equal(run.status, status, `${name}: ${run.stdout}${run.stderr}`);
    assert.equal(run.calls, calls, name);
    if (status === 0) assert.equal(run.stdout.trim(), '0000-flow', name);
    else assert.match(run.stderr, /FAILED at: read something[\s\S]*Graph said: ERROR: .*\nSTOP: paste this back to Claude Code/, name);
  }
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

test('a failure inside a command substitution still prints STOP, on stderr', () => {
  const bin = mkdtempSync(join(tmpdir(), 'entra-'));
  // az: not signed in yet, a login that works, then every Graph call fails.
  writeFileSync(join(bin, 'az'), '#!/bin/sh\ncase "$1 $2" in\n  "account show") exit 1 ;;\n  "login --tenant") exit 0 ;;\nesac\necho "ERROR: Authorization_RequestDenied" >&2\nexit 1\n');
  chmodSync(join(bin, 'az'), 0o755);
  const run = spawnSync('bash', [SCRIPT, 'bluffcustomers.onmicrosoft.com'], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, RETRY_SECONDS: '0' }, encoding: 'utf8' });
  rmSync(bin, { recursive: true, force: true });
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /FAILED at: 1\. read the tenant\nGraph said: ERROR: Authorization_RequestDenied\nSTOP: paste this back to Claude Code/);
});
