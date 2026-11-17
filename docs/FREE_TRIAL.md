# L-05: the free trial takes no card and never converts (design note)

Task L-05, from bluff-eval/legal-risk-research.md item 6 (subscription and cancellation law). This note is the
design only: pricing and tiers come later, after the competitor analysis. Decisions for Lewis are marked
**Lewis**; the item for the solicitor is marked **Solicitor**.

## Confirmed today (2026-11-17)

- **There is no trial in the code.** Checkout (`site/lib/billing.js`) creates a plain subscription: no
  `subscription_data.trial_period_days`, no `payment_method_collection`, nothing that converts. The status
  `trialing` is only recognised (`LIVE` in `site/lib/billing.js` and `site/app/account/page.jsx`), never
  created.
- **Entitlement comes only from a live subscription.** `isEntitled` (`proxy/db/connect.js`) reads the
  subscription row's status. Without one, the API refuses with 4402 "no active subscription".
- **So nothing converts today**, and no card is taken before someone chooses to subscribe.

## The design: one free hour, no card, no conversion

1. **What the trial is.** One free hour of listening for an account that has never had a subscription. No
   card, no Stripe call, no plan chosen. When the hour is used, Bluff stops and says so; nothing is charged and
   nothing renews.
2. **How it is counted, with no database change.** The `usage` table already counts seconds per user per
   period. The trial allowance is the sum of a user's usage rows across all periods, so it is lifetime, not
   monthly. It applies only while the user has no `subscriptions` row at all, so cancelling a subscription
   never brings the trial back.
3. **Where it is enforced.** The API's entitlement check (`standing` in `proxy/api.js`) gains one more case:
   no subscription row and lifetime usage under 3,600 seconds means entitled, with the cap set to what is left
   of the hour. The minute-by-minute check that already stops a session at the monthly cap stops it at the end
   of the free hour the same way. This is an API change, so it is built only after Lewis approves this note.
4. **When the hour is used.** A new refusal, for example 4402 with the reason "free hour used": the panel says
   "Your free hour is used. Choose a plan on your account page to keep listening." with a link to the account
   page. Never a pre-ticked plan and never a card form in the extension.
5. **Choosing a plan.** Checkout as today: a subscription that starts when the person pays, with no trial
   period, so Stripe never converts anything. Practice time (P4-21) counts towards the same free hour.

## What this avoids, and what is still needed

- **Avoided:** the DMCC "concessionary period" duties (a reminder before a free period converts), ROSCA's
  trial disclosures and California's trial rules, because nothing converts. Cancellation stays one click in
  Stripe's portal.
- **Still needed, separately:**
  - **The CCR express request at checkout.** The Consumer Contracts Regulations 2013 need the person's
    express request to start the service within the 14-day cancellation period, and their acknowledgement that
    they lose the right to cancel once the service is fully used. Checkout can carry this through Stripe's
    consent collection or a required tick-box on the account page before Checkout opens. **Lewis** (wording)
    and **Solicitor**.
  - **DMCC renewal reminders from 1 January 2027** for paid subscriptions (about every 6 months, and before
    annual renewals). They need Bluff to hold an email address, which today only the sign-in service holds.
    **Lewis:** let Bluff store the email for these notices (a privacy-page change), or rely on Stripe's
    customer emails if the solicitor agrees they meet the duty.
  - **Who is the "trader"** for each DMCC duty, Bluff or Stripe: **Solicitor**.

## Abuse

One free hour per account. A person could make new accounts for more free hours; each costs Bluff about
£0.43. **Lewis:** accept that at launch (recommended, and watch the numbers), or limit trials later (for
example one per payment card, which would mean taking a card, so not now).

## Checks, when it is built

- A test that no Checkout session has a trial period or converts (the request parameters).
- API tests: entitled for the free hour with no subscription; refused with "free hour used" after it; never
  entitled again after a cancelled subscription; practice counted towards it.
- Panel and account-page tests for the "free hour used" wording, by keyboard.
- The privacy and terms pages describe the free hour.

## Decisions for Lewis

1. One free hour, no card, no conversion (recommended), as above.
2. The CCR express-request wording at checkout.
3. Bluff storing the email for renewal notices from 2027, or Stripe's emails.
4. Accept repeat-account abuse at launch (recommended).
