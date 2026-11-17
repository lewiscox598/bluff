# Phase 3 plan: site, accounts, payments, security, extension sign-in

Status: approved by Lewis on 2026-11-14 with every recommendation (DECISIONS.md). Revised the same day for his Azure for Students subscription, which changed decision 6, tasks 1 and 3, the cost runway and the launch gate. No Phase 3 code is written until a task message says so (HANDOFF.md, WORKFLOW.md).

Written by the builder on 2026-11-14 from HANDOFF.md, WORKFLOW.md, DECISIONS.md, `design/BRIEF.md`, the Phase 1 mockups and the Phase 2 code. Vendor facts come from live docs read on 2026-11-14; the sources are listed at the end, and anything the docs did not confirm is marked "not confirmed".

## Decisions for Lewis

These are the choices only you can make. Each has a recommendation, but nothing here is decided until you say so.

1. **Price and monthly cap.** Each hour of listening costs us about $0.51 (measured in Phase 2: about $0.12 for Claude and $0.39 for transcription). ElevenLabs' price page now shows $0.22 an hour for live transcription, which would bring it to about $0.34, but plan on $0.51 until a real bill confirms it. The cap limits how much one account can cost us. Options:
   - A. 10 hours a month. Worst case cost per user: $5.10 a month.
   - B. 20 hours a month (recommended to start). Worst case: $10.20.
   - C. 40 hours a month. Worst case: $20.40.

   The price must cover the worst case, plus Stripe's fee (1.5% + 20p on a standard UK card), plus a share of the fixed running cost (about $32 a month, see Cost). You also decide what happens at the cap: listening stops until next month (recommended), or you sell top-ups later.
2. **Name.** "Bluff" is a working name. The real name is needed before buying a domain, branding the sign-in page and listing on the Chrome Web Store. Trademark and domain checks are yours.
3. **How the confidence figure is shown.** The callout mockup shows "Confidence 86%". Options: keep the percentage (recommended, it is already designed and tested for contrast); show words only ("Possible" or "Likely"); or show nothing.
4. **How people sign in.** Microsoft's sign-in service offers email and password (with a self-service password reset) or a one-time code sent by email each time. Recommended: email and password, because the extension renews its sign-in quietly and a code every hour would be tiresome.
5. **Where the "you're signed in" message appears.** Chrome closes the sign-in window by itself when sign-in finishes, so the site's confirmation page from the mockups would never be seen there. Recommended: show the confirmation in the extension's own popup (the "signed in" popup state already designed), and turn the site's page into the "you've installed Bluff, now click its button" page.
6. **How Azure work is done.** As in your blade-viewer project:
   - Claude Code writes scripts in `infra/`, and you read and run them yourself, signed in as yourself.
   - Some scripts only list what exists and change nothing. You paste their output back, so Claude Code can check the result.
   - Claude Code runs no Azure commands, the Azure plugin stays off, and no Azure tool is added to Claude Code.
   - No users or app registrations are created in the Newcastle University directory.
   - Any secret a script needs is typed by you at a hidden prompt and goes straight into Key Vault. It is never shown, saved in the repo, or pasted back.
7. **Deleting an account.** Deleting someone's Microsoft sign-in account automatically appears to need a paid Microsoft add-on (the docs call it "M2M Premium"; this is our reading, and task 2 confirms it in the tenant). Recommended: the account page deletes everything we hold straight away and cancels the subscription, and you remove the sign-in account by hand within the month the law allows. Or pay for the add-on.
8. **New software the build needs.** HANDOFF.md says to ask before adding dependencies. The plan needs these, each from its vendor: `pg` (database), `jose` (checking sign-in tokens), `stripe` (payments), and for the site `next`, `react`, `react-dom`, the shadcn components and `@azure/msal-node` (Microsoft's sign-in library for the site). It also needs PostgreSQL on this Mac for local tests (Homebrew, a few hundred MB, and disk space is low), or a separate test database on Azure instead (recommended, nothing installed locally).
9. **Database size.** The cheapest Azure database tier ("Burstable", about $19 a month with storage) is described by Microsoft as "not recommended for production workloads". The next tier up is about $68 a month for compute alone. Recommended: start on Burstable while there are few users, and move up before launch traffic grows.
10. **Making the student credit last while building.** Decided: full spec from the start (App Service B1 with Always On, the database always on), see DECISIONS.md. The student subscription has $100 of credit for 12 months, shared with blade-viewer, and is switched off when the credit runs out. At the full baseline (about $32 a month) Bluff alone uses it in about 3 months, and sooner alongside blade-viewer. The cheaper options under Cost were not chosen. Moving to a paid subscription before launch is a launch-gate item.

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
  - Azure, in Sweden Central and Denmark East (the student subscription does not allow UK South, and capacity decided the rest; see Region).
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
  - Microsoft's limits table confirms B1 supports Always On and about 50,000 WebSocket connections per Linux instance. The Free F1 tier allows 5 and has no Always On.
  - Container Apps also supports WebSockets and costs nothing when idle. Its ingress lists a 240-second request timeout, and the docs don't say whether that applies to WebSockets, which a 1-hour listening session would hit. Not chosen for that reason. Container Apps could be revisited if usage turns out to be bursty.
  - Azure Functions Flex Consumption (used by blade-viewer) has no documented WebSocket support, so it is not used for the API.
- **Region.** Sweden Central (`swedencentral`), chosen by Lewis on 2026-11-14 (DECISIONS.md).
  - The plan first said UK South. Lewis's `infra/check.sh` run showed the student subscription's "Allowed resource deployment regions" policy permits only swedencentral, polandcentral, denmarkeast, austriaeast and belgiumcentral.
  - Sweden Central is already in use for blade-viewer.
  - User data is therefore processed in the EU, not the UK. The privacy policy says so (security item 7), and it is one of the legal items for Lewis.
  - **The database is in Denmark East (`denmarkeast`).** Azure refused the B1ms server for capacity on this subscription in three regions:
    - Sweden Central and Poland Central, with "SkuNotAvailable: Specified SKU is not supported in this region". B1ms is still listed for these regions, and blade-viewer hit the same limit.
    - Belgium Central, with "RegionalAllocationFailed".

    The server was created in Denmark East (DECISIONS.md, 2026-11-14).
  - **The App Service plan and both apps are in Denmark East too.** Sweden Central refused the B1 Linux plan with "No available instances to satisfy this request" (DECISIONS.md, 2026-11-14).
    - Denmark East offers B1 Linux at $0.01802 an hour (Retail Prices API), next to the database. The API and the database are therefore in the same region, with no cross-region hop.
    - Only the resource group and Key Vault stay in Sweden Central. The apps read their secrets from Key Vault at start-up and on rotation, not per request, so the distance doesn't matter there.
    - Both regions are in the EU.
- **Resource providers.** `provision.sh` registers the ones Bluff uses that are not yet registered on the subscription.
  - `check.sh` showed Microsoft.Web and Microsoft.DBforPostgreSQL already registered, and Microsoft.KeyVault and Microsoft.App not registered.
  - `provision.sh` registers Microsoft.KeyVault.
  - Microsoft.App (Container Apps) is not used, so it is left unregistered.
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
| 2 | Row-level security | Every table holding user data has RLS enabled and `FORCE ROW LEVEL SECURITY`. Policies compare the row's `user_id` with `current_setting('app.user_id')`. The API and site connect as `bluff_app`, which doesn't own the tables and has no `BYPASSRLS`. Each request runs in a transaction that starts with `select set_config('app.user_id', $1, true)`, using the user ID from the validated token. The Stripe webhook uses a separate `bluff_billing` role that can only read and update `subscriptions` (reading is needed to find the row) and insert into `stripe_events`. | **SQL test:** as `bluff_app` with user A set, selecting, updating or deleting user B's rows affects 0 rows, and with no user set every table returns 0 rows. **Route test:** for every site and API route, a list kept next to the router and checked for completeness by the test, user A asking for user B's data gets 404 or nothing. **Schema test:** fails if any table lacks RLS or FORCE. |
| 3 | Payments | Checkout sessions are created server-side, with the user's ID as `client_reference_id`. The webhook route reads the raw body, verifies the `Stripe-Signature` header with the `whsec_` secret, and records each event ID in `stripe_events` (unique), so a repeat delivery changes nothing. Entitlement is the `subscriptions` row, written only by the webhook from `checkout.session.completed`, `customer.subscription.updated` and `.deleted`, and `invoice.payment_failed`. The Checkout success page shows "confirming payment" and grants nothing. Test mode only, with restricted `rk_test_` keys. | Signed test events are built with the Stripe library's test signature helper. **Bad signature:** a wrong or missing signature gets 400 and nothing changes. **Duplicate delivery:** the same event twice gives one change. **Order:** an out-of-order cancellation then update ends cancelled. **No webhook:** visiting the success URL without one grants nothing. **Forged client status:** a client-sent "paid" status is ignored. |
| 4 | Secrets and keys | Every key lives in Key Vault (Anthropic, ElevenLabs, Stripe restricted key and webhook secret, database password, site session secret). The apps read them through Key Vault references with their system-assigned managed identity, which has the Key Vault Secrets User role. Nothing is in the repo or the extension. The extension holds only public values (tenant URL, client ID, API URL). `.env` stays local, for development only. A rotation runbook in `docs/` lists, for each key, where to revoke it, where to set the new one, and how to restart the app. **One exception, during development only:** the test pass (task 5) is a secret held in Lewis's own unpacked extension, in `chrome.storage.local`. It is never in the repo or the packed extension, and it is removed at the launch gate. | A secret scan over the repo and the packed extension zip prints counts only and must be 0. A test checks the extension bundle contains no `sk_`, `rk_`, `whsec_` or API key pattern. The API refuses to start if a secret is missing. Rotation is rehearsed once, with the Stripe test key, before launch. |
| 5 | Web basics | **CSRF:** the site's session cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, and every state-changing route also requires a CSRF token and a matching `Origin`. The API uses bearer tokens, not cookies, so CSRF doesn't apply there. **CORS:** the API allows only the extension's origin, and the site allows only itself, with no wildcards. **Rate limits:** sign-in callback, checkout and portal creation, and websocket connects, per user and per IP. This is in-memory, which is right for one instance; a shared store is a follow-up only if there are more instances. **Headers:** CSP, HSTS, `X-Content-Type-Options`, `frame-ancestors 'none'`, `Referrer-Policy`. **Dependencies:** `npm audit` in the test run, with Dependabot once GitHub is set up. **Input:** every endpoint checks the shape and size of its input, including websocket messages (frame size and known message types only). | Tests: a CSRF post without the token gets 403; a foreign-origin preflight and websocket upgrade are refused; the 429 arrives after the limit; the headers are present on every page; `npm audit` reports no high or critical issues; every route rejects oversized or malformed input with 400. |
| 6 | Extension | **Permissions:** `tabCapture`, `offscreen`, `activeTab`, `scripting` (as in Phase 2) plus `identity` and `storage`, with no host permissions. `storage` holds the test pass during development (task 5), and the sign-in token later. Each has a one-line Web Store justification (drafted in task 12). **No remote code:** all scripts ship in the package, there is no `eval` or `new Function`, and flags are rendered with `textContent` only. **CSP:** `content_security_policy.extension_pages` set to `script-src 'self'; object-src 'self'` with `connect-src` limited to the API and the tenant's sign-in host. The local-proxy address is removed from the published build. **Test pass:** during development only, the options page stores the test pass (task 5). That is the one exception to "the extension holds no secret", and it is removed at the launch gate along with the options page. `identity` and the sign-in test page stay until the sign-in provider is decided (task 2). the permission list exactly and the CSP string. A code scan finds no `eval`, `new Function`, `innerHTML` with data, or remote `<script>`. The packed build is loaded in the test browser, and the test checks that connecting anywhere but the API is blocked. |
| 7 | Privacy and UK GDPR | **Retention:** we don't store audio or transcripts. The API streams audio straight through and logs no transcript text. **Disclosure:** a consent screen in the popup before the first capture says that tab audio, including other people's voices, goes to ElevenLabs (which keeps it on this plan) and Anthropic, both in the US. Starting requires an "I understand" click, and the version and time are recorded. **Documents:** a privacy policy and processor list on the site. **Deletion:** the account page deletes all rows and cancels Stripe (see decision 7). Legal wording is marked draft until Lewis signs it off. | **Retention:** a full session through the API, with fake Scribe and Claude, leaves no transcript words in logs or the database. **Consent:** capture cannot start before consent is recorded. **Deletion:** afterwards the user's rows are gone, Stripe is cancelled in test mode, and a deleted user's token is refused. **Processor list:** checked against the code's actual outbound hosts. |
| 8 | Abuse and cost | **Usage:** the API counts seconds of audio sent to Scribe per user per billing month in `usage`, checks the cap on connect and every 60 s, and closes at the cap with a clear message. **Sessions:** one live session per account, and a maximum session length (proposed 3 hours). **Concurrency:** 15 at once, as above. The 2 s analyser cap stays. **Backstop:** spend limits set in the Anthropic and ElevenLabs consoles (Lewis). | Tests: a user at the cap is refused; a user crossing it mid-session is closed within 60 s; a second socket on the same account is refused; the 16th concurrent session is refused; usage survives an API restart. |

## Cost

Azure prices are list prices for the region each item is in (the database and apps in Denmark East, Key Vault in Sweden Central), pay as you go, in US dollars before VAT, from Microsoft's public Retail Prices API on 2026-11-14. Monthly figures use 730 hours.

| Fixed monthly item | Choice | Cost |
|---|---|---|
| App Service plan (site and API on one plan) | Basic B1, Linux, $0.01802 an hour (Denmark East) | $13.15 |
| PostgreSQL flexible server | Burstable B1ms, $0.0199 an hour (Denmark East) | $14.53 |
| PostgreSQL storage | 32 GiB minimum, $0.137 per GiB-month (Denmark East); backup up to the storage size is free | $4.38 |
| Key Vault | Standard, $0.03 per 10,000 operations | under $0.10 |
| Entra External ID | free for the first 50,000 monthly active users | $0 |
| **Azure baseline** | | **about $32.16 a month** |
| ElevenLabs Creator (already paid) | $22 a month | $22 |
| Chrome Web Store | one-off registration fee (amount not shown on the page read) | one-off |
| Domain | depends on the name | Lewis |

- **Student credit runway.** Azure for Students gives "$100 in Azure credits" that are "valid for one year", and "If you exhaust your available credits, your Azure subscription will be disabled" (sources at the end). The credit is shared with blade-viewer, whose own README estimates its database at about $15 to $20 a month.
  - At the full baseline, Bluff alone uses $100 in about 3.1 months ($100 / $32.16).
  - With blade-viewer's database alongside, the credit lasts about 2 months. That is an estimate; Cost Management in the portal gives the real figure.
- **Cheaper while building (options for Lewis, not decisions).** Lewis is the only user until launch.
  - **Free App Service tier (F1) for both apps.** Saves $13.14 a month. Linux F1 allows 5 WebSocket connections, 60 CPU minutes a day and no Always On (Microsoft's limits table), which is enough for one tester. The plan moves to B1 before anyone else uses it.
  - **Stop the database when not in use.** Compute is charged by the hour, so 40 hours a week of running time costs about $3.45 a month instead of $14.53. Storage ($4.38) is still charged.
    - Lewis's blade-viewer notes say Azure restarts a stopped server by itself after 7 days. Microsoft's page on stopping a server was not found, so this is not confirmed.
    - A `infra/db-stop.sh` and `infra/db-start.sh` pair would make this one command each.
  - **Free database hours.** The student page lists "750 hours of Flexible Server: Burstable B1MS" a month for 12 months, for new customers. That covers one always-on server, and blade-viewer's database probably already uses it, so the plan counts it as not available to Bluff. The alternative, a second database on blade-viewer's existing server, would mix the two projects; it is listed only as an option.
  - **Container Apps or Flex Consumption.** Not used while their WebSocket behaviour is unconfirmed (see Hosting).
  - **With F1 and the database stopped when idle:** about $8 a month ($3.45 + $4.38 + Key Vault), so the credit would last the rest of its 12 months even alongside blade-viewer.
- **Upgrade option.** General Purpose PostgreSQL (1 vCore Ddsv5, $0.0935 an hour, the Sweden Central price; Denmark East not checked) is about $68 a month for compute.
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
  - **Lewis's time:**
    - Creating the tenant and app registrations.
    - Branding the sign-in page.
    - Reading and running each `infra/` script, and pasting back the listing output.
    - Typing secrets at hidden prompts.
  - **Ongoing upkeep:** database version upgrades, App Service runtime updates and certificate renewal for the custom domain.
  - **Fixed cost:** about $32 a month from day one, even with no users.

## Constraints the plan handles

- **ElevenLabs keeps audio on Creator.** It is named in the privacy policy, the consent screen and the processor list (security item 7), and flagged as a legal item.
- **15 Scribe sessions at once on Creator.** The API enforces it and tells the 16th user (Architecture, item 8).
- **Azure plugin disabled.** It stays disabled, and no Azure MCP server is added (decision 6). All Azure work goes through scripts in `infra/` that Lewis reads and runs himself, signed in as himself. Claude Code runs no `az` commands at all. It checks results only from listing output that Lewis pastes back. Listing scripts print names, regions, sizes and states only, never keys, connection strings or secret values.
- **Azure for Students.**
  - The subscription is in the Newcastle University directory, so nothing is created in that directory (no users, no app registrations). The site's and extension's app registrations live in the separate External ID tenant.
  - The $100 credit is shared with blade-viewer, and the subscription is disabled when it runs out (see Cost).
  - The region may be restricted (see Region).
- **The sign-in confirmation page.** Decision 5. Recommended: confirm in the popup.
- **Stripe test mode, restricted keys only.** No live keys until Lewis says so. The Stripe plugin's hook passes `STRIPE_API_KEY` on the command line if that variable is set (TOOLS.md), so the key is never set as that variable in a session.
- **GitHub token and Stripe sign-in deferred.** Neither is needed until the tasks that use them, so they stay deferred: Stripe sign-in at task 8, GitHub only if Lewis wants CI.

## Task sequence

One task at a time, each with its own acceptance check. "Lewis" means he must act before or during the task.

1. **Azure working method.** The builder writes `infra/README.md`, headed "Lewis runs every step here", in the blade-viewer pattern. It also writes `infra/check.sh`, a listing script that changes nothing, which prints:
   - the signed-in account's name;
   - the subscription's name and state;
   - the allowed-locations policy, if any;
   - the resource groups.

   Lewis reads it, runs it and pastes the output back. Check: the output shows the Azure for Students subscription as the active one, and whether UK South is allowed. The script makes no change, and the builder runs no `az` command. Done 2026-11-14: UK South is not allowed, and Lewis chose Sweden Central.
2. **Sign-in provider decision (before any real user).** Not decided yet.
   - **What happened.** Newcastle University's directory blocks students from creating tenants ("Manage tenants > Create" is refused), so the External ID tenant could not be created. Nothing was created (DECISIONS.md, 2026-11-14). Until the provider is decided, Lewis uses one private test pass (task 5).
   - **Options for Lewis, to decide before any real user signs up:**
     - **A personal Azure account with Entra External ID**, outside the university directory. This keeps the decided stack and the sign-in design above unchanged. It would likely sit with the paid subscription at the launch gate.
     - **Another sign-in provider.** HANDOFF.md decided Entra External ID, so this would reopen a HANDOFF decision for Lewis. The extension sign-in rules would still hold: auth code with PKCE, a short-lived token, and the API checking it.
   - **Ready-to-use material from the P3-02 proof.** If External ID is chosen, these are used as they are:
     - `extension/pkce.js` and its tests;
     - the test page `extension/signin-test.html`;
     - `proxy/check-token.js`;
     - the fixed extension ID `ijmnaofgeenpabmhgglmpcibjnepacgf`;
     - `infra/README.md` step 2.

     The PKCE code and the token check also suit any provider that uses standard OAuth with published keys.
   - **Kept for now.** The `identity` permission and the test page stay until the provider is decided, then are used or removed.
   - **Check:** Lewis's decision is recorded in DECISIONS.md. If External ID is chosen, step 2j's sign-in proof passes before task 9.
3. **Azure resources.** The builder writes `infra/provision.sh`, which is safe to re-run and creates:
   - The resource group `rg-bluff`, in Sweden Central (already created by the first part of the script).
   - Key Vault in RBAC mode. Lewis gets Key Vault Secrets Officer on it so the script can store secrets.
   - PostgreSQL flexible server B1ms (32 GB, version 16) with databases `bluff` and `bluff_test`, in Denmark East (see Region). Its firewall allows only Azure services and Lewis's current IP address.
   - If Azure refuses the database, the script stops with Azure's reason. It polls the server, and if the server vanishes it reads the failure from the activity log. A re-run then reuses the stored password, and never makes a second one.
   - The App Service plan (B1 Linux), in Denmark East (see Region), with two apps, `site` and `api`, per decision 10. If Azure refuses the plan for capacity, the script stops with az's message, and nothing is left half-made: the plan create either succeeds or creates nothing. Both have Always On, WebSockets, HTTPS only, TLS 1.2 at least and FTP off. Each has a system-assigned identity with Key Vault Secrets User on the vault.
   - Two secrets: the database admin password and the test pass (task 5).

   **Secrets.** The script generates both secrets itself (`openssl rand`), so nobody types or sees them. This is stronger than a typed value at a hidden prompt.
   - They exist only in shell variables, and reach `az` through a `/dev/fd` pipe (`--file` for Key Vault, `--body @` for the database's REST create). They are never command-line arguments, so neither `ps` nor az's command logs see them.
   - Any `az` output that could echo one goes to `--output none`.
   - Nothing is written to disk or shell history.
   - Re-runs keep existing secrets.

   Lewis reads the script, runs it (about 15 to 25 minutes, mostly the database), then runs `infra/check.sh` again and pastes the output. Check: the listing shows each resource in Sweden Central at the expected size, Always On, WebSockets, HTTPS only and TLS 1.2 on both apps, the two databases and firewall rules, and the two secret names (never values).
4. **Database schema and row-level security.** Tables: `users`, `subscriptions`, `usage`, `consents`, `stripe_events`, as plain SQL migrations in `proxy/db/migrations/`, applied in order by `proxy/db/migrate.js`.
   - **RLS.** It is enabled and forced on all five. Policies use `app_user_id()`, which reads `current_setting('app.user_id', true)`, set per transaction by `withUser()` in `proxy/db/connect.js`.
   - **Roles.**
     - `bluff_app` owns nothing and has no `BYPASSRLS`.
     - `bluff_billing` can read and update `subscriptions` and insert into `stripe_events`, and nothing else. Reading is needed to find a subscription by its Stripe IDs. A repeat Stripe event fails the primary key.
     - A user's `subscriptions` row is created with the user by `bluff_app` (status `none`), so billing never inserts users or subscriptions.
   - **The test user.** A fixed row (`00000000-0000-4000-8000-000000000001`, `external_id` `test-pass`, status `none`) exists for the test pass.
   - **Secrets.** `provision.sh` generates the role passwords into Key Vault. `migrate.js` sets them as SCRAM verifiers, never as plain text.
   - **How it runs.** `infra/db.sh migrate|test <database>` reads the passwords from Key Vault into one Node process's environment only. The orchestrator runs it.
   - **Check:**
     - the live tests (`proxy/db/rls.live.js`, via `db.sh test bluff_test`) pass: the schema test, A against B for every table, no user set, and the billing role's limits;
     - the offline query-building check (`proxy/sql-safety.test.js`) passes in `npm test`.
   - **Not in this task.** The route-level RLS test (user A against user B through every API and site route) needs the routes, so it is part of tasks 5 and 9.
   - **Deferred.** Finding or creating a user from a sign-in subject needs a narrow lookup that RLS allows (for example a `SECURITY DEFINER` function). It waits for the sign-in provider (task 2); the test pass uses the fixed user ID instead.
5. **API authentication and entitlement.** The Phase 2 proxy plus the auth message, token validation, the entitlement check, origin checks and production logging. Check: no token, a bad token or no subscription is refused before any Scribe connection; a valid one streams; the item 1, 5 and 7 tests pass locally with a locally minted test token.
   - **The test pass, until the sign-in provider is decided (task 2).**
     - **Where it comes from.** `provision.sh` generates 32 random bytes and stores them straight into Key Vault as `bluff-test-pass`. Neither Lewis nor Claude Code sees the value.
     - **Into the extension.** A small extension options page lets Lewis put the pass into his own unpacked extension, where it is stored in `chrome.storage.local`. A helper script copies it from Key Vault to his clipboard without printing it; he pastes it, and the script then clears the clipboard.
     - **How it is used.** The extension sends it only in the first websocket message, `{type:'auth', pass}`, never in the URL. The API reads it through a Key Vault reference and compares it in constant time (`crypto.timingSafeEqual` on equal-length digests).
     - **Who it stands for.** A match maps to one fixed test user row. Entitlement, caps and row-level security apply to that row like any other user.
     - **Refusals.** If the pass is not configured, the API refuses every connection; it never falls back to letting a connection in. A wrong pass is refused and rate-limited like a bad token.
     - **Removal.** The production build removes the pass code and refuses any `pass` message. A test checks both.
   - **As built (task P3-05).**
     - **Code.** `proxy/api.js` is the gate and `proxy/session.js` the listening session (moved from `server.js`).
     - **Origin.** The API accepts only the exact origin `chrome-extension://ijmnaofgeenpabmhgglmpcibjnepacgf`.
     - **Refusal codes.** 4401 auth required, 4403 wrong pass, 4429 rate-limited (5 wrong passes per IP in 10 minutes), 4402 no active subscription, 4503 pass not configured, 4500 check failed, 4400 unexpected message. 1009 is too large (16 KiB at most). Task 6 adds 4408 monthly listening limit reached, 4409 already listening in another tab, 4410 session time limit reached and 4529 busy (all Scribe sessions in use); a subscription that lapses mid-session closes with 4402. Task 11 adds 4412 consent required (audio before the current notice version is recorded, a consent for another version, or no consent within 30 s); a failed consent write closes with 4500.
     - **Ready.** The API answers `{type:'ready'}`, and the extension sends audio only after that.
     - **Entitlement.** `active` or `trialing`, read as `bluff_app` inside `withUser`.
     - **Logging.** Production logs no transcript or quote text. `BLUFF_DEBUG_TRANSCRIPTS=1` turns on the Phase 2 text logging for local runs, and `NODE_ENV=production` refuses to start with it.
     - **Extension.** It gains the `storage` permission and an options page.
       - The service worker hands the pass to the offscreen document in the start message, because offscreen documents cannot read `chrome.storage`.
       - Refusals show on the badge's tooltip.
     - **Scripts.** `infra/api-local.sh` runs the API locally against `bluff`; `infra/copy-test-pass.sh` puts the pass on the clipboard for the options page; `infra/db.sh entitle-test-user` sets the test user active as the billing role.
   - **Check (test pass):** these tests pass:
     - a missing, wrong or right-length-but-wrong pass is refused before any Scribe connection;
     - the API refuses everything when no pass is configured;
     - the pass never appears in a URL or a log line;
     - the production build refuses a pass.
6. **Usage caps and limits.** Check: the item 8 tests pass.
   - **As built (task P3-06).**
     - **Code.** `proxy/limits.js` counts usage; `proxy/api.js` applies the limits; `proxy/db/connect.js` reads and adds usage as `bluff_app` inside `withUser`.
     - **Metering.** Seconds of audio actually sent to Scribe (bytes at 32,000 a second, counted by the relay as each frame is sent), written every 60 s and on close with an upsert that adds. Periodic writes store whole seconds and keep the remainder; the close rounds the remainder up. A failed write keeps its seconds for the next one.
     - **Period.** The calendar month in UTC. Follow-up for task 8: use the Stripe billing period.
     - **Limits.** `USAGE_CAP_SECONDS` 72000 (20 hours), `MAX_SESSIONS` 15, `MAX_SESSION_SECONDS` 10800 (3 hours). Checked after the pass and before Scribe opens. While listening, crossing the cap closes at once, and every 60 s usage is written and entitlement and usage are re-read. A failed re-check closes with 4500.
     - **One session per account.** The first connection holds the account from the moment its pass matches until its close has written its usage. A ping every 60 s ends a connection that has silently gone, so a dead socket frees the account within about 2 minutes.
     - **Least privilege (task P3-06b).** Migration `002_least_privilege.sql` leaves `bluff_app` with: `users` SELECT, INSERT, DELETE; `subscriptions` SELECT only; `usage` SELECT, INSERT, UPDATE; `consents` SELECT, INSERT. So the app role cannot entitle a user or erase usage. Account deletion still cascades, because PostgreSQL runs the cascade as the table owner. Open for task 2 or 8: no role can now create a new user's `subscriptions` row (`bluff_billing` has SELECT and UPDATE only). That path needs a decision: an INSERT grant for the billing role, or a narrow `SECURITY DEFINER` function.
     - **Usage only grows (task P3-06c).** Migration `003_usage_only_grows.sql` adds a BEFORE UPDATE trigger on `usage`, for every role. It refuses a lower `seconds` and any change to `user_id` or `period_start`. The adding upsert is unaffected. A refund or reset path would need a new decision.
7. **Deploy the API.** The builder writes `infra/deploy.sh`, and Lewis reads and runs it. The extension points at the hosted API. Check: Lewis, Mac muted, connects with the test pass (or signs in, once task 2 is built) and listens for 2 minutes, with a subscription row created by a test-mode webhook (task 8 runs first if needed). The latency summary stays within 3 s for flags.
   - **As built (task P3-07).**
     - **Scripts.** `infra/put-vendor-keys.sh` copies the two vendor keys from `.env` into Key Vault (`elevenlabs-api-key`, `anthropic-api-key`). `infra/deploy.sh` sets the app settings, packages and deploys, then waits for the Key Vault references, `/healthz` and a websocket upgrade. The orchestrator runs both after review. `infra/vault.sh` is the Key Vault part of `common.sh`.
     - **Secrets.** The four secret settings are Key Vault references with no version, resolved by the app's identity. A new version is picked up on restart.
     - **Package.** `proxy/deploy-files.js` lists the files from `server.js`'s imports, plus `docs/FALLACIES.md` and the package files. Production dependencies come from `npm ci --omit=dev --ignore-scripts` on the deploying Mac (no Oryx build; all of them are plain JavaScript). The package keeps the repo layout, so the startup command is `node proxy/server.js`.
     - **Client address.** With `BLUFF_TRUST_PROXY=1`, the rate limit uses the rightmost `X-Forwarded-For` entry (the one App Service adds), with the port removed.
     - **Health.** `GET /healthz` answers `ok <build>`, where the build is the git short hash that deploy.sh stamps into the packaged `package.json` (`dev` locally). Anything else over plain HTTP is 426. deploy.sh uploads with `--async` and waits for its own build ID, rather than trusting az's startup poller.
     - **Extension.** It uses `wss://bluff-api-3e5ed6.azurewebsites.net`. A development copy can switch to the API on this Mac in the options page. That address lives only in `extension/dev/`, and the CSP's `connect-src` allows `'self'`, the hosted URL and, for now, `ws://127.0.0.1:8787`.
     - **Stripped at launch.** `proxy/extension-package.js` defines the published build: it leaves out `extension/dev/` and removes the local entry from `connect-src`. The extension-rules test fails if the published build holds any local address. Task 12 builds the Web Store zip from it.
     - **Note for task 2.** The CSP blocks `signin-test.html`'s fetches to the sign-in tenant. Task 2 adds the tenant's host to `connect-src`.
     - **Deviation.** Until task 8, the test user is entitled with `db.sh entitle-test-user`, not by a test-mode webhook.
8. **Stripe test mode.** Lewis signs in to the Stripe plugin and creates a restricted test key. Check: the item 3 tests pass; a test-mode Checkout with Stripe's published test card creates entitlement only through the webhook; the portal opens and cancelling ends listening within 60 s.
   - **As built (task P3-08).**
     - **Code.** `proxy/billing.js` (routes), `proxy/stripe-events.js` (what each event changes), `proxy/db/billing.js` (the webhook's writes as `bluff_billing`), migration `004_stripe_billing.sql`.
     - **Library.** `stripe` 23.1.0, pinned exactly. API version `2026-10-28.endive`, pinned in `server.js`. In this version the billing period is on the subscription's items.
     - **Source of truth.** Each handled event re-reads the subscription from Stripe, so late or out-of-order events only ever write Stripe's current state.
     - **Replays.** Each event is recorded in `stripe_events` in the same transaction as its change; a replay changes nothing.
     - **Restricted key.** Checkout Sessions write, Customer portal write, Subscriptions write. Write, not read, since task P3-10c: account deletion cancels the subscription at once (`DELETE /v1/subscriptions/:id`). The live key gets exactly these three.
     - **Webhook events.** `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
     - **Dev routes.** `POST /billing/checkout` and `/billing/portal` take the extension's origin and the test pass, and map to the test user. The buttons for them live in `extension/dev/billing.js`, so they are not in the published build.
     - **Usage period.** The Stripe billing period's start date (UTC) when there is one, otherwise the calendar month.
     - **Database.** Migration 004 lets `bluff_billing` insert subscription rows, adds `current_period_start`, and allows the statuses `incomplete_expired` and `paused`.
     - **Settings.** The API gains 3 Key Vault references (7 in all, including `bluff-billing-db-password`), and billing stays off unless the key starts `rk_test_`.
     - **Log line limit.** App Service's log cuts each line at about 255 characters of message (seen on 787b7cf: the Listening line lost its billing part). The API's start-up state is now printed as short lines, one per topic, and any future log line that carries state stays under about 200 characters. The per-flag latency line is split the same way (task P3-08d): `latency: flag <id> "<fallacy>" total <s> s | <speech end>`, then `stages 1/2` (audio to transcript) and `stages 2/2` (analyser to render), and in local debug a `quote` line.
9. **Site.** Next.js and shadcn pages from the mockups (landing, pricing, sign-up, log-in, account, install), sign-in with `@azure/msal-node`, session cookie, CSRF, headers. Check: the item 5 tests pass; the pages match the mockups in both themes; the contrast figures in BRIEF.md still hold.
   - **As built, public pages (task P3-09a).** Sign-in, sessions, CSRF and the account page wait for task 2.
     - **App.** `site/`, Next.js 16.4.6 with React 19.3.1, pinned exactly, with its own lockfile and telemetry off. Pages: `/`, `/pricing`, `/install`, and placeholders at `/sign-up`, `/log-in`, `/privacy` and `/terms` ("coming soon", no forms).
     - **Styles.** Taken from the mockups' own CSS. `site/app/tokens.css` is a tested exact copy of `design/tokens.css`. No Tailwind, so no shadcn components were added: the classes follow the shadcn anatomy, as in the mockups. A browserslist (Chrome and Edge 123, Firefox 120, Safari 17.5) keeps `light-dark()` as written.
     - **Headers.** `site/proxy.js` sets them on every response: a CSP with a new nonce per request and no `unsafe-inline` for scripts, HSTS, nosniff, the referrer policy, `frame-ancestors 'none'`, and a Permissions-Policy turning off the camera, microphone and geolocation. The nonce means every page renders per request.
     - **Launch items.** The price, cap and Web Store address are in `site/lib/launch.js`, marked `LAUNCH`.
     - **Checks.** `npm test` in `site/` builds, then runs the tests offline. `npm run screenshots` writes muted headless screenshots to `site/screenshots/` (gitignored), with CSP violations, the lowest text contrast and a pixel comparison with each mockup.
10. **Account deletion and privacy pages.** Check: the item 7 deletion test passes. The privacy policy, processor list and consent wording are drafted and marked for Lewis.
   - **As built, written pages (task P3-10a).** `/privacy` (with the processor list) and `/terms` are drafts. Each factual statement has a source comment (file:line) in the JSX. Each legal judgement is a `Draft` block (`data-draft="legal"`, labelled "For Lewis to decide"), and the site tests and screenshot script check that each one shows. The deletion route waits for sign-in (task 2); the consent wording is task 11.
11. **Consent screen in the extension.** Check: capture cannot start without recorded consent.
   - **As built (task P3-11).**
     - **Version.** `proxy/consent-version.js` holds `CONSENT_VERSION` (`draft-2026-11-16`). `extension/consent-version.js` is a tested exact copy. A new notice wording needs a new version.
     - **Protocol.** After the pass and the checks, the API answers `{type:'ready', consent:{version, recorded}}`. When it is not recorded, no Scribe session opens and audio closes with 4412. The client sends `{type:'consent', version}`; the API records it in `consents` as `bluff_app` (`INSERT … ON CONFLICT DO NOTHING`, so a repeat keeps the first time) and answers ready again with `recorded: true`. A repeat while listening is ignored.
     - **Popup.** The toolbar button now opens a popup (`extension/popup.html`, styled from `02-popup.html`). It shows the draft notice until the API has confirmed the current version, then a start button; "I understand" starts listening and sends the consent. A plain start never consents for the user: if the API has no consent, capture stops and the notice shows again.
     - **Not yet.** Sign-in (the account footer) waits for task 2. The notice wording is a draft for Lewis.
   - **As built, side panel and on-page B (tasks P3-12-pre and P3-12a, design P3-D1 to D4).**
     - **Flag times.** The API adds `start` and `end` (audio seconds since capture started) to each flag whose words are committed, or sends `{type:'flag-times', id, start, end}` when they commit (`proxy/flag-times.js`). An unmatched quote gets no times. Nothing is stored; the log gets counts.
     - **Side panel.** The popup is gone. The icon's `action.onClicked` opens a side panel for that tab only (`sidePanel.setOptions` then `open`, nothing awaited before it); the only new permission is `sidePanel`. The panel (`extension/panel.html`) shows states a to g of `09-side-panel.html`. Flags stay in the panel's memory until it closes. "Let's break it down" shows as "Coming soon" until slice 2.
     - **On-page B.** Replaces the callout (`content.js` and `overlay.css` are gone). `extension/page-b.js` is injected with the click's activeTab grant when listening starts. Flag audio times become wall times in the offscreen document (`audio-clock.js`), then video times in the page (`replay.js`), which seeks, plays and pauses at the quote's end, and never touches muted or volume.
     - **Explain, break down and ask (task P3-12b).** `{type:'auth', pass, mode:'review'}` opens a review connection: the same pass, entitlement and consent checks, no Scribe session, no listening time, and the listening session stays free. It takes `explain` (one flag on Jump, or all flags with an overview for "Let's break it down") and `ask` (20 questions a session, enforced on the server; the 21st gets `review-error` 4413). A listening connection takes `explain` too, for the on-page B. Other limits: one request at a time per connection (4529), 40 explains per connection, and 150 model calls an hour per account. Flags carry about 600 characters of `context` from the analyser's window; the panel sends flags with each request and the API keeps nothing; logs hold counts, timings and tokens. Model `claude-haiku-5-5`, thinking off; answers are capped at 300 output tokens (`proxy/review.js`). After Stop the B stays on the page, quiet, so Jump works from the breakdown; it goes when the panel closes.
   - **As built, site sign-in (task P3-09b).**
     - **Site:** `/sign-up` and `/log-in` link to `/auth/sign-up` (prompt=create) and `/auth/log-in`, which send the browser to the Bluff tenant's own page. Bluff never sees a password.
     - **Callback:** `/auth/callback` checks the state against a signed, 10-minute `__Host-bluff-auth` cookie. It exchanges the code with the PKCE verifier through `@azure/msal-node` 7.1.2 as a confidential client, which also checks the nonce. It then requires the token's audience, tenant and issuer, and finds the user by `entra:<oid>` through `sign_in_user` (migration 005, `SECURITY DEFINER`, owned by the NOLOGIN role `bluff_signin`). That creates the user and a `subscriptions` row with status `none` on first sign-in.
     - **Session:** `__Host-bluff-session` holds only `{uid, exp}`. It is HMAC-signed, HttpOnly, Secure and SameSite=Lax, and lasts 8 hours. Every POST (sign-out, the Stripe portal) needs the site's origin and a CSRF token derived from the session.
     - **Account page:** shows the subscription status. Its portal button POSTs with fetch and opens the `{url}` it gets back, so the CSP's `form-action 'self'` stays unchanged.
     - **Credential:** no client secret (option (c), DECISIONS.md). A non-exportable Key Vault key signs a PS256 client assertion through the site's managed identity (`site/lib/credential.js`); `infra/site-credential.sh` sets it up. The site's settings come from `infra/site-settings.sh`. Deploying the site is a later task.
     - **Extension:** the panel's signed-out state offers Sign in (Chrome's sign-in window, as proven) and "Create an account on the website", which opens a normal tab. The API still uses the test pass.
   - **As built, the verifier stage (task P3-13d), OFF by default.** `BLUFF_VERIFIER=off|sonnet|opus` (default off) and `BLUFF_PROPOSER_FLOOR` (default 0.7; below 0.7 only with a verifier, or the API refuses to start).
     - **When on:** Haiku proposes at that floor, and `proxy/verifier.js` checks each flag before it is shown, with one cached system prompt holding all 12 definitions, adaptive thinking at effort low, and a 5 s timeout with one retry. It is the prompt `eval/verify-candidates.js` evaluated.
     - **Results:** genuine shows as "Fairly sure", borderline as "Less sure" (the label comes from the verdict; the percentage stays beside it), and the checker's plain reason replaces the explanation. "Not" is dropped and stays in the dedupe set, so a quote is never checked twice.
     - **Fallback and limits:** if the check is unavailable (timeout, error, or the account's ceiling of 60 checks an hour), today's 0.7 rule applies, shown as "Less sure". Checks run beside the next analyser calls; a flag withdrawn while being checked is never shown. Logs hold verdicts, fallacy names and timings only.
   - **As built, account deletion (task P3-10c).**
     - **Site:** the account page's "Delete account" opens a confirmation where the user types DELETE. `POST /account/delete` checks the origin, CSRF and session, and needs `{"confirm":"DELETE"}`. The steps (`site/lib/deletion.js`):
       - Any subscription that can still charge is cancelled at Stripe at once. If the cancel fails, nothing is deleted and the page says the deletion could not finish; a subscription Stripe no longer has counts as cancelled.
       - `delete_account` deletes the users row, and the cascade removes the subscription row, usage and consents.
       - The session cookie is cleared, and `/account/deleted` says the sign-in account is removed by hand within a month, with a contact placeholder (a Draft for Lewis).
       - The log says only `account deleted`, or a failure's class.
     - **Database (migration 006):** `deletion_requests(subject, requested_at)` holds only `entra:<oid>`. `delete_account(uid)` is SECURITY DEFINER, owned by the NOLOGIN role `bluff_deletion`. It records the subject and deletes the user in one transaction, only for the caller's own `app.user_id`, and never the test user. bluff_app has EXECUTE only; only the admin reads or clears requests (`db.sh deletion-requests` and `deletion-done <oid>`).
     - **Refusal:** while a subject is pending, `sign_in_user` raises `account deleted`, so a deleted account's still-valid token cannot quietly re-create it. The API closes with 4403 `account deleted`, the extension says the account was deleted, and the site's log-in page says "This account is being deleted". A listening connection at the moment of deletion closes at its next 60 s check with 4402.
     - **Sign-in account:** `infra/delete-signin-account.sh <oid>` (Cloud Shell) removes it through Graph. It acts only in the Bluff tenant (checked by ID), refuses your own account and any account holding a directory role, asks for yes, deletes the account and then removes it from deleted items for good.
     - **Late webhook:** Stripe's `customer.subscription.deleted` after the cancel finds no row: it is recorded and changes nothing (`deletion.live.js`).
   - **As built, site deploy (task P3-15).** `infra/deploy-site.sh`, in the deploy.sh pattern, run by the orchestrator.
     - **Checks first (read only):** the app is running; the settings from `site-credential.sh` and `site-settings.sh` exist by name; Key Vault holds the 3 secrets by name; the certificate `bluff-site-signin` exists; the site's identity has Key Vault Crypto User; the database lets Azure services in. Each STOP names the script that has not run.
     - **Package:** the site's git-listed files (without tests, scripts and screenshots), `npm ci --ignore-scripts`, then `next build` with `output: 'standalone'`. That is only the traced files and node_modules (msal-node and stripe are bundled into the server chunks), plus `.next/static`. It is checked for no `.env`, tests or screenshots, and key-scanned. Next's per-build Draft Mode keys and route-cache hashes are allowed; the site never uses draftMode. Startup: `HOSTNAME=0.0.0.0 node server.js`. `PACKAGE_ONLY=1` builds and checks the zip with no az at all.
     - **Gates:** `/healthz` answers `ok <build>` (baked in through next.config's `env`), then the 3 Key Vault references resolve. Then the home page is 200 with HSTS, nosniff, the referrer and permissions policies and a nonce CSP; `/log-in` is 200; `/account` redirects to `/log-in`; `/auth/log-in` goes to the tenant, else the app is restarted once.
     - **First sign-in:** `auth: token exchange ok` or `auth: token exchange failed (<msal code> <AADSTS number>)`; never a token.
   - **As built, API sign-in (task P3-14).**
     - **Protocol:** the first message may be `{type:'auth', token}` with an External ID access token. The test pass `{type:'auth', pass}` still works, but only when `BLUFF_TEST_PASS` is configured; without it a pass gets 4503. Both work with `mode:'review'`.
     - **Check (`proxy/token.js`):** jose `jwtVerify` against the tenant's `jwks_uri`. `createRemoteJWKSet` caches the keys and fetches again for an unknown `kid`. The check requires:
       - RS256 only;
       - the issuer exactly (the tenant-ID host);
       - the audience exactly (the API's client ID);
       - `ver` 2.0;
       - `audio.stream` among the scopes;
       - a UUID `oid`;
       - expiry and not-before, with 60 s of skew.

       The user is `sign_in_user('entra:<oid>')`; entitlement, consent, the cap, the limits and review mode follow as for the pass.
     - **Codes:** an expired token closes with 4401 and any other bad token with 4403; both count towards the 4429 limiter. If the keys cannot be fetched, the connection closes with 4500. 4503 means sign-in or the pass is not configured. No new codes.
     - **Logs:** `token: ok`, `token: refused (<reason>)` (expired, signature, claims, scope, version, malformed or keys) and `token: renewed`. Never the token, an oid, an email or an ID.
     - **Renewal:** a live or review connection closes with 4401 when its token expires (plus the skew). The extension sends a fresh `{type:'auth', token}` on the same socket 5 minutes before expiry; it must name the same user, or the connection closes with 4403.
       - The offscreen document asks the service worker (`renew-token`, only from extension pages), and the worker calls `signIn(false)`, which opens no window. A failed renewal is tried again every 60 s.
       - The panel renews silently before opening a review connection.
       - `extension/credentials.js` picks the credential: a test pass, if set, wins.
     - **Billing:** the site's `POST /account/checkout` creates a Checkout Session for the signed-in user. It sets `client_reference_id` to their ID and reuses their customer, and it is refused (409) when the subscription is live. It has the same origin and CSRF checks as `/account/portal`; both routes use `site/lib/billing.js`. The account page shows Subscribe unless the subscription is live. `STRIPE_PRICE_ID` is copied from the API app's settings by `infra/site-settings.sh`. The API's dev routes stay.
12. **Security pass and Web Store package.** Every test in the table runs together, plus the secret scan on the packed zip. Check: all pass, and the justification text and listing draft are ready. Lewis registers as a Web Store developer, pays the fee and submits.
   - **As built, preparation (task P3-12s).**
     - **Security pass:** `bash infra/security-pass.sh` runs the proxy and site suites, check-az-args, `npm audit` (high and critical) for both, the repo secret scan and the package check. It then prints the coverage report (`proxy/security-coverage.js`): each check of the table above, its tests and its status. `security-coverage.test.js` fails if a named test is missing.
     - **Package:** `node proxy/package-extension.js [out.zip] [--launch]` builds the zip from `extension-package.js`, which now also leaves out the sign-in test page. It checks the zip itself: no dev/ files or local addresses, the 7 permissions, no host access, the published CSP, no remote script, and a secret scan that prints counts only. The test pass is OPEN until the launch gate; `--launch` makes it a failure.
     - **New tests:** the zip checks and planted failures; a scan of extension and site client code for `eval`, `new Function` and raw HTML; the processor list against the code's hosts and dependencies; the API refusing to start without each secret; no table column that could hold speech; the listing's permission justifications.
     - **Listing:** `docs/WEB_STORE_LISTING.md`, a draft for Lewis.
     - **Open:** see the report's "Not fully tested" list.
13. **Launch gate.** Lewis:
    - decides the sign-in provider (task 2), and it is built and its tests pass;
    - has the test pass removed: the code is gone from the production build, the secret is deleted from Key Vault, and the production build refuses a pass;
    - signs off the legal items;
    - sets the price and cap;
    - moves Bluff to a paid Azure subscription of his own, outside the university directory;
    - decides when to switch Stripe to live mode, with a live restricted key holding exactly Checkout Sessions Write, Customer portal Write and Subscriptions Write (account deletion cancels subscriptions).

    A paid subscription is needed for two reasons. The student one is shared with blade-viewer, and it is switched off when its credit runs out or the year ends. That would take a paying service offline. The builder writes the move as scripts: provision in the new subscription, copy the database, and re-link the External ID tenant if its billing link needs it, which is not yet checked.

**What needs Lewis, in order.** All of these go through the orchestrator:
- Decision 10 is made: full spec.
- Read and run `infra/check.sh`, and paste back its output (task 1).
- Decide the sign-in provider before any real user (task 2). If it is External ID on a personal account, create the tenant and sign in by hand.
- Read and run `infra/provision.sh` (it generates the secrets itself, so nothing is typed), then paste back `infra/check.sh` output (task 3).
- Put the test pass into his unpacked extension through its options page, using the clipboard helper (task 5).
- Read and run `infra/deploy.sh` for each deploy (task 7 onwards).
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
- Azure Retail Prices API, https://prices.azure.com/api/retail/prices, filtered to `swedencentral` (UK South figures were used before the region changed; they were within a few per cent):
  - PostgreSQL B1MS $0.0199 an hour and storage $0.137 per GB-month in `denmarkeast` ($0.1369 in `swedencentral`); Ddsv5 1 vCore $0.0935 an hour in `swedencentral`.
  - App Service Basic B1 Linux $0.01802 an hour in `denmarkeast`.
  - App Service Basic B1 Linux $0.018 an hour.
  - Key Vault $0.03 per 10K operations.
  - Container Apps meters.
- PostgreSQL compute, https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/concepts-compute: Burstable "Not recommended for production workloads"; storage from 32 GiB.
- PostgreSQL backup, https://learn.microsoft.com/en-us/azure/postgresql/flexible-server/concepts-backup-restore: "up to 100 percent of your provisioned server storage as backup storage at no extra cost".
- App Service, https://learn.microsoft.com/en-us/azure/app-service/configure-common: Web sockets setting; Always On.
- Key Vault references, https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references: system-assigned identity, "Key Vault Secrets User".
- Container Apps ingress, https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview: "Support for WebSocket"; "Request time out is 240 seconds".
- Container Apps billing, https://learn.microsoft.com/en-us/azure/container-apps/billing: free grant and scale to zero.
- App Service limits, https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits:
  - Always On is available on Basic and above.
  - "Linux apps are limited 5 concurrent WebSocket connections on Free SKU and ~50k concurrent WebSocket connections per instance on all other SKUs".
  - Free has 60 CPU minutes a day.
- Functions hosting, https://learn.microsoft.com/en-us/azure/azure-functions/functions-scale and https://learn.microsoft.com/en-us/azure/azure-functions/flex-consumption-plan: no WebSocket support stated.

**Azure for Students and the External ID tenant:**
- Azure for Students, https://learn.microsoft.com/en-us/azure/education-hub/about-azure-for-students: "$100 in Azure credits ... This credit is valid for one year."
- Offer terms, https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p: "If you exhaust your available credits, your Azure subscription will be disabled." The terms add that a subscription "inactive for more than 90 days" may have compute resources removed.
- Student page, https://azure.microsoft.com/en-us/free/students/: "750 hours of Flexible Server: Burstable B1MS Instance" for 12 months, for new customers. No allowed-region list on any Microsoft page read. The five-region limit comes from Lewis's blade-viewer `infra/provision.sh`.
- External tenant prerequisites, https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-create-external-tenant-portal: "An Azure subscription"; "at least the Tenant Creator role scoped to the subscription or to a resource group within the subscription".
- Default user permissions, https://learn.microsoft.com/en-us/entra/fundamentals/users-default-permissions: "Restrict non-admin users from creating tenants".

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
