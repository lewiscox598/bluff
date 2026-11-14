-- Plan task 4: Bluff's tables, roles and row-level security (security items 1 and 2).
-- Applied once per database by db/migrate.js, as the server admin, inside one transaction.
--
-- Roles (server-wide, so created only if missing; their passwords are set by migrate.js from Key Vault):
--   bluff_app      the API and the site. Owns nothing, cannot bypass RLS, sees only the rows of the user
--                  named in app.user_id for the current transaction.
--   bluff_billing  the Stripe webhook. Can read and update subscriptions and insert into stripe_events.
--                  Nothing else.

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bluff_app') THEN
    CREATE ROLE bluff_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bluff_billing') THEN
    CREATE ROLE bluff_billing LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO bluff_app, bluff_billing', current_database());
END
$$;

GRANT USAGE ON SCHEMA public TO bluff_app, bluff_billing;

-- The user for this transaction, or NULL when none is set. set_config(..., true) is transaction-local,
-- and afterwards the setting reads as '' rather than NULL, hence nullif.
CREATE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

CREATE TABLE users (
  id          uuid PRIMARY KEY,
  external_id text NOT NULL UNIQUE,          -- the sign-in subject, or 'test-pass' for the test user
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
  user_id                uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  status                 text NOT NULL DEFAULT 'none'
                         CHECK (status IN ('none', 'active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete')),
  stripe_customer_id     text UNIQUE,
  stripe_subscription_id text UNIQUE,
  current_period_end     timestamptz,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usage (
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  period_start date NOT NULL,
  seconds      integer NOT NULL DEFAULT 0 CHECK (seconds >= 0),
  PRIMARY KEY (user_id, period_start)
);

CREATE TABLE consents (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  version     text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, version)
);

CREATE TABLE stripe_events (
  id          text PRIMARY KEY,               -- Stripe's event ID; a repeat delivery fails this key
  type        text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

-- The fixed test user for the test pass (plan task 5). Inserted before RLS is switched on, because the
-- admin has no policy and FORCE applies to the table owner too.
INSERT INTO users (id, external_id) VALUES ('00000000-0000-4000-8000-000000000001', 'test-pass');
INSERT INTO subscriptions (user_id) VALUES ('00000000-0000-4000-8000-000000000001');

GRANT SELECT, INSERT, UPDATE, DELETE ON users, subscriptions, usage, consents TO bluff_app;
GRANT SELECT, UPDATE ON subscriptions TO bluff_billing;
GRANT INSERT ON stripe_events TO bluff_billing;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage FORCE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents FORCE ROW LEVEL SECURITY;
ALTER TABLE stripe_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE stripe_events FORCE ROW LEVEL SECURITY;

CREATE POLICY own_row ON users TO bluff_app
  USING (id = app_user_id()) WITH CHECK (id = app_user_id());
CREATE POLICY own_rows ON subscriptions TO bluff_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own_rows ON usage TO bluff_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());
CREATE POLICY own_rows ON consents TO bluff_app
  USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id());

-- The webhook has no user: it finds a subscription by its Stripe IDs and updates it.
CREATE POLICY billing_read ON subscriptions FOR SELECT TO bluff_billing USING (true);
CREATE POLICY billing_update ON subscriptions FOR UPDATE TO bluff_billing USING (true) WITH CHECK (true);
CREATE POLICY billing_insert ON stripe_events FOR INSERT TO bluff_billing WITH CHECK (true);
