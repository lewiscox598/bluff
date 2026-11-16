// infra/delete-signin-account.sh (task P3-10c), offline with a stand-in az: a dry run changes nothing; it
// acts only in the Bluff tenant, never on the caller or an account with a directory role, and nothing is
// deleted before the typed yes (which a test without a terminal cannot give).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = new URL('../infra/delete-signin-account.sh', import.meta.url).pathname;
const TENANT = '9d348d6b-409c-4c2c-9e03-4f63e0b8b830';
const OID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const ME = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

function run({ env = {}, args = [OID], answers = {} }) {
  const bin = mkdtempSync(join(tmpdir(), 'delete-signin-'));
  const marker = join(bin, 'called');
  const cases = Object.entries(answers).map(([pattern, reply]) => `  ${pattern}) ${reply} ;;`).join('\n');
  writeFileSync(join(bin, 'az'), `#!/bin/sh\necho "az $*" >> '${marker}'\ncase "$*" in\n${cases}\nesac\necho "ERROR: not expected" >&2\nexit 1\n`);
  chmodSync(join(bin, 'az'), 0o755);
  const result = spawnSync('bash', [SCRIPT, ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, WAIT_SECONDS: '0', ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const called = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, called };
}

const signedIn = (overrides = {}) => ({
  '"login "*': 'exit 0',
  '*organization*': `echo ${TENANT}; exit 0`,
  '"ad signed-in-user show"*': `echo ${ME}; exit 0`,
  [`"rest --method GET --uri https://graph.microsoft.com/v1.0/users/${OID}?"*`]: 'echo 2026-11-17T09:00:00Z; exit 0',
  '*memberOf*': 'echo 0; exit 0',
  ...overrides,
});

test('the dry run calls nothing and shows the tenant check, the role check and both deletes', () => {
  const r = run({ env: { DRY_RUN: '1' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.called, '');
  for (const expected of [
    `az login --tenant '${TENANT}' --allow-no-subscriptions`,
    `memberOf?$select=id --query length(value[?"@odata.type"=='#microsoft.graph.directoryRole'])`,
    `az rest --method DELETE --uri https://graph.microsoft.com/v1.0/users/${OID}`,
    `az rest --method DELETE --uri https://graph.microsoft.com/v1.0/directory/deletedItems/${OID}`,
  ]) assert.ok(r.stderr.includes(expected), expected);
  assert.ok(r.stdout.includes(`bash infra/db.sh deletion-done bluff ${OID}`));
  for (const bad of [[], ['not-an-id'], [OID, 'extra']]) assert.equal(run({ env: { DRY_RUN: '1' }, args: bad }).status, 1);
});

test('it refuses another tenant, your own account and any account with a directory role, deleting nothing', () => {
  const cases = [
    ['another tenant', signedIn({ '*organization*': 'echo 00000000-0000-4000-8000-000000000000; exit 0' }), /another tenant/],
    ['yourself', signedIn({ '"ad signed-in-user show"*': `echo ${OID}; exit 0` }), /your own account/],
    ['an administrator', signedIn({ '*memberOf*': 'echo 1; exit 0' }), /holds 1 directory role/],
    ['no terminal to type yes', signedIn(), /.*/],
  ];
  for (const [name, answers, message] of cases) {
    const r = run({ answers });
    assert.notEqual(r.status, 0, name);
    assert.match(r.stdout + r.stderr, message, name);
    assert.doesNotMatch(r.called, /--method DELETE/, `${name}: something was deleted`);
  }
});

test('an account already gone is reported, with the db.sh step, and nothing is deleted', () => {
  const r = run({ answers: signedIn({ [`"rest --method GET --uri https://graph.microsoft.com/v1.0/users/${OID}?"*`]: 'echo "Request_ResourceNotFound" >&2; exit 1' }) });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /already removed/);
  assert.ok(r.stdout.includes(`bash infra/db.sh deletion-done bluff ${OID}`));
  assert.doesNotMatch(r.called, /--method DELETE/);
});
