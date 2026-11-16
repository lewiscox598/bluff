-- Task P3-10c: account deletion (plan task 10, security item 7, decision 7). Applied once by db/migrate.js.
--
-- A user deletes their account from the site. One function, delete_account, does three things in one
-- transaction: it reads the user's sign-in subject, records it in deletion_requests (so Lewis can remove the
-- sign-in account in the Bluff tenant by hand within a month, decision 7), and deletes the users row. The
-- cascade (ON DELETE CASCADE, 001) removes the subscription, usage and consents; PostgreSQL runs it as the
-- tables' owner, so the function's role needs no rights on those tables.
--
-- deletion_requests holds only the subject ('entra:<oid>') and when it was asked for: no email, name, Stripe ID
-- or internal user ID. A row is deleted when Lewis has removed the sign-in account (db.sh deletion-done).
-- While a subject's row exists, sign_in_user refuses it ('account deleted'), so the still-valid token of a
-- deleted account cannot quietly create a new, empty one.
--
-- delete_account is owned by bluff_deletion, a NOLOGIN role holding only what the function needs, and runs
-- only on the caller's own row: the users policies for bluff_deletion require id = app.user_id, which the
-- site sets for the signed-in user (withUser). The fixed test user cannot be deleted. bluff_app may execute
-- it; PUBLIC may not. Only the admin (db.sh, Lewis's hand) lists or clears requests.

CREATE TABLE deletion_requests (
  subject      text PRIMARY KEY CHECK (subject ~ '^entra:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  requested_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE deletion_requests FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bluff_deletion') THEN
    CREATE ROLE bluff_deletion NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  -- On Azure Flexible Server the admin is not a superuser: giving a function to a role needs membership.
  EXECUTE format('GRANT bluff_deletion TO %I', current_user);
  -- The admin (who runs migrations and db.sh) lists and clears requests. FORCE binds the owner too.
  EXECUTE format('CREATE POLICY deletion_admin ON deletion_requests FOR ALL TO %I USING (true) WITH CHECK (true)', current_user);
END
$$;

GRANT USAGE ON SCHEMA public TO bluff_deletion;
GRANT SELECT (id, external_id), DELETE ON users TO bluff_deletion;
GRANT INSERT (subject) ON deletion_requests TO bluff_deletion;
CREATE POLICY deletion_own_user ON users FOR SELECT TO bluff_deletion
  USING (id = NULLIF(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY deletion_own_user_delete ON users FOR DELETE TO bluff_deletion
  USING (id = NULLIF(current_setting('app.user_id', true), '')::uuid);
CREATE POLICY deletion_record ON deletion_requests FOR INSERT TO bluff_deletion WITH CHECK (true);
-- ON CONFLICT DO NOTHING has to see an existing row to skip it.
GRANT SELECT (subject) ON deletion_requests TO bluff_deletion;
CREATE POLICY deletion_record_seen ON deletion_requests FOR SELECT TO bluff_deletion USING (true);

-- sign_in_user reads whether a subject is pending deletion, and nothing else of the table.
GRANT SELECT (subject) ON deletion_requests TO bluff_signin;
CREATE POLICY signin_deleted_seen ON deletion_requests FOR SELECT TO bluff_signin USING (true);

CREATE FUNCTION delete_account(p_user uuid) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  found text;
BEGIN
  IF p_user IS NULL OR p_user = '00000000-0000-4000-8000-000000000001' THEN
    RAISE EXCEPTION 'this account cannot be deleted here' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_user IS DISTINCT FROM NULLIF(current_setting('app.user_id', true), '')::uuid THEN
    RAISE EXCEPTION 'only the signed-in user can delete their account' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT external_id INTO found FROM users WHERE id = p_user;
  IF found IS NULL THEN
    RAISE EXCEPTION 'no such user' USING ERRCODE = 'no_data_found';
  END IF;
  IF found ~ '^entra:' THEN
    INSERT INTO deletion_requests (subject) VALUES (found) ON CONFLICT (subject) DO NOTHING;
  END IF;
  DELETE FROM users WHERE id = p_user;
END
$$;

-- As in 005: CREATE on public for the ownership change only, then taken away.
-- https://www.postgresql.org/docs/current/sql-alterfunction.html
GRANT CREATE ON SCHEMA public TO bluff_deletion;
ALTER FUNCTION delete_account(uuid) OWNER TO bluff_deletion;
REVOKE CREATE ON SCHEMA public FROM bluff_deletion;
REVOKE ALL ON FUNCTION delete_account(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_account(uuid) TO bluff_app;

-- sign_in_user (005), now refusing a subject whose deletion is pending. CREATE OR REPLACE keeps its owner
-- (bluff_signin), its SECURITY DEFINER and its grants.
CREATE OR REPLACE FUNCTION sign_in_user(p_subject text) RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = public, pg_temp
  AS $$
DECLARE
  found uuid;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^entra:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'not a sign-in subject' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF EXISTS (SELECT FROM deletion_requests WHERE subject = p_subject) THEN
    RAISE EXCEPTION 'account deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO users (id, external_id) VALUES (gen_random_uuid(), p_subject)
    ON CONFLICT (external_id) DO NOTHING;
  SELECT id INTO found FROM users WHERE external_id = p_subject;
  INSERT INTO subscriptions (user_id) VALUES (found) ON CONFLICT (user_id) DO NOTHING;  -- status 'none'
  RETURN found;
END
$$;
