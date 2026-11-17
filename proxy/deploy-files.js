// What goes into the API's deploy package (plan task 7): exactly the files server.js needs at run time,
// found by following its relative imports, plus the package files for `npm ci` and the files read at run
// time. Tests, live tests, tools, .env and node_modules are never in it. Paths are relative to the repo root,
// and the package keeps that layout (fallacies.js reads ../docs/FALLACIES.md), so App Service starts it with
// `node proxy/server.js`.
// Usage: node deploy-files.js   prints one path per line, for infra/deploy.sh.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROXY = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(PROXY);

// Files read with new URL('…', import.meta.url) at run time. deploy-files.test.js checks this list against
// the code, so a new one cannot be forgotten.
export const RUNTIME_ASSETS = ['docs/FALLACIES.md', 'docs/BEYOND_FALLACIES.md']; // fallacies.js reads both (P4-22)
const PACKAGE_FILES = ['proxy/package.json', 'proxy/package-lock.json'];

// Relative module paths imported by one file's source.
export function relativeImports(source) {
  const found = [];
  for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"]+)\1/g)) found.push(match[2]);
  return found;
}

export function deployFiles(entry = 'proxy/server.js') {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const spec of relativeImports(source)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)));
  };
  visit(entry);
  return [...seen, ...PACKAGE_FILES, ...RUNTIME_ASSETS].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of deployFiles()) console.log(file);
}
