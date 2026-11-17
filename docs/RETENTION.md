# Retention job (design note, no code yet)

Task P3-12s follow-up, for the retention wording in `docs/LEGAL_QUICK_PICKS.md` item 3: payment-event records deleted after 90 days, server logs after 30 days. Account, usage and consent records already go when the account is deleted, and the deletion request when you clear it, so they need nothing new. This note proposes how to delete the other two. It needs your approval, and one migration, before anything is built.

## 1. Payment-event records (`stripe_events`, 90 days)

**What is there:** `stripe_events (id, type, received_at)`, one row per Stripe webhook, kept so a repeated delivery is handled once (`proxy/db/billing.js`). It holds no user column.

**Is 90 days safe for the repeat check?** Stripe retries a failed webhook delivery for a few days, not for months. An event older than 90 days cannot come back, so removing its row cannot make it count twice. Confirm this against Stripe's webhook documentation when building.

**Who may delete:** today no role can. `bluff_billing` may only insert into `stripe_events`, and `bluff_app` cannot touch it (`rls.live.js`). Proposal, migration 007, built like `delete_account` (006):
- a function `purge_stripe_events()`, SECURITY DEFINER, owned by a new NOLOGIN role;
- its body: `DELETE FROM stripe_events WHERE received_at < now() - interval '90 days'`, returning the count;
- EXECUTE for `bluff_billing` only, nothing for PUBLIC;
- the role itself gets only DELETE on `stripe_events`, with a policy limited to rows older than 90 days, so even a mistaken call cannot remove newer ones.

**What runs it:** the API, which already holds a `bluff_billing` pool. It calls the function once at start and then once a day (a timer with `unref`, like the rate limiter's). It logs one line, `retention: removed <n> payment event records older than 90 days`, a count only.
- No new Azure resource, no schedule to look after, and it runs only while the API runs. That is always, on the B1 plan.
- Not chosen:
  - **pg_cron on the database server:** it needs a server parameter change and an extension.
  - **An Azure Function or Logic App timer:** a new resource, with its own identity and cost.

**Tests:**
- offline, the daily timer and the log line, with a stand-in store;
- live (`retention.live.js`): a row dated 91 days ago is removed and one dated 89 days ago stays; `bluff_app` cannot call the function; the role cannot delete a row newer than 90 days.

## 2. Server logs (App Service, 30 days)

**What is there:** `deploy.sh` turns on file-system container logging (`az webapp log config --docker-container-logging filesystem`). The API's stdout lands in `/home/LogFiles` on the app's file system. The logs hold no transcript, quotes, email addresses or account IDs (security item 7 tests), but they hold connection numbers, fallacy names, timings and Stripe event IDs.

**What Microsoft's pages say** (troubleshoot-diagnostic-logs and the `az webapp log` reference, read 2026-11-17):
- The portal has **Quota (MB)** and **Retention Period (Days)** for "Application logging (Linux or container)" on the file system.
- `az webapp log config` has **no retention flag**.
- The pages give no ARM property name and no default, and do not say whether old files are deleted automatically.

So the setting exists in the portal, but the documented scriptable route is missing. You do not use portal steps, so the proposal has two parts:

1. **Find the property, read-only first.** A script reads the app's log configuration (`az rest --method GET` on `.../sites/<app>/config/logs`), with the portal's 30-day setting already made once by the orchestrator on a test app, or compared before and after. From that it finds the property the portal sets, writes it with `az rest --method PATCH` in `deploy.sh` (and `deploy-site.sh`), and reads it back to confirm. Until the property is confirmed, nothing is written.
2. **A backstop we control:** the API deletes files under `/home/LogFiles` older than 30 days, once a day, by modification time. It touches only `.log` and `.txt` files there, and logs one line with the count. This keeps the 30-day promise even if the platform setting does not delete old files, which the pages do not say.

**Tests:**
- offline, the backstop on a temporary folder: a 31-day-old file is removed, a 29-day-old file stays, and other files and folders are never touched;
- in the deploy check, the read-back of the retention property.

## 3. What this does not cover

- **Stripe's own records:** Stripe keeps its records of customers, payments and events under its own policy. The privacy page's "processor terms" block is still open for that.
- **Anthropic and ElevenLabs:** their retention is described on the privacy page from their own terms.
- **Azure's platform logs, outside the app:** these include the deployment history. Not personal data in practice, but worth a line in the privacy wording if you want it complete.

## Decisions needed

1. Approve migration 007 (the purge function and its role) and the API's daily call.
2. Approve the log approach: find the property read-only, then set it in the deploy scripts, plus the file backstop.
3. Apply quick-pick item 3's wording only once both are deployed, so the page matches the code.
