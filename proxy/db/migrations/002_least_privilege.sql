-- Task P3-06b: least privilege for bluff_app (security items 2 and 8). Applied once by db/migrate.js.
--
-- bluff_app keeps only what the API and the planned site use:
--   users          SELECT, INSERT (sign-up, task 2), DELETE (account deletion, task 10, which cascades)
--   subscriptions  SELECT. Only bluff_billing, driven by Stripe, changes entitlement.
--   usage          SELECT, INSERT, UPDATE: the API's adding upsert. No DELETE, so usage cannot be erased.
--   consents       SELECT, INSERT (the consent screen, task 11). A recorded consent is never changed.
-- Account deletion still removes a user's subscription, usage and consents: PostgreSQL runs the ON DELETE
-- CASCADE as the tables' owner, not as bluff_app.
-- The own_rows policies stay as they are; with these grants, they now only govern what is left.
REVOKE INSERT, UPDATE, DELETE ON subscriptions FROM bluff_app;
REVOKE DELETE ON usage FROM bluff_app;
REVOKE UPDATE ON users FROM bluff_app;
REVOKE UPDATE, DELETE ON consents FROM bluff_app;
