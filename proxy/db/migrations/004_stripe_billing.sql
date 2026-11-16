-- Task P3-08: Stripe test mode (security items 2 and 3). Applied once by db/migrate.js.
-- - bluff_billing, driven only by signed Stripe webhooks, may now create a user's subscriptions row (the
--   open item from P3-06b, decided by the orchestrator). bluff_app stays SELECT-only on subscriptions.
-- - current_period_start: the Stripe billing period's start, which the API uses as the usage period.
-- - status: Stripe's two remaining subscription statuses are allowed too. Neither is entitled.
GRANT INSERT ON subscriptions TO bluff_billing;
CREATE POLICY billing_insert_subscription ON subscriptions FOR INSERT TO bluff_billing WITH CHECK (true);

ALTER TABLE subscriptions ADD COLUMN current_period_start timestamptz;

ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_status_check;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_status_check
  CHECK (status IN ('none', 'active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'));
