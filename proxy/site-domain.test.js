// infra/domain-records.sh and infra/site-domain.sh (task P4-06), offline, with stand-ins for az, dig and
// curl. One test per risk:
// - a dry run that calls anything;
// - records printed proxied, or clashing with Cloudflare Email Routing's MX, SPF or DKIM records;
// - the domain added while a record is missing or proxied (Cloudflare's addresses at @): it must STOP first;
// - an az argument az does not know (check-az-args.py).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const RECORDS = new URL('../infra/domain-records.sh', import.meta.url).pathname;
const DOMAIN = new URL('../infra/site-domain.sh', import.meta.url).pathname;
const SUB = '11111111-2222-3333-4444-555555555555'; // suffix 97d22f
const APP = 'bluff-site-97d22f';
const IP = '20.1.2.3';
const VERIFY = 'ABC123VERIFY';
const HOST = `${APP}.azurewebsites.net`;

// Runs a script with stand-ins. az and dig answer by shell case patterns; anything else fails. Every call
// is recorded.
function run(script, { env = {}, args = [], az = {}, dig = {} }) {
  const bin = mkdtempSync(join(tmpdir(), 'site-domain-'));
  const marker = join(bin, 'called');
  const stub = (name, answers, fallback) => {
    const cases = Object.entries(answers).map(([pattern, reply]) => `  ${pattern}) ${reply}; exit 0 ;;`).join('\n');
    writeFileSync(join(bin, name), `#!/bin/sh\necho "${name} $*" >> '${marker}'\ncase "$*" in\n${cases}\nesac\n${fallback}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  stub('az', az, 'echo "ERROR: not expected" >&2\nexit 1');
  stub('dig', dig, 'exit 0');
  stub('curl', {}, 'echo "ok abc1234"');
  const result = spawnSync('bash', [script, ...args], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: bin, TMPDIR: bin, ...env }, encoding: 'utf8' });
  const called = existsSync(marker) ? readFileSync(marker, 'utf8') : '';
  rmSync(bin, { recursive: true, force: true });
  return { ...result, called };
}

const AZ_READS = {
  "'account show --query id --output tsv'": `echo ${SUB}`,
  "*'subscriptionPolicies.quotaId'*": 'echo AzureForStudents_2018-01-01',
  "*'--query state'*": 'echo Running',
  "*'--query httpsOnly'*": 'echo true',
  "*'--query customDomainVerificationId'*": `echo ${VERIFY}`,
  "*'resource show'*'--resource-type Microsoft.Web/sites --query properties.inboundIpAddress'*": `echo ${IP}`,
  "*'--query defaultHostName'*": `echo ${HOST}`,
};
const DNS_GOOD = {
  [`'+short A ${HOST}'`]: `echo ${IP}`,
  "'+short A callbluff.app'": `echo ${IP}`,
  "'+short TXT asuid.callbluff.app'": `echo '"${VERIFY}"'`,
  "'+short TXT asuid.www.callbluff.app'": `echo '"${VERIFY}"'`,
  "'+short CNAME www.callbluff.app'": `echo ${HOST}.`,
};

test('the dry runs call nothing and print every step', () => {
  const records = run(RECORDS, { env: { DRY_RUN: '1' }, args: [SUB] });
  assert.equal(records.status, 0, records.stdout + records.stderr);
  assert.equal(records.called, '');
  const domain = run(DOMAIN, { env: { DRY_RUN: '1' }, args: [SUB] });
  assert.equal(domain.status, 0, domain.stdout + domain.stderr);
  assert.equal(domain.called, '');
  for (const expected of [
    `az webapp config hostname add --webapp-name ${APP} --resource-group rg-bluff --hostname callbluff.app`,
    `az webapp config hostname add --webapp-name ${APP} --resource-group rg-bluff --hostname www.callbluff.app`,
    `az webapp config ssl create --resource-group rg-bluff --name ${APP} --hostname callbluff.app`,
    '--ssl-type SNI --hostname www.callbluff.app',
    'curl https://callbluff.app/healthz',
  ]) assert.ok(domain.stderr.includes(expected), expected);
  assert.match(domain.stdout, /Dry run complete: nothing was changed\./);
  assert.equal(run(DOMAIN, { env: { DRY_RUN: '1' } }).status, 1, 'a dry run needs the subscription ID');
});

test('the records are the 4 App Service needs, each DNS only, and none clashes with Email Routing', () => {
  const r = run(RECORDS, { az: AZ_READS, dig: DNS_GOOD });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.called, /az resource show --name bluff-site-97d22f --resource-group rg-bluff --resource-type Microsoft\.Web\/sites --query properties\.inboundIpAddress/, 'the inbound IP from the resource properties');
  const rows = r.stdout.split('\n').filter((l) => /^(A|AAAA|TXT|CNAME|MX|CAA) /.test(l));
  assert.deepEqual(rows.map((l) => l.split(/\s+/).slice(0, 3).join(' ')), [`A @ ${IP}`, `TXT asuid ${VERIFY}`, `CNAME www ${HOST}`, `TXT asuid.www ${VERIFY}`]);
  for (const row of rows) assert.match(row, /DNS only \(grey cloud\)$/, row);
  assert.ok(!rows.some((l) => /^(MX|TXT\s+@|\S+\s+cf2024-1\._domainkey)/.test(l)), 'no MX, no TXT at @, no DKIM name');
  assert.doesNotMatch(r.called, /webapp config|ssl|hostname add/, 'read-only');
  // A CAA that does not allow DigiCert is called out.
  const caa = run(RECORDS, { az: AZ_READS, dig: { ...DNS_GOOD, "'+short CAA callbluff.app'": "echo '0 issue \"letsencrypt.org\"'" } });
  assert.match(caa.stdout, /CAA\s+@\s+0 issue "digicert\.com"/);
});

test('a missing or proxied record STOPs before the domain is touched', () => {
  const proxied = run(DOMAIN, { az: AZ_READS, dig: { ...DNS_GOOD, "'+short A callbluff.app'": "printf '104.21.1.1\\n172.67.1.1\\n'" } });
  assert.equal(proxied.status, 1);
  assert.match(proxied.stderr, /proxied \(orange cloud\)/);
  assert.match(proxied.stderr, /STOP: paste this back to Claude Code/);
  assert.doesNotMatch(proxied.called, /hostname (list|add)|ssl/, 'nothing changed');
  const { [`'+short TXT asuid.www.callbluff.app'`]: _, ...noWwwTxt } = DNS_GOOD;
  const missing = run(DOMAIN, { az: AZ_READS, dig: noWwwTxt });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /TXT asuid\.www\.callbluff\.app does not hold the verification ID/);
  assert.doesNotMatch(missing.called, /hostname (list|add)|ssl/);
});

test('with the records right, it adds both names, makes and binds both certificates, and checks them', () => {
  const r = run(DOMAIN, { az: {
    ...AZ_READS,
    "*'hostname list'*": 'echo',
    "*'hostname add'*": 'true',
    "*'ssl list'*": 'echo THUMB123',
    "*'hostNameSslStates'*": 'echo Disabled',
    "*'ssl bind'*": 'true',
  }, dig: DNS_GOOD });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.called, /hostname add --webapp-name bluff-site-97d22f --resource-group rg-bluff --hostname callbluff\.app/);
  assert.match(r.called, /ssl bind --name bluff-site-97d22f --resource-group rg-bluff --certificate-thumbprint THUMB123 --ssl-type SNI --hostname www\.callbluff\.app/);
  assert.doesNotMatch(r.called, /ssl create/, 'an existing certificate is reused');
  assert.match(r.called, /ssl list --resource-group rg-bluff --query \[\?canonicalName=='callbluff\.app' \|\| name=='callbluff\.app'\]\.thumbprint \| \[0\]/, 'found by canonicalName or name, as az 2.91 lists it');
  assert.match(r.called, /curl -fsS --max-time 15 https:\/\/www\.callbluff\.app\/healthz/);
  assert.match(r.stdout, /Done: the site answers on https:\/\/callbluff\.app/);
});

test('every az argument in both scripts is one az knows', () => {
  const check = spawnSync('python3', [new URL('../infra/check-az-args.py', import.meta.url).pathname], { encoding: 'utf8' });
  if (check.error || /No such file|not found/.test(check.stderr)) return; // az is not installed: check-az-args runs in review
  const lines = check.stdout.split('\n').filter((l) => /^(site-domain|domain-records)\.sh/.test(l));
  assert.ok(lines.length >= 15, 'check-az-args found the scripts\' az calls');
  for (const line of lines) assert.match(line, /: OK$/, line);
});
