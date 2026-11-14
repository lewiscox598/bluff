// Security item 1: no SQL is built from strings. Every .query( call in Bluff's own code must pass a plain
// string literal (or the name of one), with values sent as parameters ($1, $2). Offline: reads files only.
// Test files are excluded: their table names come from fixed lists, never from input.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Returns the reason a .query( call's first argument is built, or null if it is a plain literal or name.
export function builtSql(source) {
  const problems = [];
  for (const match of source.matchAll(/\.query\(\s*/g)) {
    const rest = source.slice(match.index + match[0].length);
    const template = rest.match(/^`((?:[^`\\]|\\.)*)`/);
    if (template && template[1].includes('${')) problems.push('template literal with ${...}');
    const literal = rest.match(/^(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|[A-Za-z_$][\w$]*)\s*/);
    if (literal && rest.slice(literal[0].length).startsWith('+')) problems.push('string joined with +');
    if (/^(?:[A-Za-z_$][\w$.]*)\s*\(/.test(rest)) problems.push('built by a function call');
  }
  return problems;
}

function codeFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : codeFiles(full);
    return /\.js$/.test(entry.name) && !/\.(test|live)\.js$/.test(entry.name) ? [full] : [];
  });
}

test('the checker catches built SQL and allows parameterised queries', () => {
  const cases = [
    ['db.query("SELECT 1 FROM users WHERE id = $1", [id])', []],
    ['db.query(sql)', []],
    ["db.query('BEGIN')", []],
    ['db.query(`SELECT 1 FROM users`)', []],
    ['db.query(`SELECT 1 FROM users WHERE id = ${id}`)', ['template literal with ${...}']],
    ["db.query('SELECT 1 FROM users WHERE id = ' + id)", ['string joined with +']],
    ['db.query(base + where)', ['string joined with +']],
    ['db.query(format(input))', ['built by a function call']],
  ];
  for (const [source, expected] of cases) assert.deepEqual(builtSql(source), expected, source);
});

test('no Bluff code builds SQL from strings', () => {
  const files = codeFiles(ROOT);
  assert.ok(files.some((f) => f.endsWith(path.join('db', 'migrate.js'))), 'the scan should include db/');
  const found = files.flatMap((file) => builtSql(fs.readFileSync(file, 'utf8')).map((p) => `${path.relative(ROOT, file)}: ${p}`));
  assert.deepEqual(found, []);
});
