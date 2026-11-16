// Pricing page, from design/mockups/05-pricing.html. The price and cap are launch items (lib/launch.js).
// data-draft marks values and wording that are not settled: "pricing" until Lewis sets them, "legal" for his
// sign-off.
import { GettingStartedSteps, SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { CAP_PLACEHOLDER, PRICE_PLACEHOLDER } from '../../lib/launch.js';
import './pricing.css';

export const metadata = {
  title: 'Bluff pricing',
  description: 'One Bluff plan with a monthly usage cap.',
};

export default function Pricing() {
  return (
    <>
      <SiteHeader current="/pricing" />
      <main id="main">
        <div className="wrap intro">
          <h1>One plan, with a monthly usage cap</h1>
          {/* LAUNCH: remove this line once the price and cap are set. */}
          <p className="lead" data-draft="pricing">The price and the cap on this page are placeholders until they are set.</p>

          <div className="card plan">
            <h2>Bluff subscription</h2>
            <p className="plan__price" data-draft="pricing">{PRICE_PLACEHOLDER}</p>
            <ul className="plan__list">
              <li>Possible fallacies flagged on the tab you choose</li>
              <li>An extension for Chrome, signed in with your account</li>
              <li data-draft="pricing">{CAP_PLACEHOLDER}</li>
            </ul>
            <a className="button plan__action" href="/sign-up">Create your account</a>
            <p className="plan__note">Payment is handled by Stripe.</p>
          </div>
        </div>

        <section className="wrap section" aria-labelledby="start-heading">
          <h2 id="start-heading">From account to first flag</h2>
          <GettingStartedSteps />
        </section>

        <section className="wrap section" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Questions</h2>
          <div className="faq">
            <details className="faq__item" open>
              <summary className="faq__question">What do I need?</summary>
              <p className="faq__answer">An account, a subscription, and Chrome on a computer. You install the extension from the Chrome Web Store and sign in to it with the same account.</p>
            </details>
            <details className="faq__item" open>
              <summary className="faq__question">Who handles payment?</summary>
              <p className="faq__answer">Stripe. You pay on a page hosted by Stripe.</p>
            </details>
            <details className="faq__item" open>
              <summary className="faq__question">How do I change my payment method or cancel?</summary>
              <p className="faq__answer">From your account page, which takes you to a customer portal hosted by Stripe.</p>
            </details>
            <details className="faq__item" open>
              <summary className="faq__question">Why is there a usage cap?</summary>
              <p className="faq__answer" data-draft="pricing">Transcription and analysis have a running cost, so each account has a monthly cap. The amount, and what happens when you reach it, are not settled yet.</p>
            </details>
            <details className="faq__item" open>
              <summary className="faq__question">What happens to the audio?</summary>
              <p className="faq__answer" data-draft="legal">While Bluff is listening, audio from the tab you chose is sent for transcription and analysis. Who processes it, and how long anything is kept, will be set out in the <a className="link" href="/privacy">privacy policy</a>.</p>
            </details>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
