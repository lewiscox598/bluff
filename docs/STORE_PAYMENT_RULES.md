# Selling Bluff on the web and using it in a phone app: the store rules (UK)

Task P4-13 in docs/PHASE4_PLAN.md. Researched on 2026-11-18 from primary sources only (Apple, Google, the CMA).
Not legal advice. **Lewis decides**; the recommendation is at the end.

The question: the subscription is sold on bluff's website (Stripe). May a phone app let a subscriber sign in and
use it, without the store's own payment system, and what may the app say about the website?

## Apple (App Store, UK storefront)

Source: App Review Guidelines, "Last Updated: October 16, 2026",
https://developer.apple.com/app-store/review/guidelines/ (section 3.1, read from the page itself).

1. **The default is in-app purchase.** 3.1.1: "If you want to unlock features or functionality within your app,
   (by way of example: subscriptions, ...), you must use in-app purchase." Licence keys and similar
   "own mechanisms" to unlock are not allowed.
2. **The exceptions do not fit Bluff:**
   - 3.1.3(a) "Reader" apps are only for "magazines, newspapers, books, audio, music, and video". Apple's
     reader-apps page says apps where such media is not the primary function "are not eligible"
     (https://developer.apple.com/support/reader-apps/). So the External Link Account Entitlement is not
     open to Bluff.
   - 3.1.3(f) Free Stand-alone Apps covers only a companion "to a paid web-based tool for VoIP, Cloud Storage,
     Email Services, or Web Hosting". Bluff is none of these; the list reads as closed.
   - 3.1.3(c) Enterprise Services is for sales to organisations only; "Consumer, single user, or family sales
     must use in-app purchase."
3. **Web subscribers can use the app if the app also sells it.** 3.1.3(b) Multiplatform Services: users may
   access subscriptions "acquired ... on ... your web site ... provided those items are also available as
   in-app purchases within the app." So sign-in for web subscribers is fine, as long as an in-app purchase
   of the same subscription exists beside it.
4. **What the app may say.** 3.1.3: apps "cannot, within the app, encourage users to use a purchasing method
   other than in-app purchase, except for apps on the United States storefront" and the entitlements.
   3.1.1(a): outside the US and the entitlement storefronts, "apps and their metadata may not include
   buttons, external links, or other calls to action that direct customers to purchasing mechanisms other
   than in-app purchase." The External Purchase Link entitlements are for specific storefronts (Apple's pages
   show the EU, the Netherlands for dating apps and South Korea); **no Apple page found names the UK** (a
   negative finding, worth rechecking before submission). Outside the app, by email and on the website,
   Bluff may say what it likes ("Developers can send communications outside of the app").
5. **Commission.** App Store Small Business Program: 15% on in-app purchases for developers new to the store
   or under 1 million USD proceeds a year
   (https://developer.apple.com/app-store/small-business-program/). The standard rate otherwise.

## Google (Play, UK)

Sources: Payments policy, https://support.google.com/googleplay/android-developer/answer/9858738; the policy
FAQ, https://support.google.com/googleplay/android-developer/answer/10281818; billing choice,
https://support.google.com/googleplay/android-developer/answer/17161464; fees,
https://support.google.com/googleplay/android-developer/answer/16954621.

1. **Selling in the app needs Play billing** (or an enrolled programme): apps "requiring or accepting payment
   for access to in-app features or services", including subscription and cloud software services, "must
   use Google Play's billing system ... unless Section 3, 8, or 9 applies."
2. **Sign-in only is allowed.** The FAQ: "Google Play allows any app to be consumption-only, even if it is
   part of a paid service ... a user could log in when the app opens and access content paid for somewhere
   else." Consumption-only means nothing at all can be bought in the app.
3. **What the app may say.** No links or buttons to buying elsewhere. It may link to "administrative
   information – like an account management page, privacy policy or to a Help Centre" if that page does not
   lead on to payment. A consumption-only app may also mention buying "without direct links", e.g. Google's
   own examples "Go to our website to upgrade your subscription". Outside the app, anything.
4. **UK programmes (since 30 June 2026).** The billing choice programme allows alternative billing or
   external web links in the UK, alongside Play billing, after enrolment. Fees as extracted from Google's
   table: about 10% on auto-renewing subscriptions either way (plus a 5% billing fee when Play's own billing
   is used). Requires the billing choice APIs and reporting each transaction within 24 hours. Recheck the
   table before budgeting; Google says more programme detail is coming. The "external offers" programme is
   EEA only.

## The CMA (UK competition regulator)

The CMA proposed "steering" conduct requirements for Apple and Google on 30 June 2026 (consultation closed 28
July; responses published 14 August). Their aim is to "allow developers to 'steer' users out of the app,
including to complete transactions on fair and reasonable terms". **As of the case pages last updated 5
November 2026, nothing is final**: no decision, fee level or start date
(https://www.gov.uk/cma-cases/sms-investigation-into-apples-mobile-platform,
https://www.gov.uk/cma-cases/sms-investigation-into-googles-mobile-platform). If imposed, Apple's UK link
ban in point 4 above could change. Recheck before building iOS payments.

## What this means for Bluff

| | Sign-in only, no store payment | Store payment beside the web |
|---|---|---|
| **Android** | Allowed (consumption-only). No buy links; plain text such as "Manage your plan on bluff's website" is allowed. 0% to Google. | Play billing or billing choice, about 10-15% on subscriptions; more code (billing APIs, reporting). |
| **iPhone** | Not allowed for a consumer subscription (3.1.1; no exception fits). | Required (3.1.3(b)): an in-app purchase of the same plan, 15% under the Small Business Program; web subscribers can still sign in. The app may not mention or link to the website's prices. |

Both stores: no prices, "cheaper on the web" wording or sign-up links for paid plans in the app or its store
listing; the account and privacy pages may be linked on Android if they do not lead to payment. A free tier
(the free hour in docs/FREE_TRIAL.md) is not a purchase and may be used in both apps.

## Recommendation (for Lewis to decide)

1. **Android first, sign-in only.** Consumption-only, no store payment, no buy links, so no fee and no billing
   code. The app says only "Sign in with your Bluff account"; the free hour works as on the web.
2. **iPhone: wait, and use the web app meanwhile.** Building in-app purchase now means a second billing system
   (Stripe and Apple) and 15% on iPhone sales, while the CMA may change the UK link rules soon. Until then,
   iPhone users could use /listen's microphone option in Safari (not yet tested on an iPhone; Safari cannot
   share tab audio). When iOS ships, add an in-app purchase beside
   the web plan (3.1.3(b)), priced to absorb the 15%, unless the CMA decision allows a link out by then.
3. **Recheck before each store submission**: Apple's 3.1 text and any UK entitlement, Google's billing choice
   fees, and the CMA decision.
