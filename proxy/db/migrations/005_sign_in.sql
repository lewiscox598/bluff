-- Task P3-09b: finding or creating a user at sign-in (security items 1 and 2). Applied once by db/migrate.js.
-- The site knows only the verified sign-in subject. Under row-level security bluff_app sees only the row
-- named in app.user_id, so it cannot look a user up by subject, and since 002 it cannot insert a
-- subscriptions row. One narrow function does exactly that and nothing else.
--
-- It is owned by bluff_signin, a NOLOGIN role holding only what the function needs, with its own policies:
-- FORCE ROW LEVEL SECURITY binds table owners too, so the schema owner would see nothing. SECURITY DEFINER
-- runs it as bluff_signin, with search_path pinned so no other schema can shadow a name. bluff_app may
-- execute it; PUBLIC may not.
--
-- The subject is 'entra:' and the user's object ID (oid) in the Bluff tenant. The oid is the same for the
-- site and the extension; the token's sub differs per app, so it is never used.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bluff_signin') THEN
    CREATE ROLE bluff_signin NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  -- On Azure Flexible Server the admin is not a superuser: giving a function to a role needs membership.
  EXECUTE format('GRANT bluff_signin TO %I', current_user);
END
$$;

GRANT USAGE ON SCHEMA public TO bluff_signin;
GRANT SELECT (id, external_id), INSERT (id, external_id) ON users TO bluff_signin;
GRANT SELECT (user_id), INSERT (user_id) ON subscriptions TO bluff_signin;

CREATE POLICY signin_find ON users FOR SELECT TO bluff_signin USING (true);
CREATE POLICY signin_create ON users FOR INSERT TO bluff_signin WITH CHECK (true);
CREATE POLICY signin_subscription ON subscriptions FOR INSERT TO bluff_signin WITH CHECK (true);
-- ON CONFLICT DO NOTHING has to see an existing row to skip it.
CREATE POLICY signin_subscription_seen ON subscriptions FOR SELECT TO bluff_signin USING (true);

CREATE FUNCTION sign_in_user(p_subject text) RETURNS uuid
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
  INSERT INTO users (id, external_id) VALUES (gen_random_uuid(), p_subject)
    ON CONFLICT (external_id) DO NOTHING;
  SELECT id INTO found FROM users WHERE external_id = p_subject;
  INSERT INTO subscriptions (user_id) VALUES (found) ON CONFLICT (user_id) DO NOTHING;  -- status 'none'
  RETURN found;
END
$$;

-- "To alter the owner, you must be able to SET ROLE to the new owning role, and that role must have CREATE
-- privilege on the function's schema." (https://www.postgresql.org/docs/current/sql-alterfunction.html)
-- bluff_signin gets CREATE on public for this one statement only, inside this migration's transaction, and
-- loses it straight after: "revoking this privilege will not alter the existence or location of existing
-- objects" (https://www.postgresql.org/docs/current/ddl-priv.html). signin.live.js checks it is gone.
GRANT CREATE ON SCHEMA public TO bluff_signin;
ALTER FUNCTION sign_in_user(text) OWNER TO bluff_signin;
REVOKE CREATE ON SCHEMA public FROM bluff_signin;
REVOKE ALL ON FUNCTION sign_in_user(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sign_in_user(text) TO bluff_app;
