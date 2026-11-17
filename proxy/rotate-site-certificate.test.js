// infra/rotate-site-certificate.sh (task P3-12s), offline, with a stand-in az that keeps state: Key Vault's
// versions, the site's SITE_KEY_ID, and the Bluff site registration's keys, which a PATCH replaces as Graph
// does. The typed "yes" is given through a pseudo-terminal (macOS `script`), as a person would type it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const SCRIPT = new URL('../infra/rotate-site-certificate.sh', import.meta.url).pathname;
const SUB = '11111111-2222-3333-4444-555555555555'; // suffix 97d22f
const TENANT = '9d348d6b-409c-4c2c-9e03-4f63e0b8b830';
const VAULT = 'kv-bluff-97d22f';
const OLD = 'a'.repeat(32);
const NEW = 'b'.repeat(32);
const kid = (v) => `https://${VAULT}.vault.azure.net/keys/bluff-site-signin/${v}`;
const der = (v) => Buffer.from(`cert-${v}`); // the stand-in's "public certificate" for a version
const pub = (v) => der(v).toString('base64');
const x5t = (v) => crypto.createHash('sha256').update(der(v)).digest('base64url');
const entry = (v, name = `bluff-site-signin ${v.slice(0, 4)} (Key Vault ${VAULT})`) => ({ type: 'AsymmetricX509Cert', usage: 'Verify', key: pub(v), displayName: name });

// Runs a command with a real terminal (pty.fork gives it a controlling tty, so `read < /dev/tty` works) and
// types argv[1] and Enter once it asks; everything it prints comes back on stdout.
const PTY = `
import os, pty, sys, time
typed, cmd = sys.argv[1], sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(cmd[0], cmd)
out, sent = b'', False
while True:
    try:
        chunk = os.read(fd, 4096)
    except OSError:
        break
    if not chunk:
        break
    out += chunk
    if not sent and b'Type yes' in out:
        os.write(fd, (typed + '\\n').encode()); sent = True
sys.stdout.write(out.decode(errors='replace'))
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
`;

// The stand-in az, in Python: answers from state.json, and logs every call to calls.log.
const STAND_IN = `#!/usr/bin/env python3
import json, sys, os
d = os.path.dirname(os.path.abspath(__file__))
state_path = os.path.join(d, 'state.json')
s = json.load(open(state_path))
a = sys.argv[1:]
line = ' '.join(a)
open(os.path.join(d, 'calls.log'), 'a').write(line + '\\n')
def arg(name):
    return a[a.index(name) + 1] if name in a else None
def save(): json.dump(s, open(state_path, 'w'))
if a[:2] == ['account', 'set'] or a[:1] == ['login']: sys.exit(0)
if a[:2] == ['account', 'show']: print(s['sub']); sys.exit(0)
if a[:1] == ['rest'] and 'management.azure.com' in line: print('AzureForStudents_2018-01-01'); sys.exit(0)
if a[:4] == ['webapp', 'config', 'appsettings', 'list']: print(s['site_kid']); sys.exit(0)
if a[:4] == ['webapp', 'config', 'appsettings', 'set']:
    for kv in a[a.index('--settings') + 1:]:
        if '=' in kv and not kv.startswith('--'):
            k, v = kv.split('=', 1); s['settings'][k] = v
    save(); sys.exit(0)
if a[:3] == ['keyvault', 'certificate', 'create']:
    s['versions'].append(s['next_version']); save(); sys.exit(0)
if a[:3] == ['keyvault', 'certificate', 'download']:
    open(arg('--file'), 'wb').write(('cert-' + arg('--version')).encode()); sys.exit(0)
if a[:3] == ['keyvault', 'certificate', 'show']:
    q = arg('--query')
    if q == 'kid': print(s['kid_base'] + s['versions'][-1])
    elif q == 'attributes.notBefore': print('2026-11-17T09:00:00+00:00')
    elif q == 'attributes.expires': print('2027-11-17T09:00:00+00:00')
    sys.exit(0)
if a[:1] == ['rest'] and '/organization' in line: print(s['tenant']); sys.exit(0)
if a[:1] == ['rest'] and 'applications?' in line: print('app-object-id'); sys.exit(0)
if a[:1] == ['rest'] and 'select=keyCredentials' in line: print(json.dumps(s['keys'])); sys.exit(0)
if a[:1] == ['rest'] and 'PATCH' in a:
    body = json.load(open(arg('--body')[1:]))
    s['keys'] = body['keyCredentials']; s['patches'] += 1; save(); sys.exit(0)
print('ERROR: not expected: ' + line, file=sys.stderr); sys.exit(1)
`;

function run(stage, { siteKid = kid(OLD), versions = [OLD], keys = [entry(OLD, `bluff-site-signin (Key Vault ${VAULT})`)], tenant = TENANT, typed = null, dry = false } = {}) {
  const bin = mkdtempSync(join(tmpdir(), 'rotate-cert-'));
  writeFileSync(join(bin, 'az'), STAND_IN);
  chmodSync(join(bin, 'az'), 0o755);
  writeFileSync(join(bin, 'state.json'), JSON.stringify({
    sub: SUB, tenant, site_kid: siteKid, versions, next_version: NEW, kid_base: kid(''), keys, settings: {}, patches: 0,
  }));
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, ...(dry ? { DRY_RUN: '1' } : {}) };
  const args = [SCRIPT, SUB, TENANT, stage];
  // With typed input, run inside a pseudo-terminal so the script's `read < /dev/tty` gets it.
  const result = typed === null
    ? spawnSync('bash', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    : spawnSync('python3', ['-c', PTY, typed, 'bash', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const state = JSON.parse(readFileSync(join(bin, 'state.json'), 'utf8'));
  const calls = existsSync(join(bin, 'calls.log')) ? readFileSync(join(bin, 'calls.log'), 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, out: (result.stdout ?? '') + (result.stderr ?? ''), state, calls };
}

test('the script parses, needs a stage, says to rehearse it, and uses exactly site-credential.sh\'s policy', () => {
  assert.equal(spawnSync('bash', ['-n', SCRIPT]).status, 0);
  const source = readFileSync(SCRIPT, 'utf8');
  assert.match(source, /^# REHEARSE BEFORE USE/m);
  assert.match(source, /^set -euo pipefail$/m);
  assert.equal(spawnSync('bash', [SCRIPT, SUB, TENANT, 'everything']).status, 1);
  const policy = (text) => text.match(/<<'POLICY'\n([\s\S]*?)\nPOLICY/)[1];
  assert.equal(policy(source), policy(readFileSync(new URL('../infra/site-credential.sh', import.meta.url), 'utf8')));
  for (const banned of [/secret show|--query value\b/, /client_secret|addPassword/i, /graph\.microsoft\.com\/beta/]) {
    assert.doesNotMatch(source.replace(/^\s*#.*$/gm, ''), banned);
  }
});

test('a dry run of each stage calls nothing', () => {
  for (const stage of ['add', 'switch', 'remove']) {
    const r = run(stage, { dry: true });
    assert.equal(r.status, 0, `${stage}: ${r.out}`);
    assert.equal(r.calls, '', `${stage}: a tool ran`);
  }
});

test('add makes a new version and adds its public certificate beside the old one, keeping the old entry', () => {
  const r = run('add', { typed: 'yes' });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.state.versions, [OLD, NEW]);
  assert.equal(r.state.patches, 1);
  assert.deepEqual(r.state.keys.map((k) => k.key), [pub(OLD), pub(NEW)]);
  assert.equal(r.state.keys[0].displayName, `bluff-site-signin (Key Vault ${VAULT})`, 'the old entry is sent back as it was');
  assert.match(r.state.keys[1].displayName, /^bluff-site-signin 2026-11-17 \(Key Vault kv-bluff-97d22f\)$/);
  assert.deepEqual(r.state.settings, {}, 'the site is not switched yet');
  // A second run finds both and changes nothing.
  const again = run('add', { versions: [OLD, NEW], keys: r.state.keys });
  assert.equal(again.status, 0, again.out);
  assert.equal(again.state.patches, 0);
  assert.match(again.out, /already has the new certificate beside the old one/);
});

test('add stops, changing nothing in the tenant, when the registration holds a key that is not the old version, or on another tenant, or without yes', () => {
  const foreign = run('add', { keys: [entry(OLD), { ...entry('c'.repeat(32), 'someone else'), key: Buffer.from('other').toString('base64') }], typed: 'yes' });
  assert.notEqual(foreign.status, 0);
  assert.match(foreign.out, /holds keys other than the old certificate \(unknown\)/);
  assert.equal(foreign.state.patches, 0);
  const elsewhere = run('add', { tenant: '00000000-0000-4000-8000-000000000000', typed: 'yes' });
  assert.match(elsewhere.out, /Signed in to another tenant/);
  assert.equal(elsewhere.state.patches, 0);
  const no = run('add', { typed: 'no' });
  assert.notEqual(no.status, 0);
  assert.equal(no.state.patches, 0);
  const notSet = run('add', { siteKid: '' });
  assert.match(notSet.out, /SITE_KEY_ID is not a version of bluff-site-signin/);
  assert.equal(notSet.state.versions.length, 1, 'no version is made either');
});

test('switch points the site at the new version only when the registration holds it, and prints the way back', () => {
  const early = run('switch', { versions: [OLD, NEW] });
  assert.notEqual(early.status, 0);
  assert.match(early.out, /does not hold both certificates \(old-only\): run the add stage first/);
  assert.deepEqual(early.state.settings, {});
  const r = run('switch', { versions: [OLD, NEW], keys: [entry(OLD), entry(NEW)] });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.state.settings, { SITE_KEY_ID: kid(NEW), SITE_CERT_X5T_S256: x5t(NEW) });
  assert.ok(r.out.includes(`SITE_KEY_ID=${kid(OLD)} SITE_CERT_X5T_S256=${x5t(OLD)}`), 'the command to point back');
  assert.match(r.out, /auth: token exchange ok/);
  const none = run('switch');
  assert.match(none.out, /no newer certificate version than the one the site uses/);
});

test('remove keeps only the new certificate, and only after the switch, a typed yes and with no unknown key', () => {
  const both = [entry(OLD, `bluff-site-signin (Key Vault ${VAULT})`), entry(NEW, `bluff-site-signin 2026-11-17 (Key Vault ${VAULT})`)];
  const early = run('remove', { versions: [OLD, NEW], keys: both, typed: 'yes' });
  assert.match(early.out, /does not use the newest version yet: run the switch stage/);
  assert.equal(early.state.patches, 0);
  const foreign = run('remove', { siteKid: kid(NEW), versions: [OLD, NEW], keys: [...both, { ...entry('c'.repeat(32)), displayName: 'another app key' }], typed: 'yes' });
  assert.match(foreign.out, /holds keys this script did not make \(another app key\)/);
  assert.equal(foreign.state.patches, 0);
  const no = run('remove', { siteKid: kid(NEW), versions: [OLD, NEW], keys: both, typed: 'no' });
  assert.equal(no.state.patches, 0);
  const r = run('remove', { siteKid: kid(NEW), versions: [OLD, NEW], keys: both, typed: 'yes' });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.state.keys.map((k) => k.key), [pub(NEW)]);
  assert.equal(r.state.keys[0].displayName, `bluff-site-signin 2026-11-17 (Key Vault ${VAULT})`);
});
