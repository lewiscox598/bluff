// The account page (task P3-09b), from design/mockups/07-account.html. Signed-in users only: the session
// cookie holds just the user's ID, so the page says "You are signed in" rather than an email address.
// The plan's status comes from the subscriptions row, read as this user under row-level security.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { CAP, PRICE_PLACEHOLDER } from '../../lib/launch.js';
import { planLines, planSummary } from '../../lib/billing.js';
import { currentUser, sessionKey, siteOrigin, stripeClient, subscriptionOf } from '../../lib/server.js';
import { SESSION_COOKIE, csrfToken } from '../../lib/session.js';
import { BillingButton, PortalButton } from './portal-button.jsx';
import { DeleteAccount } from './delete-account.jsx';
import { CHECKLIST } from './checklist.js';
import '../../lib/forms.css';
import './account.css';

export const metadata = { title: 'Your account | Bluff' };

// A subscription in one of these states is live: no second Checkout (lib/billing.js refuses it too).
const LIVE = ['active', 'trialing', 'past_due'];

const STATUS = {
  none: 'No subscription yet', active: 'Active', trialing: 'Trial', past_due: 'Payment overdue', canceled: 'Cancelled',
  unpaid: 'Unpaid', incomplete: 'Payment not finished', incomplete_expired: 'Payment not finished', paused: 'Paused',
};

export default async function Page() {
  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value;
  const uid = currentUser(cookieValue);
  if (!uid) redirect(`${siteOrigin()}/log-in`); // absolute on BLUFF_SITE_URL, never the request's internal host
  const subscription = await subscriptionOf(uid);
  const csrf = csrfToken(cookieValue, sessionKey());
  const plan = planLines(await planSummary(subscription, { stripe: await stripeClient() }));
  const newcomer = !LIVE.includes(subscription?.status);
  return (
    <>
      <SiteHeader signedIn csrf={csrf} current="/account" />
      <main id="main" className="wrap page-title">
        <h1>Your account</h1>
        <p className="lead">You are signed in.</p>
        <div className="stack">
          {/* Task P4-05: the first steps after sign-up, open until the plan is live. The site can't see the
              extension, so nothing is ticked off; each step says how to tell it is done. */}
          <details className="card checklist" open={newcomer}>
            <summary className="checklist__title"><h2>Getting started</h2></summary>
            <ol className="checklist__steps">
              {CHECKLIST.map(({ title, text, href, link }) => (
                <li key={title}><strong>{title}.</strong> {text}{href && <> <a className="link" href={href}>{link}</a></>}</li>
              ))}
            </ol>
          </details>

          <section className="card" aria-labelledby="plan-heading">
            <h2 id="plan-heading">Your plan</h2>
            <dl className="details">
              <div><dt>Plan</dt><dd>Bluff subscription</dd></div>
              <div><dt>Status</dt><dd className="status"><span className="status__marker"></span>{STATUS[subscription?.status] ?? 'Unknown'}</dd></div>
              {plan.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              <div><dt>Price</dt><dd data-draft="pricing">{PRICE_PLACEHOLDER}</dd></div>
              <div><dt>Monthly usage cap</dt><dd>{CAP}</dd></div>
            </dl>
            <p className="card__note">Your status comes from our records of your payments through Stripe.</p>
            {!LIVE.includes(subscription?.status) && (
              <div className="actions">
                <BillingButton csrf={csrf} kind="checkout" primary>Subscribe</BillingButton>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="billing-heading">
            <h2 id="billing-heading">Invoices, payment and cancellation</h2>
            <p className="card__note">Your invoices and receipts, your payment method, and cancelling are all on a portal hosted by Stripe. This button takes you there.</p>
            <div className="actions">
              {subscription?.stripe_customer_id
                ? <PortalButton csrf={csrf}>See invoices, change payment or cancel</PortalButton>
                : <p className="card__note">Once you subscribe, you can change or cancel here.</p>}
            </div>
          </section>

          <section className="card" aria-labelledby="extension-heading">
            <h2 id="extension-heading">The extension</h2>
            <p className="card__note">Bluff runs as an extension for Chrome on a computer.</p>
            <p><a className="link" href="/install">How to install the extension</a></p>
          </section>

          <section className="separate" aria-labelledby="data-heading">
            <h2 id="data-heading">Your data</h2>
            <p className="card__note">Deleting your account cancels any subscription at once and removes everything Bluff holds about you.</p>
            <DeleteAccount csrf={csrf} />
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
