// Builds the Chrome Web Store zip from extension-package.js (plan task 12, task P3-12s) and checks the zip
// itself, as it would be uploaded:
//
//   node package-extension.js [out.zip] [--launch]
//
// Each check prints OK, FAIL, or OPEN (a launch-gate item that is expected until then; --launch makes it a
// FAIL). The secret scan reads every file back out of the zip and prints counts only, never a match.
// Exit 1 on any FAIL. It reads and writes only on this Mac: no network.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEV_ONLY_FILES, EXTENSION, publishedFiles } from './extension-package.js';

export const PLANNED_PERMISSIONS = ['tabCapture', 'offscreen', 'activeTab', 'scripting', 'identity', 'storage', 'sidePanel'];
export const PUBLISHED_CSP = "script-src 'self'; object-src 'self'; connect-src 'self' wss://bluff-api-3e5ed6.azurewebsites.net https://bluffauth.ciamlogin.com";
// Key and token shapes. The 64-hex rule catches a test pass (32 random bytes as hex) or a raw key.
export const SECRET_PATTERNS = [
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{10,}/],
  ['Stripe secret key', /sk_(live|test)_[A-Za-z0-9]{10,}/],
  ['Stripe restricted key', /rk_(live|test)_[A-Za-z0-9]{10,}/],
  ['Stripe webhook secret', /whsec_[A-Za-z0-9]{10,}/],
  ['64 hex characters', /\b[0-9a-f]{64}\b/],
  ['a JWT', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ['an ElevenLabs key header', /xi-api-key/i],
];
const LOCAL = /ws:\/\/|127\.0\.0\.1|localhost|\[::1\]/i;
// The test pass's code (task 5), which the launch gate removes from the published build.
const PASS_CODE = /testPass|test pass|\bpass:/;

export function buildZip(out) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'bluff-extension-'));
  try {
    for (const [name, content] of publishedFiles()) {
      fs.mkdirSync(path.dirname(path.join(stage, name)), { recursive: true });
      fs.writeFileSync(path.join(stage, name), content);
    }
    fs.rmSync(out, { force: true });
    // -X leaves out extra file attributes, so the zip holds the files and nothing about this Mac.
    execFileSync('zip', ['-q', '-X', '-r', out, '.'], { cwd: stage });
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

// A file's bytes as text: images one character per byte (latin1), so their bytes can be read back exactly,
// and everything else as UTF-8.
export const asText = (name, bytes) => bytes.toString(/\.png$/i.test(name) ? 'latin1' : 'utf8');

// The files as they are inside the zip: name -> text.
export function readZip(zip) {
  const names = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).split('\n').filter((n) => n && !n.endsWith('/'));
  return new Map(names.map((n) => [n, asText(n, execFileSync('unzip', ['-p', zip, n]))]));
}

// A PNG's width and height from its header, or null if it is not a PNG (task P4-03).
export function pngSize(text) {
  if (!text?.startsWith('\x89PNG\r\n\x1a\n') || text.slice(12, 16) !== 'IHDR') return null;
  const int = (at) => [0, 1, 2, 3].reduce((n, i) => n * 256 + text.charCodeAt(at + i), 0);
  return { width: int(16), height: int(20) };
}

// [check, 'OK' | 'FAIL' | 'OPEN', detail]
export function checkZip(files, { launch = false } = {}) {
  const results = [];
  const add = (name, ok, detail = '', open = false) => results.push([name, ok ? 'OK' : open && !launch ? 'OPEN' : 'FAIL', detail]);
  const names = [...files.keys()];
  add('manifest.json is at the top of the zip', files.has('manifest.json'));
  const manifest = JSON.parse(files.get('manifest.json') ?? '{}');
  add('no dev/ files', !names.some((n) => n.startsWith('dev/')));
  add('no sign-in test page', !names.some((n) => DEV_ONLY_FILES.includes(n)));
  add('nothing outside the extension folder', names.every((n) => fs.existsSync(path.join(EXTENSION, n))));
  const local = names.filter((n) => LOCAL.test(files.get(n)));
  add('no local addresses (127.0.0.1, localhost, ws://)', local.length === 0, local.join(', '));
  add('permissions are exactly the planned seven', JSON.stringify(manifest.permissions) === JSON.stringify(PLANNED_PERMISSIONS), (manifest.permissions ?? []).join(', '));
  add('no host permissions', manifest.host_permissions === undefined && manifest.optional_host_permissions === undefined && manifest.content_scripts === undefined);
  add('CSP is the published one', manifest.content_security_policy?.extension_pages === PUBLISHED_CSP);
  // Every icon the manifest names (its icons and the toolbar's default_icon) is in the zip, a PNG at its size.
  const icons = [...Object.entries(manifest.icons ?? {}), ...Object.entries(manifest.action?.default_icon ?? {})];
  const badIcons = icons.filter(([size, name]) => { const png = pngSize(files.get(name)); return !png || png.width !== Number(size) || png.height !== Number(size); });
  add('icons are PNGs at their stated sizes', icons.length > 0 && badIcons.length === 0, badIcons.map(([size, name]) => `${name} (${size})`).join(', '));
  const remote = names.filter((n) => /<script[^>]+src=["']?https?:|import\s*\(?\s*['"]https?:/i.test(files.get(n)));
  add('no remote scripts', remote.length === 0, remote.join(', '));
  let hits = 0;
  const kinds = new Set();
  for (const text of files.values()) {
    for (const [kind, pattern] of SECRET_PATTERNS) if (pattern.test(text)) { hits += 1; kinds.add(kind); }
  }
  add('secret scan of every file in the zip', hits === 0, `${hits} hit(s)${kinds.size ? `: ${[...kinds].join(', ')}` : ''}`);
  const pass = names.filter((n) => PASS_CODE.test(files.get(n)));
  add('no test pass code (launch gate: removed with the options page)', pass.length === 0 && manifest.options_page === undefined,
    `${pass.length} file(s) still hold it${manifest.options_page ? '; the options page is still in the manifest' : ''}`, true);
  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const launch = args.includes('--launch');
  const out = path.resolve(args.find((a) => !a.startsWith('--')) ?? path.join(os.tmpdir(), 'bluff-extension.zip'));
  buildZip(out);
  const files = readZip(out);
  const results = checkZip(files, { launch });
  for (const [name, status, detail] of results) console.log(`${status.padEnd(4)} ${name}${detail ? ` (${detail})` : ''}`);
  console.log(`Package: ${out} (${files.size} files, ${Math.round(fs.statSync(out).size / 1024)} KB)`);
  if (results.some(([, status]) => status === 'FAIL')) process.exitCode = 1;
}
