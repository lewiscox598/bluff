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
    "az rest --method PATCH --uri 'https://graph.microsoft.com/v1.0/applications/{id}' --body '{\"web\":{...the same, with redirectUris + https://bluff-site-3e5ed6.azurewebsites.net/auth/callback}}'",
  ];
  let at = 0;
  for (const expected of order) {
    const found = calls.findIndex((c, i) => i >= at && c.includes(expected));
    assert.ok(found >= 0, `missing or out of order: ${expected}`);
    at = found + 1;
  }
  assert.match(run.stderr, /the body: \{"keyCredentials":\[\{"type":"AsymmetricX509Cert","usage":"Verify","key":"<the public certificate, base64>"/);
  for (const label of ['Key Vault:', 'Signing key ID:', 'Certificate thumbprint:', 'Site app:', 'Bluff site:']) assert.ok(run.stdout.includes(label), label);
});

test('the settings script\'s dry run makes the session key through a pipe and sets references only', () => {
  const run = dryRun('site-settings.sh', [SUB]);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.equal(run.called, '', 'a tool ran during a dry run');
  assert.match(run.stderr, /az keyvault secret set --vault-name kv-bluff-97d22f --name site-session-key --file <\(openssl rand -base64 32\)/);
  const settings = run.stderr.split('\n').find((l) => l.includes('appsettings set'));
  for (const name of ['SESSION_KEY', 'BLUFF_APP_DB_PASSWORD', 'STRIPE_RESTRICTED_KEY']) {
    assert.match(settings, new RegExp(`${name}=@Microsoft\\.KeyVault\\(SecretUri=https://kv-bluff-97d22f\\.vault\\.azure\\.net/secrets/`), name);
  }
  assert.match(settings, /BLUFF_SITE_URL=https:\/\/bluff-site-97d22f\.azurewebsites\.net/);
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
