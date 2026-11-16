// db/migrate.js, offline (task P3-09b fix): the splitter that lets a failed migration name its statement,
// and migration 005's narrow CREATE grant around the ownership change.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { splitStatements } from './db/migrate.js';

const migration = (name) => readFileSync(new URL(`./db/migrations/${name}`, import.meta.url), 'utf8');

test('statements split on semicolons outside quotes, dollar quotes and comments, each with its line', () => {
  const sql = [
    '-- a comment; not a split',
    "SELECT 'a;b', 'it''s; fine';",
    '/* block; comment */ SELECT "odd;name" FROM t;',
    'CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1; SELECT 2 $$;',
    'DO $body$ BEGIN PERFORM 1; END $body$;',
    '',
    'SELECT 3',
  ].join('\n');
  const parts = splitStatements(sql);
  assert.deepEqual(parts.map((p) => [p.line, p.text]), [
    [2, "SELECT 'a;b', 'it''s; fine'"],
    [3, 'SELECT "odd;name" FROM t'],
    [4, 'CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1; SELECT 2 $$'],
    [5, 'DO $body$ BEGIN PERFORM 1; END $body$'],
    [7, 'SELECT 3'],
  ]);
  // Every migration splits cleanly: no piece ends inside a dollar quote or comment.
  for (const file of readdirSync(new URL('./db/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql'))) {
    for (const part of splitStatements(migration(file))) {
      assert.equal((part.text.match(/\$\$/g) ?? []).length % 2, 0, `${file} line ${part.line}`);
      assert.doesNotMatch(part.text, /^(--|\/\*)/, `${file} line ${part.line}`);
    }
  }
});

test('005 gives bluff_signin CREATE on public only for the ownership change', () => {
  const parts = splitStatements(migration('005_sign_in.sql')).map((p) => p.text);
  const alter = parts.indexOf('ALTER FUNCTION sign_in_user(text) OWNER TO bluff_signin');
  assert.ok(alter > 0);
  assert.equal(parts[alter - 1], 'GRANT CREATE ON SCHEMA public TO bluff_signin');
  assert.equal(parts[alter + 1], 'REVOKE CREATE ON SCHEMA public FROM bluff_signin');
  assert.equal(parts.filter((p) => /CREATE ON SCHEMA/.test(p)).length, 2, 'no other CREATE grant');
});
