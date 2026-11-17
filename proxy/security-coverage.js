// Which tests cover each item of the plan's security table (docs/PHASE3_PLAN.md, "How it is tested"; task
// P3-12s). Each check from that column is listed with its tests ('file: exact test title') and a status:
//   covered  the tests do what the plan says
//   partial  some of it is tested; the note says what is not
//   gap      no test yet; the note proposes one
//   manual   done by a person (Lewis or the orchestrator), not by a test
// security-coverage.test.js fails if a named test does not exist, so this list cannot drift from the tests.
// infra/security-pass.sh prints it as the report.

export const ITEMS = [
  {
    item: 1, name: 'SQL injection',
    checks: [
      { check: 'a code check fails the run if a query is built from strings', status: 'covered', tests: [
        'proxy/sql-safety.test.js: the checker catches built SQL and allows parameterised queries',
        'proxy/sql-safety.test.js: no Bluff code builds SQL from strings',
      ] },
      { check: 'every route gets injection strings in every field: 400 or the normal result, no other rows', status: 'covered', tests: [
        'proxy/db/injection.live.js: the API refuses injection strings in every field of the first message, and in every later message',
        'proxy/db/injection.live.js: the billing routes refuse injection strings in the header, origin and query, and the webhook in its signature',
        'proxy/db/injection.live.js: every database function the API and site call keeps injection strings as data or refuses them by type',
        'proxy/db/injection.live.js: afterwards every table exists, the throwaway user is intact, and no subscription changed',
        'proxy/db/signin.live.js: a malformed subject is refused, and bluff_app still sees only its own user',
      ], note: 'Live, against bluff_test. The site routes read no field that reaches SQL other than through these functions (userFor, subscriptionOf, deleteAccountRow), which the sweep calls directly.' },
    ],
  },
  {
    item: 2, name: 'Row-level security',
    checks: [
      { check: 'SQL test: user A cannot read, change or delete B; no user set means no rows', status: 'covered', tests: [
        "proxy/db/rls.live.js: bluff_app as user A sees only A: B's rows cannot be read, changed, deleted or written for B",
        'proxy/db/rls.live.js: bluff_app with no user set sees no rows in any table, and cannot touch stripe_events',
        'proxy/db/rls.live.js: bluff_app cannot entitle its own user, or erase, lower or move its own usage (tasks P3-06b and P3-06c)',
        'proxy/db/rls.live.js: bluff_billing can only read, insert and update subscriptions and insert each Stripe event once',
        "proxy/db/consent.live.js: A cannot read B's consent, or record one for B",
        "proxy/db/usage.live.js: usage writes obey row-level security: A cannot add to B's row, or create one for B",
        'proxy/db/deletion.live.js: only the signed-in user can delete their own account, and never the test user',
      ] },
      { check: 'schema test: fails if any table lacks RLS or FORCE', status: 'covered', tests: [
        'proxy/db/rls.live.js: schema: RLS enabled and forced everywhere, no app role owns a table or bypasses RLS, and bluff_app has only its planned grants',
      ] },
      { check: 'route test: every site and API route, from a list kept by the router and checked for completeness, gives A nothing of B', status: 'covered', tests: [
        'proxy/routes.test.js: the API handles exactly the listed paths and message types, and none reads a user from the client',
        'proxy/routes.test.js: the site has exactly the listed pages and routes, and none reads a user from its input',
        'proxy/routes.test.js: the checker itself catches a route that reads a user from its input',
      ], note: 'The lists are proxy/routes.js and site/lib/routes.js. No route takes a user ID as input: each acts for the user its own token, pass or session names, so "A asks for B" has no input to carry B. The test proves that from the code, rather than calling each route as A with B\'s IDs.' },
    ],
  },
  {
    item: 3, name: 'Payments',
    checks: [
      { check: 'bad or missing signature gets 400 and nothing changes; a duplicate gives one change', status: 'covered', tests: [
        'proxy/billing.test.js: the webhook refuses a missing or bad signature, and a replayed event is processed once',
        'proxy/db/billing.live.js: checkout links a new subscription row as billing; replaying the event changes nothing',
      ] },
      { check: 'order: an out-of-order cancellation then update ends cancelled', status: 'covered', tests: [
        "proxy/billing.test.js: Stripe's current subscription decides, so a late or out-of-order event cannot re-entitle",
        'proxy/db/billing.live.js: subscription events update by subscription ID; cancelling ends entitlement',
      ] },
      { check: 'no webhook: visiting the success URL grants nothing; a forged client status is ignored', status: 'partial', tests: [
        'proxy/billing.test.js: events that must not change anything: a bad client_reference_id, live mode, other types, unknown statuses',
        'proxy/db/billing.live.js: checkout for a user that does not exist, or with another user\'s customer, is recorded and ignored; bluff_app still cannot write subscriptions',
        'site/test/billing.test.js: checkout is for the signed-in user: their ID as client_reference_id, their customer if they have one',
      ], note: 'By design no route accepts a status from the client and the success URLs (/billing/done, /account?subscribed=1) only render, but no test visits them and then checks entitlement is unchanged. Proposal: add that to api.live.js.' },
      { check: 'checkout and the portal are for the signed-in user only', status: 'covered', tests: [
        'site/test/billing.test.js: checkout is refused to a live subscription, and without a price or Stripe; the portal needs a customer',
        "site/test/sign-in.test.js: every POST needs this site's origin and the session's CSRF token",
      ] },
    ],
  },
  {
    item: 4, name: 'Secrets and keys',
    checks: [
      { check: 'secret scan over the packed extension zip, counts only, 0', status: 'covered', tests: [
        'proxy/package-extension.test.js: the packed zip passes every check, and only the test pass is open (until the launch gate)',
        'proxy/package-extension.test.js: each check catches what it is for, and the secret scan reports counts only',
      ] },
      { check: 'secret scan over the repo, counts only, 0', status: 'covered', tests: [], note: 'Run by infra/security-pass.sh (git-tracked and untracked files, .env excluded), not a node test.' },
      { check: 'the API refuses to start if a secret is missing', status: 'covered', tests: [
        'proxy/startup.test.js: each missing secret or database setting stops the API at start, naming it and no value',
        'proxy/session-logging.test.js: debug transcript logging is local only: it logs text, and production refuses to start with it',
      ] },
      { check: 'secrets never reach logs or the command line', status: 'covered', tests: [
        'proxy/billing.test.js: billing logs hold event IDs, types and outcomes only: no pass, key, secret, signature or URL',
        'proxy/extension-rules.test.js: the test pass is never logged, and the options page never shows a saved pass',
        'proxy/site-scripts.test.js: no secret is made or shown, the key cannot be exported, and every call has its Learn page',
        'proxy/deploy-site.test.js: no secret value is read or set, and every az argument is one az knows',
        'proxy/token.test.js: a signed-in user listens as themselves; refusals use 4401 and 4403; nothing about the token is logged',
        'site/test/auth.test.js: the token exchange is logged as ok or failed with its error code, and never with a token (task P3-15)',
      ] },
      { check: 'rotation rehearsed once with the Stripe test key, from a runbook in docs/', status: 'manual', tests: [],
        note: 'docs/ROTATION.md covers every secret, with the existing scripts. The orchestrator rehearses section 1 (Stripe test key). No script makes a new version of a generated secret (DB role passwords, session key), so the runbook gives one piped az command for each; the site signing certificate cannot be rotated with the current scripts (a rotation script is proposed there).' },
    ],
  },
  {
    item: 5, name: 'Web basics',
    checks: [
      { check: 'a CSRF POST without the token gets 403', status: 'covered', tests: [
        "site/test/session.test.js: a POST needs this site's origin and the session's own CSRF token",
        "site/test/sign-in.test.js: every POST needs this site's origin and the session's CSRF token",
      ] },
      { check: 'a foreign-origin preflight and websocket upgrade are refused', status: 'covered', tests: [
        'proxy/api.test.js: every refusal closes before any session starts',
        'proxy/billing.test.js: the billing routes refuse without the right pass, from another origin, or too often; with it they return only a Stripe URL',
      ] },
      { check: 'the 429 arrives after the limit', status: 'covered', tests: [
        'proxy/api.test.js: repeated wrong passes are rate-limited per address, and no configured pass refuses everything',
        'proxy/api.test.js: the default limit is 5 wrong passes in 10 minutes, and an address is forgotten 10 minutes after its last',
        'proxy/review.test.js: one request at a time per connection, and an hourly ceiling of model calls per account',
        'site/test/rate-limit.test.js: each limited route answers 429 after its limit per address, and per signed-in user',
        'site/test/rate-limit.test.js: the address is the rightmost forwarded entry, without its port, and only when trusted',
      ] },
      { check: 'the headers are present on every page', status: 'covered', tests: [
        'site/test/site.test.js: every response carries the security headers, including the 404 page and static files',
        "site/test/site.test.js: every script carries this response's nonce, and the nonce is new for each response",
      ] },
      { check: 'npm audit reports no high or critical issues', status: 'covered', tests: [], note: 'Run by infra/security-pass.sh for proxy/ and site/ (it asks the npm registry, so it needs the network).' },
      { check: 'every route rejects oversized or malformed input', status: 'covered', tests: [
        'proxy/api.test.js: a valid pass with a subscription streams; bad or unknown messages after it are refused',
        'proxy/review.test.js: a review connection is refused without entitlement or consent, and for anything but valid requests',
        'proxy/token.test.js: only a token from the tenant, for the API, version 2 with audio.stream, is accepted',
        'proxy/db/injection.live.js: the API refuses injection strings in every field of the first message, and in every later message',
        "site/test/sign-in.test.js: every POST needs this site's origin and the session's CSRF token",
      ], note: 'The websocket checks size (16 KiB, 1009), type and shape; the delete route needs its exact body (400 otherwise); the other site routes read no body.' },
    ],
  },
  {
    item: 6, name: 'Extension',
    checks: [
      { check: 'the permission list exactly, and the CSP string', status: 'covered', tests: [
        'proxy/extension-rules.test.js: the manifest asks for exactly the planned permissions and no host access',
        'proxy/extension-rules.test.js: the published build talks only to the hosted API, and the local address lives only in dev/ and the dev CSP',
        'proxy/extension-panel.test.js: the manifest adds only sidePanel, has no popup, no default panel and no host access or declared scripts',
      ] },
      { check: 'a code scan finds no eval, new Function, innerHTML with data or remote script', status: 'covered', tests: [
        'proxy/package-extension.test.js: no published extension script or site client script can run text as code or write raw HTML',
      ] },
      { check: 'each permission has a Web Store justification', status: 'covered', tests: [
        'proxy/web-store-listing.test.js: the listing draft justifies every published permission, and only those',
      ] },
      { check: 'the published build has no test pass, options page or sign-in test page', status: 'partial', tests: [
        'proxy/package-extension.test.js: the packed zip passes every check, and only the test pass is open (until the launch gate)',
      ], note: 'dev/ and the sign-in test page are left out. The test pass code (8 files) and the options page are still in: a launch-gate item, and removing them is a code change (ask first). package-extension.js --launch fails until it is done.' },
      { check: 'the packed build is loaded in the test browser and connecting anywhere but the API is blocked', status: 'covered', tests: [],
        note: 'site/scripts/extension-csp.js, run by infra/security-pass.sh (a browser run, not a node test). It loads the unpacked zip in a silent Chrome for Testing (headless, --mute-audio, pmset watchdog). From options.html it tries 4 unlisted targets (another host, another websocket host, the local API over http and ws), which must each raise a connect-src violation, and the API and tenant, which must not. eval must be refused. Mutation-checked: allowing example.com in connect-src makes it fail.' },
    ],
  },
  {
    item: 7, name: 'Privacy and UK GDPR',
    checks: [
      { check: 'retention: a full session leaves no transcript words in logs or the database', status: 'covered', tests: [
        'proxy/session-logging.test.js: with transcript logging off, no log line holds spoken or quoted words, yet flags still reach the extension',
        'proxy/review.test.js: no quote, context, reason, question or answer text reaches the log on any review path',
        'proxy/migrate.test.js: no table has a column that could hold audio, transcript or quote text (security item 7, retention)',
      ] },
      { check: 'consent: capture cannot start before consent is recorded', status: 'covered', tests: [
        'proxy/consent.test.js: without recorded consent nothing opens: audio, a wrong version, no answer in time and a failed write all close',
        'proxy/extension-consent.test.js: the offscreen document streams only on recorded consent, and sends consent only after "I understand"',
        'proxy/db/consent.live.js: consent is recorded as bluff_app under row-level security, and a repeat keeps the first time',
      ] },
      { check: "deletion: the user's rows are gone, Stripe is cancelled (test mode), and a deleted user's token is refused", status: 'partial', tests: [
        'proxy/db/deletion.live.js: deletion removes the user, subscription, usage and consents; sign-in is then refused; a late webhook changes nothing',
        'site/test/deletion.test.js: a live subscription is cancelled at Stripe first, then the account is deleted; the log says only "account deleted"',
        'site/test/deletion.test.js: if the cancel fails, or billing is off with a live subscription, nothing is deleted',
        'proxy/token.test.js: a deleted account\'s still-valid token is refused with 4403 "account deleted", and no user is made (task P3-10c)',
      ], note: 'Stripe is cancelled through a stand-in only; the real test-mode cancel is in Lewis\'s end-to-end check (manual).' },
      { check: "processor list: checked against the code's actual outbound hosts", status: 'covered', tests: [
        'proxy/processors.test.js: every host the code names, and every dependency that sends data, is a listed processor or sends nothing',
        'site/test/site.test.js: the privacy and terms drafts show every open legal point, and the processor list names each processor',
      ] },
    ],
  },
  {
    item: 8, name: 'Abuse and cost',
    checks: [
      { check: 'a user at the cap is refused; one crossing it is closed within 60 s', status: 'covered', tests: [
        'proxy/limits.test.js: before Scribe opens: at the cap, a second socket for the account, and the 16th session are refused',
        'proxy/limits.test.js: while listening: the cap, a lapsed subscription, a failed check and the session length each close it in time',
      ] },
      { check: 'a second socket on the same account, and the 16th concurrent session, are refused', status: 'covered', tests: [
        'proxy/limits.test.js: before Scribe opens: at the cap, a second socket for the account, and the 16th session are refused',
        'proxy/token.test.js: a signed-in user listens as themselves; refusals use 4401 and 4403; nothing about the token is logged',
      ] },
      { check: 'usage survives an API restart', status: 'covered', tests: [
        'proxy/db/usage.live.js: usage adds up and survives an API restart',
      ] },
      { check: 'spend limits set in the Anthropic and ElevenLabs consoles', status: 'manual', tests: [], note: 'Lewis, in each console.' },
    ],
  },
];

// The live tests, run by the orchestrator against bluff_test (bash infra/db.sh test bluff_test).
export const LIVE = 'bash infra/db.sh test bluff_test';
