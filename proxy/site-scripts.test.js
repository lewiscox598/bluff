// infra/site-credential.sh and infra/site-settings.sh (task P3-09b), offline. Both parse and are strict; a
// dry run prints both sign-ins and every call while making none (stand-in az, curl and openssl fail the
// test if they run); no secret is created or shown; the certificate's key cannot be exported; and every
// service call has its Microsoft Learn page.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const script = (name) => new URL(`../infra/${name}`, import.meta.url).pathname;
const source = (name) => readFileSync(script(name), 'utf8');
const SUB = '11111111-2222-3333-4444-555555555555';
const TENANT = '9d348d6b-409c-4c2c-9e03-4f63e0b8b830';

function dryRun(name, args) {
  const bin = mkdtempSync(join(tmpdir(), 'site-scripts-'));
  const marker = join(bin, 'called');
  for (const tool of ['az', 'curl', 'openssl', 'python3']) {
    writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> '${marker}'\nexit 1\n`);
    chmodSync(join(bin, tool), 0o755);
  }
  const result = spawnSync('bash', [script(name), ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, DRY_RUN: '1', HOME: bin }, encoding: 'utf8' });
  const called = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, called };
}

test('both scripts parse, are strict, and stop with usage when the arguments are missing', () => {
  for (const [name, args] of [['site-credential.sh', [SUB]], ['site-settings.sh', []]]) {
    assert.equal(spawnSync('bash', ['-n', script(name)]).status, 0, name);
    assert.match(source(name), /^set -euo pipefail$/m, name);
    const run = dryRun(name, args);
    assert.equal(run.status, 1, name);
    assert.match(run.stdout, /^Usage: bash /, name);
    assert.equal(run.called, '', name);
  }
});

test('the credential script\'s dry run shows both sign-ins and every call, and makes none', () => {
  const run = dryRun('site-credential.sh', [SUB, TENANT]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(run.called, '', 'a tool ran during a dry run');
  const calls = run.stderr.split('\n').filter((l) => l.startsWith('DRY RUN: '));
  const order = [
    `az account set --subscription '${SUB}'`,
    'az login --use-device-code',
    'az keyvault show',
    'az role assignment create --assignee-object-id <A._find_your_account> --assignee-principal-type User --role Key Vault Certificates Officer',
    'az keyvault certificate create',
    'az keyvault certificate show --vault-name kv-bluff-97d22f --name bluff-site-signin --query kid',
    'az keyvault certificate download',
    'az role assignment create --assignee-object-id <A2._find_the_site_s_identity> --assignee-principal-type ServicePrincipal --role 12338af0-0e69-4776-bea7-57ae8d297424',
    'az webapp config appsettings set --name bluff-site-97d22f --resource-group rg-bluff --settings SITE_KEY_ID=',
    `az login --tenant '${TENANT}' --allow-no-subscriptions --use-device-code`,
    'az rest --method GET --uri https://graph.microsoft.com/v1.0/organization',
    "az rest --method GET --uri https://graph.microsoft.com/v1.0/applications?$filter=appId%20eq%20'5baf5887-ae14-49c3-9b2b-9a47fb71ad1f'",
    'az rest --method PATCH --uri https://graph.microsoft.com/v1.0/applications/<B4._find_the_Bluff_site_registration> --headers Content-Type=application/json --body @',
    'az rest --method GET --uri https://graph.microsoft.com/v1.0/applications/<B4._find_the_Bluff_site_registration>?$select=web --query web.redirectUris',
    'az rest --method PATCH --uri https://graph.microsoft.com/v1.0/applications/<B4._find_the_Bluff_site_registration> --headers Content-Type=application/json --body @<the body above>',
  ];
  let at = 0;
  for (const expected of order) {
    const found = calls.findIndex((c, i) => i >= at && c.includes(expected));
    assert.ok(found >= 0, `missing or out of order: ${expected}`);
    at = found + 1;
  }
  assert.match(run.stderr, /the body: \{"keyCredentials":\[\{"type":"AsymmetricX509Cert","usage":"Verify","key":"<the public certificate, base64>"/);
  assert.match(run.stderr, /"startDateTime":"<A1\._read_when_the_certificate_starts>","endDateTime":"<A1\._read_when_the_certificate_expires>"/);
  // Only the redirect list is sent, never the whole web object.
  assert.match(run.stderr, /the body: \{"web":\{"redirectUris":\[\.\.\.the existing ones, \+ any of https:\/\/callbluff\.app\/auth\/callback https:\/\/bluff-site-3e5ed6\.azurewebsites\.net\/auth\/callback not there yet\]\}\}/);
  // The tenant is checked by its ID alone, read with a plain query (no join with a literal separator).
  assert.match(run.stderr, /organization\?\$select=id --query value\[0\]\.id --output tsv/);
  assert.doesNotMatch(source('site-credential.sh'), /join\(/);
  for (const label of ['Key Vault:', 'Signing key ID:', 'Certificate thumbprint:', 'Site app:', 'Bluff site:']) assert.ok(run.stdout.includes(label), label);
});

test('the settings script\'s dry run makes the session key through a pipe and sets references only', () => {
  const run = dryRun('site-settings.sh', [SUB]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(run.called, '', 'a tool ran during a dry run');
  assert.match(run.stderr, /az keyvault secret set --vault-name kv-bluff-97d22f --name site-session-key --file <\(openssl rand -base64 32\)/);
  const settings = run.stderr.split('\n').find((l) => l.includes('appsettings set'));
  for (const name of ['SESSION_KEY', 'BLUFF_APP_DB_PASSWORD', 'STRIPE_RESTRICTED_KEY']) {
    assert.match(settings, new RegExp(`${name}=@Microsoft\\.KeyVault\\(SecretUri=https://kv-bluff-97d22f\\.vault\\.azure\\.net/secrets/[a-z-]+\\) `), name);
  }
  assert.match(settings, /BLUFF_SITE_URL=https:\/\/callbluff\.app /);
  // The price ID is read from the API app's settings (P3-14), not typed in.
  assert.match(run.stderr, /appsettings list --name bluff-api-97d22f --resource-group rg-bluff --query \[\?name=='STRIPE_PRICE_ID'\]\.value \| \[0\] --output tsv/);
  assert.match(settings, /STRIPE_PRICE_ID=<read_the_price_ID_from_the_API_app> /);
});

test('no secret is made or shown, the key cannot be exported, and every call has its Learn page', () => {
  const credential = source('site-credential.sh').replace(/^\s*#.*$/gm, '');
  assert.match(credential, /"keyProperties": \{ "exportable": false, "keyType": "RSA", "keySize": 2048/);
  for (const name of ['site-credential.sh', 'site-settings.sh']) {
    const code = source(name).replace(/^\s*#.*$/gm, '');
    for (const banned of [/addPassword|passwordCredentials|clientSecret|client_secret/i, /graph\.microsoft\.com\/beta/, /secret show|--query value/, /echo[^\n]*\$\(openssl/]) {
      assert.doesNotMatch(code, banned, `${name}: ${banned}`);
    }
  }
  // The session key goes from openssl to Key Vault through a pipe, never through a variable or argument.
  assert.match(source('site-settings.sh'), /--file <\(openssl rand -base64 32 \| tr -d '\\n'\)/);
  for (const page of [
    'learn.microsoft.com/en-us/azure/key-vault/certificates/about-certificates',
    'learn.microsoft.com/en-us/azure/key-vault/general/rbac-guide',
    'learn.microsoft.com/en-us/cli/azure/keyvault/certificate',
    'learn.microsoft.com/en-us/cli/azure/webapp/config/appsettings',
    'learn.microsoft.com/en-us/graph/api/organization-list?view=graph-rest-1.0',
    'learn.microsoft.com/en-us/graph/api/application-list?view=graph-rest-1.0',
    'learn.microsoft.com/en-us/graph/api/application-update?view=graph-rest-1.0',
    'learn.microsoft.com/en-us/graph/api/application-addkey?view=graph-rest-1.0',
  ]) assert.ok(source('site-credential.sh').includes(page), page);
  assert.ok(source('site-settings.sh').includes('learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references'));
});

// A stand-in az for real (not dry) runs: answers by command, and fails anything not listed with the given error.
function standIn(bin, answers, error) {
  const cases = Object.entries(answers).map(([pattern, reply]) => `  ${pattern}) ${reply} ;;`).join('\n');
  writeFileSync(join(bin, 'az'), `#!/bin/sh\ncase "$*" in\n${cases}\nesac\necho "${error}" >&2\nexit 1\n`);
  chmodSync(join(bin, 'az'), 0o755);
}
function realRun(name, args, answers, error) {
  const bin = mkdtempSync(join(tmpdir(), 'site-scripts-'));
  standIn(bin, answers, error);
  const result = spawnSync('bash', [script(name), ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, WAIT_SECONDS: '0' }, encoding: 'utf8' });
  rmSync(bin, { recursive: true, force: true });
  return result;
}

test('a failure inside a command substitution still prints STOP, on stderr, in both scripts', () => {
  const signedIn = { '"account set"*': 'exit 0', '"account show"*': `echo ${SUB}; exit 0` };
  for (const name of ['site-settings.sh', 'site-credential.sh']) {
    const run = realRun(name, name === 'site-settings.sh' ? [SUB] : [SUB, TENANT], signedIn, 'ERROR: AuthorizationFailed');
    assert.notEqual(run.status, 0, name);
    assert.match(run.stderr, /FAILED at: (A\. )?check the subscription\naz said: ERROR: AuthorizationFailed\nSTOP: paste this back to Claude Code/, name);
  }
});

test('the certificate is treated as missing only on "not found"; any other error stops before creating one', () => {
  const upToCertificate = {
    '"account set"*': 'exit 0',
    '"account show"*': `echo ${SUB}; exit 0`,
    '"rest --method get"*': 'echo AzureForStudents_2014-09-01; exit 0',
    '"keyvault show"*': 'echo /subscriptions/x/vaults/kv; exit 0',
    '"ad signed-in-user show"*': 'echo me-id; exit 0',
    '"role assignment list"*': 'echo 1; exit 0',
  };
  const forbidden = realRun('site-credential.sh', [SUB, TENANT], upToCertificate, 'ERROR: (Forbidden) The user does not have certificates get permission');
  assert.notEqual(forbidden.status, 0);
  assert.match(forbidden.stderr, /FAILED at: A1\. find the signing certificate\naz said: ERROR: \(Forbidden\)/);
  assert.doesNotMatch(forbidden.stdout + forbidden.stderr, /created the signing certificate/);
  // Not found: it goes on to create one (and here the stand-in refuses that too, so it stops at the create).
  const missing = realRun('site-credential.sh', [SUB, TENANT], { ...upToCertificate, '"keyvault certificate show"*': 'echo "ERROR: (CertificateNotFound) A certificate with (name/id) bluff-site-signin was not found" >&2; exit 1' }, 'ERROR: (BadParameter) policy');
  assert.match(missing.stderr, /FAILED at: A1\. create the signing certificate\n[\s\S]*The last error: ERROR: \(BadParameter\) policy/);
});

test('the certificate check waits out a role that has not applied, and tells "none" from every other error', () => {
  const upToCertificate = {
    '"account set"*': 'exit 0',
    '"account show"*': `echo ${SUB}; exit 0`,
    '"rest --method get"*': 'echo AzureForStudents_2014-09-01; exit 0',
    '"keyvault show"*': 'echo /subscriptions/x/vaults/kv; exit 0',
    '"ad signed-in-user show"*': 'echo me-id; exit 0',
    '"role assignment list"*': 'echo 1; exit 0',
  };
  const rbac = 'echo "ERROR: (Forbidden) Caller is not authorized. Assignment: (not found) Inner error: {\\"code\\":\\"ForbiddenByRbac\\"}" >&2; exit 1';
  // Fails with ForbiddenByRbac for the first `n` shows, then gives `then`.
  const flaky = (n, then) => `c=$(cat "$HOME/shows" 2>/dev/null || echo 0); c=$((c + 1)); echo $c > "$HOME/shows"; if [ $c -le ${n} ]; then ${rbac}; fi; ${then}`;
  const cases = [
    ['found at once', { '"keyvault certificate show --vault-name"*"--output none"': 'exit 0' }, /found the signing certificate: reusing it/, /FAILED at: A1\. read the key ID/],
    ['not found: it creates one', { '"keyvault certificate show --vault-name"*"--output none"': 'echo "ERROR: (CertificateNotFound) not found" >&2; exit 1' }, /^/, /FAILED at: A1\. create the signing certificate/],
    ['the role applies on the third try', { '"keyvault certificate show --vault-name"*"--output none"': flaky(2, 'exit 0') }, /waiting for the new role to apply \(attempt 2 of 12\)[\s\S]*found the signing certificate/, /FAILED at: A1\. read the key ID/],
    ['the role never applies', { '"keyvault certificate show --vault-name"*"--output none"': rbac }, /attempt 11 of 12/, /Your Key Vault role hasn't applied yet after 12 tries/],
    ['any other error', { '"keyvault certificate show --vault-name"*"--output none"': 'echo "ERROR: (VaultNotFound) gone" >&2; exit 1' }, /^/, /FAILED at: A1\. find the signing certificate\naz said: ERROR: \(VaultNotFound\) gone/],
  ];
  for (const [name, answers, out, err] of cases) {
    const run = realRun('site-credential.sh', [SUB, TENANT], { ...upToCertificate, ...answers }, 'ERROR: (Stop) not answered by the stand-in');
    assert.notEqual(run.status, 0, name);
    assert.match(run.stdout, out, `${name}: ${run.stdout}`);
    assert.match(run.stderr, err, `${name}: ${run.stderr}`);
    if (name !== 'not found: it creates one') assert.doesNotMatch(run.stdout, /created the signing certificate/, name);
  }
});

test('the sign-in address list is read safely, empty or not', () => {
  const src = source('site-credential.sh');
  const code = src.slice(src.indexOf("python3 -c '") + "python3 -c '".length, src.indexOf("' \"$HOSTED_REDIRECTS\")"));
  // Task P4-07: the domain's address is added beside the old one, never in place of it.
  const domain = 'https://callbluff.app/auth/callback';
  const hosted = 'https://bluff-site-3e5ed6.azurewebsites.net/auth/callback';
  assert.match(src, new RegExp(`HOSTED_REDIRECTS='${domain} ${hosted}'`));
  const cases = [
    ['', JSON.stringify({ web: { redirectUris: [domain, hosted] } })],
    ['null', JSON.stringify({ web: { redirectUris: [domain, hosted] } })],
    ['[]', JSON.stringify({ web: { redirectUris: [domain, hosted] } })],
    ['["http://localhost:3000/auth/callback"]', JSON.stringify({ web: { redirectUris: ['http://localhost:3000/auth/callback', domain, hosted] } })],
    [JSON.stringify([hosted]), JSON.stringify({ web: { redirectUris: [hosted, domain] } })],
    [JSON.stringify([hosted, domain]), ''],
    ['not json', 'UNREADABLE'],
  ];
  for (const [input, expected] of cases) {
    const run = spawnSync('python3', ['-c', code, `${domain} ${hosted}`], { input, encoding: 'utf8' });
    assert.equal(run.status, 0, `${input}: ${run.stderr}`);
    assert.equal(run.stdout.trim().replace(/, /g, ',').replace(/: /g, ':'), expected, input);
  }
});
