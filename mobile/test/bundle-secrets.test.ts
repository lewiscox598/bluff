// The bundle secret scan (task P4-14 check). The phone's JavaScript is built exactly as a store build bundles it
// (expo export: Metro, then Hermes bytecode), for Android and iOS, on this Mac with no account, and every byte
// is searched for the extension's secret shapes (proxy/package-extension.js SECRET_PATTERNS) and a few more. The
// scan must also find the app's own API address and redirect in the bundle, or it is not reading the text at
// all. Nothing found must not mean "nothing looked at".
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
// @ts-expect-error: plain JavaScript, with no types.
import { SECRET_PATTERNS } from '../../proxy/package-extension.js';

const MORE: [string, RegExp][] = [
  ['a key variable name', /ANTHROPIC_API_KEY|ELEVENLABS_API_KEY|STRIPE_SECRET|BLUFF_TEST_PASS/],
  ['a client secret', /client_secret/],
  ['an Azure key or connection string', /AccountKey=|DefaultEndpointsProtocol=|SharedAccessSignature/],
  ['a database address', /postgres(ql)?:\/\/[^\s'"]+@/],
];
const PATTERNS: [string, RegExp][] = [...SECRET_PATTERNS, ...MORE];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
}

// The bundle's bytes as text both ways Hermes may store a string (one byte a character, or UTF-16).
function texts(path: string): string[] {
  const bytes = readFileSync(path);
  return [bytes.toString('latin1'), bytes.toString('utf16le'), bytes.subarray(1).toString('utf16le')];
}

function scan(paths: string[]): string[] {
  const hits = new Set<string>();
  for (const p of paths) for (const text of texts(p)) for (const [kind, pattern] of PATTERNS) if (pattern.test(text)) hits.add(kind);
  return [...hits];
}

test('the scan itself finds a planted key, so a clean result means something', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bluff-scan-'));
  const planted = join(dir, 'planted.hbc');
  writeFileSync(planted, Buffer.concat([Buffer.from([0xc6, 0x1f]), Buffer.from('xx sk-ant-api03-AAAAAAAAAAAAAAAAAAAA yy', 'utf16le')]));
  assert.deepEqual(scan([planted]), ['Anthropic key']);
  rmSync(dir, { recursive: true, force: true });
});

test('the Android and iOS bundles hold no secret, and do hold the app\'s own public settings', { timeout: 300_000 }, () => {
  const out = mkdtempSync(join(tmpdir(), 'bluff-mobile-export-'));
  try {
    for (const platform of ['android', 'ios']) {
      const run = spawnSync('npx', ['expo', 'export', '--platform', platform, '--output-dir', join(out, platform)], {
        cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
      });
      assert.equal(run.status, 0, `${platform} export failed: ${run.stderr.slice(-400)}`);
      const bundles = files(join(out, platform)).filter((f) => /\.(hbc|js)$/.test(f));
      assert.ok(bundles.length >= 1, `${platform}: a bundle was built`);
      const all = bundles.flatMap(texts).join('\n');
      for (const expected of ['bluff-api-3e5ed6.azurewebsites.net', 'bluff://auth', 'phone-draft-2026-11-18']) assert.ok(all.includes(expected), `${platform}: the scan can read "${expected}" in the bundle`);
      assert.deepEqual(scan(bundles), [], `${platform}: secret shapes found`);
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});
