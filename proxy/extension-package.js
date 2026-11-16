// What the published extension contains (plan tasks 7 and 12; security item 6). The Web Store package is
// built from this, so the extension-rules test checks exactly what will be published:
// - The dev/ folder is left out: it holds the local API address, the options page's "use the API on this
//   Mac" switch and the Stripe test-mode buttons.
// - The sign-in proof page (signin-test.html and .js, plan task 2) is left out (task P3-12s).
// - The local address is removed from the manifest's connect-src, which then allows only the extension's
//   own files and the hosted API.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXTENSION = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'extension');
export const DEV_ONLY_DIR = 'dev';
export const DEV_ONLY_FILES = ['signin-test.html', 'signin-test.js'];
// The local API (websocket and HTTP), and the hosted API over HTTPS, which only the dev-only billing buttons
// use (dev/billing.js). The published build keeps the hosted websocket only.
export const DEV_CONNECT_SOURCES = ['ws://127.0.0.1:8787', 'http://127.0.0.1:8787', 'https://bluff-api-3e5ed6.azurewebsites.net'];

function listFiles(dir, prefix = '') {
  return fs.readdirSync(path.join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) return name === DEV_ONLY_DIR ? [] : listFiles(dir, name);
    return DEV_ONLY_FILES.includes(name) ? [] : [name];
  });
}

export function publishedManifest(manifest) {
  const copy = structuredClone(manifest);
  const policy = copy.content_security_policy?.extension_pages;
  if (policy) {
    copy.content_security_policy.extension_pages = policy.split(';').map((directive) => {
      const [name, ...sources] = directive.trim().split(/\s+/);
      return name === 'connect-src' ? [name, ...sources.filter((s) => !DEV_CONNECT_SOURCES.includes(s))].join(' ') : directive.trim();
    }).join('; ');
  }
  return copy;
}

// A map of published path -> file contents (Buffer), with the manifest already rewritten.
export function publishedFiles(dir = EXTENSION) {
  const files = new Map();
  for (const name of listFiles(dir)) {
    const content = fs.readFileSync(path.join(dir, name));
    files.set(name, name === 'manifest.json'
      ? Buffer.from(`${JSON.stringify(publishedManifest(JSON.parse(content)), null, 2)}\n`)
      : content);
  }
  return files;
}
