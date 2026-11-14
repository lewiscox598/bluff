# Phase 3 plan: site, accounts, payments, security, extension sign-in

Status: draft for Lewis's approval. No Phase 3 code is written until he approves it (HANDOFF.md, WORKFLOW.md).

Written by the builder on 2026-11-14 from HANDOFF.md, WORKFLOW.md, DECISIONS.md, `design/BRIEF.md`, the Phase 1 mockups and the Phase 2 code. Vendor facts come from live docs read on 2026-11-14; the sources are listed at the end, and anything the docs did not confirm is marked "not confirmed".

## Decisions for Lewis

These are the choices only you can make. Each has a recommendation, but nothing here is decided until you say so.

1. **Price and monthly cap.** Each hour of listening costs us about $0.51 (measured in Phase 2: about $0.12 for Claude and $0.39 for transcription). ElevenLabs' price page now shows $0.22 an hour for live transcription, which would bring it to about $0.34, but plan on $0.51 until a real bill confirms it. The cap limits how much one account can cost us. Options:
   - A. 10 hours a month. Worst case cost per user: $5.10 a month.
   - B. 20 hours a month (recommended to start). Worst case: $10.20.
   - C. 40 hours a month. Worst case: $20.40.

   The price must cover the worst case, plus Stripe's fee (1.5% + 20p on a standard UK card), plus a share of the fixed running cost (about $31 a month, see Cost). You also decide what happens at the cap: listening stops until next month (recommended), or you sell top-ups later.
2. **Name.** "Bluff" is a working name. The real name is needed before buying a domain, branding the sign-in page and listing on the Chrome Web Store. Trademark and domain checks are yours.
3. **How the confidence figure is shown.** The callout mockup shows "Confidence 86%". Options: keep the percentage (recommended, it is already designed and tested for contrast); show words only ("Possible" or "Likely"); or show nothing.
4. **How people sign in.** Microsoft's sign-in service offers email and password (with a self-service password reset) or a one-time code sent by email each time. Recommended: email and password, because the extension renews its sign-in quietly and a code every hour would be tiresome.
5. **Where the "you're signed in" message appears.** Chrome closes the sign-in window by itself when sign-in finishes, so the site's confirmation page from the mockups would never be seen there. Recommended: show the confirmation in the extension's own popup (the "signed in" popup state already designed), and turn the site's page into the "you've installed Bluff, now click its button" page.
6. **How Claude Code may look at Azure.** Recommended: keep the Azure plugin off, and add the same Microsoft tool separately in a mode that can only read, not change, signed in with an identity that can only read. You create the Azure resources yourself from written steps, or approve each command one by one.
7. **Deleting an account.** Deleting someone's Microsoft sign-in account automatically appears to need a paid Microsoft add-on (the docs call it "M2M Premium"; this is our reading, and task 2 confirms it in the tenant). Recommended: the account page deletes everything we hold straight away and cancels the subscription, and you remove the sign-in account by hand within the month the law allows. Or pay for the add-on.
8. **New software the build needs.** HANDOFF.md says to ask before adding dependencies. The plan needs these, each from its vendor: `pg` (database), `jose` (checking sign-in tokens), `stripe` (payments), and for the site `next`, `react`, `react-dom`, the shadcn components and `@azure/msal-node` (Microsoft's sign-in library for the site). It also needs PostgreSQL on this Mac for local tests (Homebrew, a few hundred MB, and disk space is low), or a separate test database on Azure instead (recommended, nothing installed locally).
9. **Database size.** The cheapest Azure database tier ("Burstable", about $18 a month with storage) is described by Microsoft as "not recommended for production workloads". The next tier up is about $75 a month for compute alone. Recommended: start on Burstable while there are few users, and move up before launch traffic grows.

**Legal items to flag (for your sign-off, not decided here).** Claude Code drafts, you decide or take advice:
- **Third parties' speech.** Bluff sends the audio of people on screen, who have not agreed to it, to transcription and analysis. You choose the lawful basis under UK GDPR (likely legitimate interests, which needs a written assessment).
- **ElevenLabs keeps the audio.** On your Creator plan, ElevenLabs keeps the audio and transcripts. Its no-retention mode is for Enterprise customers only, and its privacy policy gives no retention period for audio. The privacy policy must say so.
- **No contract offer found.** We found no self-serve data processing agreement from ElevenLabs. Its pricing page lists one under Enterprise.
- **Anthropic deletes after 30 days.** Anthropic (Claude) deletes API inputs and outputs within 30 days, longer if a request is flagged for safety review.
- **US processors.** Anthropic and ElevenLabs are US companies, so the policy covers international transfers.
- **Fees and policies.** The ICO says sole traders who use personal information usually pay a data protection fee. You also need a privacy policy, terms of service and the consent wording.
- **Consumer and tax rules.** Subscriptions need the right to cancel within 14 days, and you need to watch the VAT threshold.
- **Chrome Web Store.** It requires a privacy policy link and a "Limited Use" statement on Bluff's website.

## What stays as HANDOFF.md decided

No part of the decided stack is replaced.

- **Stack:**
  - Azure, in UK South.
  - Entra External ID for sign-up and sign-in.
  - Azure Database for PostgreSQL flexible server, with row-level security.
  - Next.js with shadcn/ui, built from the Phase 1 mockups and `design/tokens.css`.
  - Stripe Checkout, webhooks and the customer portal.
  - Azure Key Vault for secrets.
  - A Chrome Web Store listing.
- **Extension sign-in:**
  - `chrome.identity.launchWebAuthFlow`, using authorisation code with PKCE against the same External ID tenant as the site.
  - The extension holds only a short-lived access token.
  - The API validates the token on every request, checks for an active subscription server-side, and refuses the audio websocket otherwise.
  - The extension never decides entitlement.

## Architecture

```
Chrome extension (offscreen document)
  -- wss + access token --> Bluff API (Node, the Phase 2 proxy hosted) --> ElevenLabs Scribe realtime
                                   |                                    --> Claude Haiku
                                   |-- PostgreSQL (users, subscriptions, usage, Stripe events)
Site (Next.js) --- session cookie ---|
Stripe ---- signed webhooks --------> site webhook route --> PostgreSQL
Entra External ID tenant: sign-in for the site and the extension; issues the access tokens the API checks
Key Vault: every secret, read by the site and the API through managed identity
```

- **Hosting.** Azure App Service, one Linux Basic B1 plan holding two apps: the site and the API. App Service supports WebSockets. One fixed-price plan gives predictable cost, and it doesn't scale to zero, so the first listener of the day doesn't wait for a cold start.
  - Container Apps also supports WebSockets and costs nothing when idle. Its ingress lists a 240-second request timeout, and the docs don't say whether that applies to WebSockets, which a 1-hour listening session would hit. Not chosen for that reason. Container Apps could be revisited if usage turns out to be bursty.
  - Not confirmed: whether B1 offers "Always On", and the WebSocket limits per tier (the limits page returned 404). Task 3 checks both in the portal before anything is deployed.
- **The Phase 2 proxy becomes the API.** `server.js`, `scribe-relay.js`, `analyser.js` and `stable-partials.js` move over unchanged in behaviour. What changes:
  - It listens on the App Service port instead of 127.0.0.1:8787.
  - It accepts websocket upgrades only from the published extension's `chrome-extension://<id>` origin.
  - Before any audio is relayed, it authenticates the connection. A browser websocket cannot send an `Authorization` header, so the first message on the socket must be `{type:'auth', token}`, within 5 seconds. A token never goes in the URL, where it could reach logs.
  - The API validates the token with `jose` against the tenant's published keys, checking signature, issuer, audience (the API's own App ID URI), scope and expiry. It then reads the user's subscription and usage from Postgres. Only then does it open the Scribe session. Otherwise it closes with a clear code that the extension shows in the popup.
  - Mid-session, the extension sends a fresh `{type:'auth'}` before the token expires. If no valid token has arrived by expiry, the API closes the socket.
  - Entitlement and the usage cap are re-checked every 60 seconds, so a cancelled subscription stops listening within a minute.
  - Production logging keeps timings, counts and error codes but drops transcript text and flag quotes. The Phase 2 debug logging of transcripts stays available only when run locally.
  - Keys come from Key Vault references, not `.env`.
- **Concurrency.** ElevenLabs Creator allows 15 live transcription sessions at once. The API counts open Scribe sessions and refuses the 16th listener with "Bluff is busy, try again shortly". Moving to the Pro plan raises the limit to 30.

## Extension sign-in

- **Manifest.** Add the `identity` permission. No other new permission is planned.
  - The token request goes from the extension to the tenant's token endpoint, and that needs CORS from Microsoft for the extension's origin.
  - If Microsoft doesn't send CORS headers for the extension's origin (see Risk), the fix would be a host permission for the tenant's sign-in domain. That is a new permission, so it comes back to Lewis and is not added silently.
- **Flow.**
  1. Sign-in starts from the popup button: generate a PKCE verifier and S256 challenge, plus `state`.
  2. Call `launchWebAuthFlow({url, interactive: true})`. The URL is the tenant's authorise endpoint, with `redirect_uri = chrome.identity.getRedirectURL()` (`https://<extension-id>.chromiumapp.org/`) and the API's scope.
  3. Check `state`, then exchange the code and verifier at the token endpoint.
- **Token storage.** Only the access token is kept, in `chrome.storage.session` (memory only, cleared when Chrome closes). Microsoft's default lifetime is 60 to 90 minutes. No refresh token is requested (no `offline_access`), so the extension holds only the short-lived token.
- **Renewal.** Shortly before expiry, the extension repeats the flow with `interactive: false`, which completes silently while the Microsoft sign-in session is alive. If that fails, the popup shows "signed out".
- **Signing out.** Clears the token and calls the tenant's logout endpoint.
- **Entitlement.** The extension never decides it. The popup's "subscription expired" state is shown only because the API refused the socket with that reason.
- **Registration in the tenant.**
  - The site: a web app (confidential client) using `@azure/msal-node`.
  - The extension: a public client with no secret. Its redirect URI is `https://<extension-id>.chromiumapp.org/`, which needs the published extension's fixed ID (a `key` in the manifest during development keeps the ID stable).
  - The API: an app registration that exposes one scope, `audio.stream`.
- **Risk to check first (task 2).** The docs confirm auth code with PKCE for public clients, and that redirect URIs must use `https`. They don't name `chromiumapp.org`, and they don't cover browser extensions. Microsoft says SPA-type redirect URIs need an `Origin` header and are the only type allowed to redeem a code cross-origin. A fetch from the extension's offscreen document sends a `chrome-extension://` origin, and whether Entra accepts it is not documented. Task 2 proves this with a real tenant before anything else is built.
  - This is not a known failure, so the plan does not stop here.
  - If neither the SPA nor the "mobile and desktop" registration works, the builder stops and reports to Lewis with the exact error, without choosing another sign-in method.

## Security requirements

| # | Requirement | Mechanism | How it is tested |
|---|---|---|---|
| 1 | SQL injection | All queries go through `pg` with parameters (`$1`, `$2`). There is no ORM and no string-built SQL. Table and column names are fixed in code, never taken from input. | A test runs every route with injection strings (`' OR 1=1 --`, `; DROP TABLE`) in every field and checks for 400 or the normal result with no other rows. A code check fails the test run if any query is built with template strings or `+`. |
| 2 | Row-level security | Every table holding user data has RLS enabled and `FORCE ROW LEVEL SECURITY`. Policies compare the row's `user_id` with `current_setting('app.user_id')`. The API and site connect as `bluff_app`, which doesn't own the tables and has no `BYPASSRLS`. Each request runs in a transaction that starts with `select set_config('app.user_id', $1, true)`, using the user ID from the validated token. The Stripe webhook uses a separate `bluff_billing` role that can only update `subscriptions` and insert into `stripe_events`. | **SQL test:** as `bluff_app` with user A set, selecting, updating or deleting user B's rows affects 0 rows, and with no user set every table returns 0 rows. **Route test:** for every site and API route, a list kept next to the router and checked for completeness by the test, user A asking for user B's data gets 404 or nothing. **Schema test:** fails if any table lacks RLS or FORCE. |
| 3 | Payments | Checkout sessions are created server-side, with the user's ID as `client_reference_id`. The webhook route reads the raw body, verifies the `Stripe-Signature` header with the `whsec_` secret, and records each event ID in `stripe_events` (unique), so a repeat delivery changes nothing. Entitlement is the `subscriptions` row, written only by the webhook from `checkout.session.completed`, `customer.subscription.updated` and `.deleted`, and `invoice.payment_failed`. The Checkout success page shows "confirming payment" and grants nothing. Test mode only, with restricted `rk_test_` keys. | Signed test events are built with the Stripe library's test signature helper. **Bad signature:** a wrong or missing signature gets 400 and nothing changes. **Duplicate delivery:** the same event twice gives one change. **Order:** an out-of-order cancellation then update ends cancelled. **No webhook:** visiting the success URL without one grants nothing. **Forged client status:** a client-sent "paid" status is ignored. |
| 4 | Secrets and keys | Every key lives in Key Vault (Anthropic, ElevenLabs, Stripe restricted key and webhook secret, database password, site session secret). The apps read them through Key Vault references with their system-assigned managed identity, which has the Key Vault Secrets User role. Nothing is in the repo or the extension. The extension holds only public values (tenant URL, client ID, API URL). `.env` stays local, for development only. A rotation runbook in `docs/` lists, for each key, where to revoke it, where to set the new one, and how to restart the app. | A secret scan over the repo and the packed extension zip prints counts only and must be 0. A test checks the extension bundle contains no `sk_`, `rk_`, `whsec_` or API key pattern. The API refuses to start if a secret is missing. Rotation is rehearsed once, with the Stripe test key, before launch. |
| 5 | Web basics | **CSRF:** the site's session cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, and every state-changing route also requires a CSRF token and a matching `Origin`. The API uses bearer tokens, not cookies, so CSRF doesn't apply there. **CORS:** the API allows only the extension's origin, and the site allows only itself, with no wildcards. **Rate limits:** sign-in callback, checkout and portal creation, and websocket connects, per user and per IP. This is in-memory, which is right for one instance; a shared store is a follow-up only if there are more instances. **Headers:** CSP, HSTS, `X-Content-Type-Options`, `frame-ancestors 'none'`, `Referrer-Policy`. **Dependencies:** `npm audit` in the test run, with Dependabot once GitHub is set up. **Input:** every endpoint checks the shape and size of its input, including websocket messages (frame size and known message types only). | Tests: a CSRF post without the token gets 403; a foreign-origin preflight and websocket upgrade are refused; the 429 arrives after the limit; the headers are present on every page; `npm audit` reports no high or critical issues; every route rejects oversized or malformed input with 400. |
| 6 | Extension | **Permissions:** `tabCapture`, `offscreen`, `activeTab`, `scripting` (as in Phase 2) plus `identity`, with no host permissions. Each has a one-line Web Store justification (drafted in task 12). **No remote code:** all scripts ship in the package, there is no `eval` or `new Function`, and flags are rendered with `textContent` only. **CSP:** `content_security_policy.extension_pages` set to `script-src 'self'; object-src 'self'` with `connect-src` limited to the API and the tenant's sign-in host. The local-proxy address is removed from the published build. | A manifest test checks the permission list exactly and the CSP string. A code scan finds no `eval`, `new Function`, `innerHTML` with data, or remote `<script>`. The packed build is loaded in the test browser, and the test checks that connecting anywhere but the API is blocked. |
| 7 | Privacy and UK GDPR | **Retention:** we don't store audio or transcripts. The API streams audio straight through and logs no transcript text. **Disclosure:** a consent screen in the popup before the first capture says that tab audio, including other people's voices, goes to ElevenLabs (which keeps it on this plan) and Anthropic, both in the US. Starting requires an "I understand" click, and the version and time are recorded. **Documents:** a privacy policy and processor list on the site. **Deletion:** the account page deletes all rows and cancels Stripe (see decision 7). Legal wording is marked draft until Lewis signs it off. | **Retention:** a full session through the API, with fake Scribe and Claude, leaves no transcript words in logs or the database. **Consent:** capture cannot start before consent is recorded. **Deletion:** afterwards the user's rows are gone, Stripe is cancelled in test mode, and a deleted user's token is refused. **Processor list:** checked against the code's actual outbound hosts. |
| 8 | Abuse and cost | **Usage:** the API counts seconds of audio sent to Scribe per user per billing month in `usage`, checks the cap on connect and every 60 s, and closes at the cap with a clear message. **Sessions:** one live session per account, and a maximum session length (proposed 3 hours). **Concurrency:** 15 at once, as above. The 2 s analyser cap stays. **Backstop:** spend limits set in the Anthropic and ElevenLabs consoles (Lewis). | Tests: a user at the cap is refused; a user crossing it mid-session is closed within 60 s; a second socket on the same account is refused; the 16th concurrent session is refused; usage survives an API restart. |

## Cost

Azure prices are list prices for UK South, pay as you go, in US dollars before VAT, from Microsoft's public Retail Prices API on 2026-11-14. Monthly figures use 730 hours.

| Fixed monthly item | Choice | Cost |
|---|---|---|
| App Service plan (site and API on one plan) | Basic B1, Linux, $0.018 an hour | $13.14 |
| PostgreSQL flexible server | Burstable B1ms, $0.019 an hour | $13.87 |
| PostgreSQL storage | 32 GiB minimum, $0.133 per GiB-month; backup up to the storage size is free | $4.26 |
| Key Vault | Standard, $0.03 per 10,000 operations | under $0.10 |
| Entra External ID | free for the first 50,000 monthly active users | $0 |
| **Azure baseline** | | **about $31.30 a month** |
| ElevenLabs Creator (already paid) | $22 a month | $22 |
| Chrome Web Store | one-off registration fee (amount not shown on the page read) | one-off |
| Domain | depends on the name | Lewis |

- **Upgrade option.** General Purpose PostgreSQL (1 vCore Ddsv5, $0.103 an hour) is about $75 a month for compute.
- **Not counted.** Azure Monitor and Application Insights are not in the baseline, and the free allowance was not confirmed. The plan uses the built-in App Service logs only.
- **Per user, running.** $0.51 per listening hour, measured in Phase 2 (Claude Haiku $0.115 to $0.125 an hour at the 2 s cap, plus Scribe at $0.39 an hour, the price on ElevenLabs' page when it was measured).
  - On 2026-11-14 the page shows $0.22 an hour for Scribe realtime, which would make it about $0.34. The first month's bill settles which applies.
  - Creator also includes some transcription in its monthly credits. The docs did not make clear how many realtime hours, so the plan counts none.
  - Worst case per user equals the cap: 10 hours costs $5.10, 20 hours $10.20 and 40 hours $20.40.
  - Stripe takes 1.5% + 20p per standard UK card payment (2.5% + 20p for EEA cards). Stripe Billing's percentage for subscriptions was only seen in a page summary (0.7%), so check it before setting the price.
- **Where Azure's extra setup cost lands.** A managed backend would have given sign-in, database, row security and secrets as one product. On Azure that work lands in four places:
  - **Builder tasks:** tasks 2 to 5 and 7 exist mostly because of Azure.
    - Proving extension sign-in against Entra.
    - Writing the row-level security plumbing (roles, per-request identity, the schema test).
    - Validating tokens in the API.
    - Wiring Key Vault and managed identity.
    - Writing the deploy steps.
  - **Lewis's time in the portal:**
    - Creating the tenant and app registrations.
    - Branding the sign-in page.
    - Creating resources, or approving each command.
    - Granting roles.
  - **Ongoing upkeep:** database version upgrades, App Service runtime updates and certificate renewal for the custom domain.
  - **Fixed cost:** about $31 a month from day one, even with no users.

## Constraints the plan handles

- **ElevenLabs keeps audio on Creator.** It is named in the privacy policy, the consent screen and the processor list (security item 7), and flagged as a legal item.
- **15 Scribe sessions at once on Creator.** The API enforces it and tells the 16th user (Architecture, item 8).
- **Azure plugin disabled.** Recommended read-only approach, for Lewis to approve (decision 6):
  - Keep `azure@claude-plugins-official` disabled. Its `.mcp.json` fixes the arguments, so `--read-only` can't be added (TOOLS.md).
  - Add a project MCP entry for `@azure/mcp` pinned to a specific version, started with `server start --read-only`, the flag recorded in TOOLS.md in Phase 0. The live README fetched today did not show the flag in the part that was readable, so task 1 checks it in the pinned version's own `--help` before use.
  - Sign the server in as an identity with the Reader role only, so that even if the flag failed, it could not write.
  - Telemetry stays off.
  - Until then, the builder runs no Azure commands.
- **The sign-in confirmation page.** Decision 5. Recommended: confirm in the popup.
- **Stripe test mode, restricted keys only.** No live keys until Lewis says so. The Stripe plugin's hook passes `STRIPE_API_KEY` on the command line if that variable is set (TOOLS.md), so the key is never set as that variable in a session.
- **GitHub token and Stripe sign-in deferred.** Neither is needed until the tasks that use them, so they stay deferred: Stripe sign-in at task 8, GitHub only if Lewis wants CI.

## Task sequence

One task at a time, each with its own acceptance check. "Lewis" means he must act before or during the task.

1. **Azure read-only access.** Lewis approves decision 6 and creates a Reader-only identity. The builder adds the pinned read-only MCP entry. Check: the server lists resources, and a write tool call is refused.
2. **Sign-in proof.** Lewis creates the External ID tenant and the three app registrations from written steps, and signs in by hand when asked (the builder never types credentials on Microsoft's sign-in page). The builder adds `identity` and the flow to a branch of the extension, and a small local token check. Check: a real access token is obtained through `launchWebAuthFlow` with PKCE, is validated locally (signature, issuer, audience, scope, expiry), and is renewed silently with `interactive: false`. If it fails, stop and report the error.
3. **Azure resources.** Lewis creates the resources, or approves each step:
   - Resource group in UK South.
   - App Service B1 plan with two apps.
   - PostgreSQL B1ms, plus a test database.
   - Key Vault.
   - Managed identities and roles.

   Check: the read-only server shows each resource. Always On and the WebSocket setting are confirmed on B1.
4. **Database schema and row-level security.** Tables: `users`, `subscriptions`, `usage`, `consents`, `stripe_events`. Check: the SQL, route and schema RLS tests (item 2) pass against the test database.
5. **API authentication and entitlement.** The Phase 2 proxy plus the auth message, token validation, the entitlement check, origin checks and production logging. Check: no token, a bad token or no subscription is refused before any Scribe connection; a valid one streams; the item 1, 5 and 7 tests pass locally with a locally minted test token.
6. **Usage caps and limits.** Check: the item 8 tests pass.
7. **Deploy the API.** The extension points at the hosted API. Check: Lewis, Mac muted, signs in and listens for 2 minutes, with a subscription row created by a test-mode webhook (task 8 runs first if needed). The latency summary stays within 3 s for flags.
8. **Stripe test mode.** Lewis signs in to the Stripe plugin and creates a restricted test key. Check: the item 3 tests pass; a test-mode Checkout with Stripe's published test card creates entitlement only through the webhook; the portal opens and cancelling ends listening within 60 s.
9. **Site.** Next.js and shadcn pages from the mockups (landing, pricing, sign-up, log-in, account, install), sign-in with `@azure/msal-node`, session cookie, CSRF, headers. Check: the item 5 tests pass; the pages match the mockups in both themes; the contrast figures in BRIEF.md still hold.
10. **Account deletion and privacy pages.** Check: the item 7 deletion test passes. The privacy policy, processor list and consent wording are drafted and marked for Lewis.
11. **Consent screen in the extension.** Check: capture cannot start without recorded consent.
12. **Security pass and Web Store package.** Every test in the table runs together, plus the secret scan on the packed zip. Check: all pass, and the justification text and listing draft are ready. Lewis registers as a Web Store developer, pays the fee and submits.
13. **Launch gate.** Lewis signs off the legal items, sets the price and cap, and decides when to switch Stripe to live mode.

**What needs Lewis, in order.** All of these go through the orchestrator:
- Approve this plan and decisions 1 to 9.
- Create a Reader identity (task 1).
- Create the External ID tenant and sign in by hand (task 2).
- Create the Azure resources or approve each step, and pay for them (task 3).
- Stripe plugin sign-in and a restricted test key (task 8).
- The name and domain (before task 9's branding and task 12).
- Muted listening checks (task 7).
- Legal sign-off, the ICO fee, Web Store registration and submission, and spend limits in the Anthropic and ElevenLabs consoles (tasks 12 and 13).

## Deferred

These are not built in Phase 3:
- **From Phase 2's list:**
  - The fact-check lane.
  - Spoken callouts.
  - Microphone input.
  - The page-caption adapter.
  - The settings screen, which stays design only.
- **Hosting and operations:**
  - Stripe live mode, until Lewis decides at the launch gate.
  - More than one API instance, which would need a shared rate-limit store.
  - Application Insights.
  - A staging copy of the site.
  - CI and Dependabot on GitHub, which need the deferred GitHub token.
- **Account features:**
  - Usage top-ups.
  - Team or family accounts.
  - Automated deletion of the Microsoft sign-in account (decision 7).

## Sources

Read on 2026-11-14.

**Chrome:**
- Chrome identity API, https://developer.chrome.com/docs/extensions/reference/api/identity: the redirect URLs "match the pattern `https://<app-id>.chromiumapp.org/*`", and on the final redirect "the window will close".
- Web Store privacy tab, https://developer.chrome.com/docs/webstore/cws-dashboard-privacy: "minimum permissions consistent with the purpose".
- Web Store MV3 requirements, https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements: no executing code fetched from a remote source.
- Web Store Limited Use, https://developer.chrome.com/docs/webstore/program-policies/limited-use.
- Web Store registration, https://developer.chrome.com/docs/webstore/register: "a one-time registration fee", amount not shown.

**Microsoft identity:**
- Auth code flow, https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow: PKCE for SPAs and "Desktop and mobile apps"; "Public clients ... must not use secrets"; an `spa` redirect needs an `Origin` header.
- Redirect URIs, https://learn.microsoft.com/en-us/entra/identity-platform/reply-url: "Redirect URIs must begin with the scheme `https`".
- Access tokens, https://learn.microsoft.com/en-us/entra/identity-platform/access-tokens: lifetime "60-90 minutes"; validate `aud`, signature and issuer.
- Refresh tokens, https://learn.microsoft.com/en-us/entra/identity-platform/refresh-tokens: "24 hours for single-page applications".
- Entra External ID pricing, https://azure.microsoft.com/en-us/pricing/details/microsoft-entra-external-id/: "free for the first 50,000 MAUs".
- External ID overview, https://learn.microsoft.com/en-us/entra/external-id/customers/overview-customers-ciam: M2M needs "the M2M Premium add-on".
- Branding, https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-customize-branding-customers.

**Azure:**
- Azure Retail Prices API, https://prices.azure.com/api/retail/prices, filtered to `uksouth`:
  - PostgreSQL B1MS $0.019 an hour; storage $0.133 per GB-month; Ddsv5 1 vCore $0.103 an hour.
  - App Service Basic B1 Linux $0.018 an hour.
  - Key Vault $0.03 per 10K operations.
  - Container Apps meters.
- PostgreSQL compute, https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/concepts-compute: Burstable "Not recommended for production workloads"; storage from 32 GiB.
- PostgreSQL backup, https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/concepts-backup-restore: "up to 100 percent of your provisioned server storage as backup storage at no extra cost".
- App Service, https://learn.microsoft.com/en-us/azure/app-service/configure-common: Web sockets setting; Always On.
- Key Vault references, https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references: system-assigned identity, "Key Vault Secrets User".
- Container Apps ingress, https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview: "Support for WebSocket"; "Request time out is 240 seconds".
- Container Apps billing, https://learn.microsoft.com/en-us/azure/container-apps/billing: free grant and scale to zero.

**Payments, transcription and analysis:**
- Stripe UK pricing, https://stripe.com/gb/pricing: "1.5% + 20p" standard UK cards; "2.5% + 20p" EEA cards.
- Stripe webhooks, https://docs.stripe.com/webhooks: "Stripe requires the raw body of the request to perform signature verification"; "Handle duplicate events".
- Stripe API keys, https://docs.stripe.com/keys: restricted keys, "permissions you control".
- ElevenLabs API pricing, https://elevenlabs.io/pricing/api: Scribe v2 Realtime $0.22 an hour on 2026-11-14, $0.39 an hour when measured in Phase 2; Creator $22 a month; DPA listed under Enterprise.
- ElevenLabs realtime STT, https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime: "Zero retention mode may only be used by enterprise customers."
- ElevenLabs concurrency, https://elevenlabs.io/docs/overview/models: Creator 15 realtime sessions, Pro 30.
- Claude pricing, https://platform.claude.com/docs/en/about-claude/pricing: Haiku 5.5 $0.10 per million input tokens and $0.50 per million output tokens, cache hit $0.01.
- Anthropic data retention, https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data: API inputs and outputs deleted "within 30 days".

**Data protection:**
- ICO data protection fee, https://ico.org.uk/for-organisations/data-protection-fee/: "organisations (including sole traders) that use personal information need to pay a data protection fee, unless they are exempt."
