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

test('006 follows 005: CREATE on public only around the ownership change, EXECUTE only for bluff_app, and sign-in refuses a pending deletion', () => {
  const sql = migration('006_account_deletion.sql');
  const parts = splitStatements(sql).map((p) => p.text);
  const alter = parts.indexOf('ALTER FUNCTION delete_account(uuid) OWNER TO bluff_deletion');
  assert.ok(alter > 0);
  assert.equal(parts[alter - 1], 'GRANT CREATE ON SCHEMA public TO bluff_deletion');
  assert.equal(parts[alter + 1], 'REVOKE CREATE ON SCHEMA public FROM bluff_deletion');
  assert.equal(parts.filter((p) => /CREATE ON SCHEMA/.test(p)).length, 2, 'no other CREATE grant');
  assert.ok(parts.includes('REVOKE ALL ON FUNCTION delete_account(uuid) FROM PUBLIC'));
  assert.deepEqual(parts.filter((p) => /^GRANT EXECUTE/.test(p)), ['GRANT EXECUTE ON FUNCTION delete_account(uuid) TO bluff_app']);
  // The table holds the subject and the time only, with RLS enabled and forced like every other table.
  assert.match(sql, /CREATE TABLE deletion_requests \(\n  subject {6}text PRIMARY KEY CHECK [^\n]+\n  requested_at timestamptz NOT NULL DEFAULT now\(\)\n\);/);
  assert.ok(parts.includes('ALTER TABLE deletion_requests FORCE ROW LEVEL SECURITY'));
  // Both functions are SECURITY DEFINER with search_path pinned; sign-in checks the requests before creating.
  for (const name of ['delete_account', 'sign_in_user']) {
    const fn = parts.find((p) => new RegExp(`FUNCTION ${name}\\(`).test(p) && /AS \$\$/.test(p));
    assert.match(fn, /SECURITY DEFINER\n  SET search_path = public, pg_temp/, name);
  }
  const signIn = parts.find((p) => /^CREATE OR REPLACE FUNCTION sign_in_user/.test(p));
  assert.ok(signIn.indexOf("RAISE EXCEPTION 'account deleted'") < signIn.indexOf('INSERT INTO users'), 'refused before any insert');
  // bluff_deletion may act only on the caller's own users row.
  assert.match(sql, /FOR DELETE TO bluff_deletion\n  USING \(id = NULLIF\(current_setting\('app\.user_id', true\), ''\)::uuid\)/);
});

test('no table has a column that could hold audio, transcript or quote text (security item 7, retention)', () => {
  // Every text, varchar, jsonb or bytea column in the migrations, by table: each is an identifier, a state or a
  // version, never speech. A new free-text column fails here until it is checked and added.
  const ALLOWED = {
    users: ['external_id'],
    subscriptions: ['status', 'stripe_customer_id', 'stripe_subscription_id'],
    consents: ['version'],
    stripe_events: ['id', 'type'],
    deletion_requests: ['subject'],
  };
  const found = {};
  for (const file of readdirSync(new URL('./db/migrations/', import.meta.url)).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = migration(file).replace(/--.*$/gm, '');
    for (const [, table, body] of sql.matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\n\);/g)) {
      for (const [, column] of body.matchAll(/^\s*(\w+)\s+(?:text|varchar|character varying|jsonb?|bytea)\b/gim)) (found[table] ??= []).push(column);
    }
    for (const [, table, column] of sql.matchAll(/ALTER TABLE (\w+) ADD COLUMN (?:IF NOT EXISTS )?(\w+)\s+(?:text|varchar|jsonb?|bytea)\b/gi)) (found[table] ??= []).push(column);
  }
  for (const table of Object.keys(found)) found[table].sort();
  for (const table of Object.keys(ALLOWED)) ALLOWED[table].sort();
  assert.deepEqual(found, ALLOWED);
});
