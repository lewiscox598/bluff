// infra/deploy-site.sh (task P3-15), offline. A dry run makes no call and builds nothing; with a stand-in az,
// a missing piece from either credential script STOPs before anything changes, naming that script; no secret
// is read; every az argument is one az knows (check-az-args.py, run separately and in this test).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = new URL('../infra/deploy-site.sh', import.meta.url).pathname;
const SOURCE = readFileSync(SCRIPT, 'utf8');
const SUB = '11111111-2222-3333-4444-555555555555'; // suffix 97d22f

// Runs the script with stand-ins for az, curl, npm and npx. answers: shell case patterns for az; anything
// else fails. Every stand-in call is recorded.
function run({ env = {}, args = [], answers = {} }) {
  const bin = mkdtempSync(join(tmpdir(), 'deploy-site-'));
  const marker = join(bin, 'called');
  const cases = Object.entries(answers).map(([pattern, reply]) => `  ${pattern}) ${reply} ;;`).join('\n');
  writeFileSync(join(bin, 'az'), `#!/bin/sh\necho "az $*" >> '${marker}'\ncase "$*" in\n${cases}\nesac\necho "ERROR: not expected" >&2\nexit 1\n`);
  for (const tool of ['curl', 'npm', 'npx', 'zip']) writeFileSync(join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> '${marker}'\nexit 1\n`);
  for (const tool of ['az', 'curl', 'npm', 'npx', 'zip']) chmodSync(join(bin, tool), 0o755);
  const result = spawnSync('bash', [SCRIPT, ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, TMPDIR: bin, ...env }, encoding: 'utf8' });
  const called = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, called };
}

test('the dry run calls nothing, builds nothing and prints every step for the right app', () => {
  const r = run({ env: { DRY_RUN: '1' }, args: [SUB] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.called, '', 'a tool ran during a dry run');
  for (const expected of [
    'az webapp show --name bluff-site-97d22f --resource-group rg-bluff --query state',
    "az keyvault certificate list --vault-name kv-bluff-97d22f --query [?ends_with(id, '/certificates/bluff-site-signin')] | length(@)",
    'az role assignment list --assignee <read_the_site_identity> --role 12338af0-0e69-4776-bea7-57ae8d297424 --scope <find_the_vault>',
    'az webapp config set --name bluff-site-97d22f --resource-group rg-bluff --startup-file HOSTNAME=0.0.0.0 node server.js',
    'NODE_ENV=production',
    '--src-path ', '--async true',
    'next build',
    '/auth/log-in to https://bluffauth.ciamlogin.com/',
  ]) assert.ok(r.stderr.includes(expected), expected);
  assert.match(r.stdout, /Dry run complete: nothing was changed or built\./);
  assert.equal(run({ env: { DRY_RUN: '1' } }).status, 1, 'a dry run needs the subscription ID');
});

// A stand-in az that answers the read-only checks; drop decides what is missing.
function checks({ settings, address = 'https://callbluff.app', secrets = 'site-session-key bluff-app-db-password stripe-restricted-key', certs = 1, roles = 1 }) {
  return {
    '"account show"*': `echo ${SUB}; exit 0`,
    [`"rest --method get --url https://management.azure.com/subscriptions/${SUB}?"*`]: 'echo AzureForStudents_2018-01-01; exit 0',
    '"webapp show"*': 'echo Running; exit 0',
    // Task P4-07: the site's address setting, read by value (before the name list's pattern).
    [`*"BLUFF_SITE_URL'].value"*`]: `echo ${address}; exit 0`,
    '"webapp config appsettings list"*': `printf '%s\\n' ${settings}; exit 0`,
    '"keyvault secret list"*': `printf '%s\\n' ${secrets}; exit 0`,
    '"keyvault certificate list"*': `echo ${certs}; exit 0`,
    '"webapp identity show"*': 'echo 0000-principal; exit 0',
    '"keyvault show"*': 'echo /vault/id; exit 0',
    '"role assignment list"*': `echo ${roles}; exit 0`,
    '"postgres flexible-server list"*': 'echo psql-bluff; exit 0',
    '"postgres flexible-server firewall-rule list"*': 'echo 1; exit 0',
  };
}
const CREDENTIAL = 'SITE_KEY_ID SITE_CERT_X5T_S256';
const SETTINGS = 'BLUFF_SITE_URL SESSION_KEY BLUFF_APP_DB_PASSWORD STRIPE_RESTRICTED_KEY STRIPE_PRICE_ID PGHOST PGDATABASE';

test('it STOPs before changing anything when a credential script has not been run, and names it', () => {
  const cases = [
    ['no site-credential.sh settings', checks({ settings: SETTINGS }), /no SITE_KEY_ID setting: infra\/site-credential\.sh has not been run/],
    ['no site-settings.sh settings', checks({ settings: CREDENTIAL }), /no BLUFF_SITE_URL setting: infra\/site-settings\.sh has not been run/],
    ['no session key', checks({ settings: `${CREDENTIAL} ${SETTINGS}`, secrets: 'bluff-app-db-password stripe-restricted-key' }), /no site-session-key: infra\/site-settings\.sh has not been run/],
    ['no certificate', checks({ settings: `${CREDENTIAL} ${SETTINGS}`, certs: 0 }), /no certificate bluff-site-signin: infra\/site-credential\.sh has not been run/],
    ['no signing role', checks({ settings: `${CREDENTIAL} ${SETTINGS}`, roles: 0 }), /no Key Vault Crypto User role: infra\/site-credential\.sh has not been run/],
    // Task P4-07: the site's links are built on BLUFF_SITE_URL, so it must be the domain before a deploy.
    ['the old site address', checks({ settings: `${CREDENTIAL} ${SETTINGS}`, address: 'https://bluff-site-97d22f.azurewebsites.net' }), /BLUFF_SITE_URL is https:\/\/bluff-site-97d22f\.azurewebsites\.net, not https:\/\/callbluff\.app: run infra\/site-settings\.sh first/],
  ];
  for (const [name, answers, message] of cases) {
    const r = run({ answers });
    assert.notEqual(r.status, 0, name);
    assert.match(r.stderr, message, name);
    assert.match(r.stderr, /Nothing was changed\.\nSTOP: paste this back to Claude Code/, name);
    assert.doesNotMatch(r.called, /appsettings set|config set|webapp deploy|restart/, `${name}: something was changed`);
    assert.doesNotMatch(r.called, /^(npm|npx|curl)/m, `${name}: it built or fetched`);
  }
  // With everything present, the checks pass and the first change is the run settings.
  const r = run({ answers: checks({ settings: `${CREDENTIAL} ${SETTINGS}` }) });
  assert.match(r.stdout, /Key Vault Crypto User/);
  assert.match(r.stderr, /FAILED at: set the run settings/, 'it went on to the first change (which the stand-in refuses)');
});

test('no secret value is read or set, and every az argument is one az knows', () => {
  const code = SOURCE.replace(/^\s*#.*$/gm, '');
  for (const banned of [/secret show|read_secret|--query value\b/, /SESSION_KEY=|STRIPE_RESTRICTED_KEY=|PASSWORD=/, /addPassword|client_secret/i]) {
    assert.doesNotMatch(code, banned, String(banned));
  }
  assert.match(code, /find "\$work\/package" -name '\.env\*'/, 'the package is checked for .env');
  assert.match(code, /site\/test\/\*\|site\/scripts\/\*\|site\/screenshots\/\*/, 'tests, scripts and screenshots are not copied');
  const check = spawnSync('python3', [new URL('../infra/check-az-args.py', import.meta.url).pathname], { encoding: 'utf8' });
  if (check.error || /No such file|not found/.test(check.stderr)) return; // az is not installed: check-az-args runs in review
  const lines = check.stdout.split('\n').filter((l) => l.startsWith('deploy-site.sh'));
  assert.ok(lines.length >= 10, 'check-az-args found the script\'s az calls');
  for (const line of lines) assert.match(line, /: OK$/, line);
});
