// Applies db/migrations/*.sql in order, then sets the Bluff roles' passwords (plan task 4).
// Run only through infra/db.sh, which puts the passwords into this process's environment.
// Usage: node db/migrate.js
//
// Role passwords never travel as plain text: this computes the SCRAM-SHA-256 verifier locally (the
// same form PostgreSQL stores) and sends that, as a query parameter. Nothing secret is printed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { client } from './connect.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
const ROLES = { bluff_app: 'BLUFF_APP_DB_PASSWORD', bluff_billing: 'BLUFF_BILLING_DB_PASSWORD' };

// RFC 5802 and RFC 7677, as PostgreSQL stores it: SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>
export function scramVerifier(password, salt = crypto.randomBytes(16), iterations = 4096) {
  const salted = crypto.pbkdf2Sync(password.normalize('NFKC'), salt, iterations, 32, 'sha256');
  const hmac = (key, text) => crypto.createHmac('sha256', key).update(text).digest();
  const storedKey = crypto.createHash('sha256').update(hmac(salted, 'Client Key')).digest();
  const serverKey = hmac(salted, 'Server Key');
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}

async function main() {
  const db = client(process.env.BLUFF_DB_ADMIN_USER, process.env.BLUFF_DB_ADMIN_PASSWORD);
  await db.connect();
  try {
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const { rows } = await db.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.name));
    for (const file of fs.readdirSync(DIR).filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort()) {
      if (applied.has(file)) { console.log(`kept     ${file}`); continue; }
      const sql = fs.readFileSync(path.join(DIR, file), 'utf8');
      await db.query('BEGIN');
      try {
        await db.query(sql);
        await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK').catch(() => {});
        throw new Error(`${file} failed and was rolled back: ${error.message}`);
      }
      console.log(`applied  ${file}`);
    }
    for (const [role, variable] of Object.entries(ROLES)) {
      const password = process.env[variable];
      if (!password) throw new Error(`${variable} is not set. Run this through infra/db.sh.`);
      await db.query('BEGIN');
      await db.query("SELECT set_config('bluff.role_name', $1, true), set_config('bluff.role_verifier', $2, true)", [role, scramVerifier(password)]);
      await db.query("DO $$ BEGIN EXECUTE format('ALTER ROLE %I PASSWORD %L', current_setting('bluff.role_name'), current_setting('bluff.role_verifier')); END $$");
      await db.query('COMMIT');
      console.log(`password ${role} set (from Key Vault)`);
    }
  } finally {
    await db.end();
  }
  console.log(`Done: ${process.env.PGDATABASE} is migrated.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log(`STOP: ${error.message}`);
    process.exit(1);
  });
}
