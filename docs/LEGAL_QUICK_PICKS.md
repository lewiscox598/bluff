# Legal quick picks (for Lewis to approve in one go)

**Status: ready-to-apply wording, not applied.** These replace 9 of the "For Lewis to decide" blocks on the site's privacy and terms pages. They follow the recommendations of the legal research (orchestrator, night of 16 to 17 November 2026). They are not legal advice, and the pages stay drafts until you sign them off.

**How to approve:** reply "apply the quick picks", with any changes. Claude Code then replaces each `<Draft id="...">` block named below with its text, keeps the other Draft blocks, and runs the site tests.
- Privacy keeps 6 open blocks: lawful basis, the sign-in data location, processor terms, transfers, the controller, and the Web Store statement's placement.
- Terms keeps 5: parties, price, permission, liability, law.
- The site tests still require at least 5 open blocks per page, so they pass either way.

**What these need from you first** (they appear as `[...]` in the text):
- **[contact email]:** the address people write to (rights requests, questions, notices).
- **[ICO registration number]:** after paying the ICO data protection fee (tier 1, £52 a year, per the research).

**Still for a solicitor**, not covered here: the lawful basis for other people's voices (and whether a DPIA is needed), what users must confirm about what they listen to, liability wording, the 14-day cancellation route, and governing law.

Each item: where it goes, the replacement text, and the facts it relies on.

---

## 1. Minimum age (privacy, `<Draft id="age">`)

```jsx
<section className="legal-section" aria-labelledby="age-heading">
  <h2 id="age-heading">Who can use Bluff</h2>
  <p>Bluff is for people aged 18 or over. Do not create an account if you are under 18.</p>
</section>
```

**Relies on:** nothing in the code checks age. This is a statement of who the service is for, as recommended. Sign-up does not ask for a date of birth.

## 2. Chrome Web Store "Limited Use" statement (privacy, `<Draft id="limited-use">`)

```jsx
<section className="legal-section" aria-labelledby="limited-use-heading">
  <h2 id="limited-use-heading">Chrome Web Store</h2>
  <p>The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.</p>
  <p>Bluff uses what its extension handles only to give you its flags, explanations and answers: it does not sell it, use it for advertising, or use it for anything else.</p>
</section>
```

**Relies on:**
- The first sentence is Google's sample wording, as recommended. **Check it against the Chrome Web Store program policies page on the day you submit**, because Google may change the required text.
- The second sentence matches the code: the processors are listed on the same page, and `proxy/processors.test.js` checks the list against what the code talks to.

## 3. How long Bluff keeps its records (privacy, `<Draft id="retention">`)

```jsx
<p>How long Bluff keeps each record:</p>
<ul className="legal-list">
  <li><strong>Your account, subscription, usage and consent records:</strong> until you delete your account. Deleting it removes them at once.</li>
  <li><strong>Payment event records</strong> (the ID, type and time of each message from Stripe): 90 days, then deleted.</li>
  <li><strong>Server logs</strong> (which hold no transcript, quotes, email addresses or account IDs): 30 days, then deleted.</li>
  <li><strong>After you delete your account:</strong> only your sign-in ID and when you asked, until your sign-in account is removed (see “Deleting your account”).</li>
</ul>
```

**Relies on:**
- Account, usage and consent: true today. The deletion cascade is in `006_account_deletion.sql` and `001_schema.sql`.
- **The 90 days and 30 days are not enforced yet.** The retention job designed in `docs/RETENTION.md` must ship first. Approve this wording together with that job, or the page would say something the code does not do.
- **Optional, from the research:** deleting an account some time after its subscription ends (a "grace" period). Not included; say if you want it, and how long.

## 4. Changes to this policy (privacy, `<Draft id="changes">`)

```jsx
<section className="legal-section" aria-labelledby="changes-heading">
  <h2 id="changes-heading">Changes to this policy</h2>
  <p>The date at the top of this page shows when it last changed. If a change affects what Bluff sends, to whom, or why, the extension shows its notice again and asks you to accept it before it listens.</p>
</section>
```

**Relies on:** the consent notice has a version (`proxy/consent-version.js`). A new version makes the API ask again before any audio is sent (`proxy/consent.test.js`), so "asks you to accept it again" is how the code already behaves. The page date is the `updated` value in `site/app/privacy/page.jsx`.

## 5. Removing the sign-in account (privacy, `<Draft id="sign-in-removal">`)

```jsx
<p>Bluff removes your sign-in account within one month of your request, and aims to do it within 7 days. Until then, that sign-in cannot be used to open Bluff.</p>
```

**Relies on:** the request is recorded at once (`deletion_requests`), and the sign-in is refused while it is pending (`sign_in_user`). The removal itself is by hand:
```
bash infra/db.sh deletion-requests bluff
```
then `infra/delete-signin-account.sh`. The month and 7-day figures are commitments for you to keep.

## 6. Your rights and complaints (privacy, `<Draft id="rights">`)

```jsx
<section className="legal-section" aria-labelledby="rights-heading">
  <h2 id="rights-heading">Your rights</h2>
  <p>You can ask to see, correct or delete the data Bluff holds about you, or object to how it is used, by emailing [contact email]. Bluff replies within one month.</p>
  <p>You can delete your account yourself at any time on your account page.</p>
  <p>If you are unhappy with how Bluff handles your data, you can complain to the Information Commissioner’s Office: <a className="link" href="https://ico.org.uk/make-a-complaint/">ico.org.uk/make-a-complaint</a>. Bluff is registered with the ICO, number [ICO registration number].</p>
</section>
```

**Relies on:** self-service deletion exists (`/account`, task P3-10c). The email address and ICO number are yours to supply. The ICO link is its public complaints page; check it still resolves when applying.

## 7. Availability and changes to the service (terms, `<Draft id="availability">`)

```jsx
<section className="legal-section" aria-labelledby="availability-heading">
  <h2 id="availability-heading">Availability and changes</h2>
  <p>Bluff tries to keep the service running at all times, but does not promise it will always be available or free of errors. It may be unavailable for maintenance, or when a service it depends on is down.</p>
  <p>Bluff may change or improve the service. If a change to these terms affects you, Bluff will tell you by email or in the extension before it takes effect, and the date at the top of this page will change.</p>
</section>
```

**Relies on:** a "best efforts" standard, as recommended; no uptime figure is promised. Telling users by email needs an address to write to. Bluff's database holds none, and Microsoft's sign-in service holds it, so "in the extension" (a notice in the panel) is the practical route today. **Decide whether to keep "by email".**

## 8. Acceptable use (terms, `<Draft id="acceptable-use">`)

```jsx
<p>When you use Bluff, you agree not to:</p>
<ul className="legal-list">
  <li>try to get around the listening limits, the one-session-per-account rule or any other limit;</li>
  <li>share your account, or let other people use it;</li>
  <li>copy, take apart or reverse engineer the extension or the service, except where the law allows it;</li>
  <li>use Bluff to record or analyse anything you are not allowed to, or in any way that breaks the law.</li>
</ul>
<p>If you do, Bluff may suspend or end your account (see “Ending the agreement”).</p>
```

**Relies on:** the limits exist in code: the monthly cap, one session per account, the session length (`proxy/limits.js`, `proxy/api.js`). The wording on recording others sits next to the open "permission to analyse" block, which stays for the solicitor.

## 9. Ending the agreement (terms, `<Draft id="ending">`)

```jsx
<section className="legal-section" aria-labelledby="ending-heading">
  <h2 id="ending-heading">Ending the agreement</h2>
  <p>You can cancel your subscription at any time on your account page. You keep access until the end of the period you have paid for, and you are not charged again.</p>
  <p>You can also delete your account at any time; this cancels any subscription straight away and removes Bluff’s records of you, as the privacy policy describes.</p>
  <p>Bluff may end your account if you break these terms. It may also end the service, or your account for another reason, by giving you 30 days’ notice, and it then refunds any part of a period you have paid for but cannot use.</p>
</section>
```

**Relies on:**
- **Cancel:** through Stripe's customer portal (`/account`). Stripe's portal cancels at the period end by default; check the portal's cancellation setting matches "keep access until the end of the period".
- **Delete:** cancels at once (`site/lib/deletion.js`).
- **The pro-rata refund on 30 days' notice:** a commitment; there is no code for it yet. You would refund through the Stripe dashboard.

---

All wording is in British English, with no em dashes, and avoids promising anything the code does not do. The two exceptions are item 3 (retention, which needs the job in `docs/RETENTION.md`) and the commitments marked as yours: the 7-day target, replies within a month, and refunds.
