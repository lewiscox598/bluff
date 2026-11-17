// Pricing page, from design/mockups/05-pricing.html. The price is a launch item and the cap is the approved
// one, both from lib/launch.js. data-draft marks values and wording that are not settled: "pricing" until
// Lewis sets the price, "legal" for his sign-off.
import { GettingStartedSteps, SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { CAP, PRICE_PLACEHOLDER } from '../../lib/launch.js';
import { MarginQuote } from '../../lib/margin-quote.jsx';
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
        <div className="wrap intro with-margin">
          <h1>One plan, with a monthly usage cap</h1>
          {/* LAUNCH: remove this line once the price is set. */}
          <p className="lead" data-draft="pricing">The price on this page is a placeholder until it is set.</p>

          <div className="card plan">
            <h2>Bluff subscription</h2>
            <p className="plan__price" data-draft="pricing">{PRICE_PLACEHOLDER}</p>
            <ul className="plan__list">
              <li>Possible fallacies flagged on the tab you choose</li>
              <li>An extension for Chrome, signed in with your account</li>
              <li>Monthly usage cap: {CAP}</li>
            </ul>
            <a className="button plan__action" href="/sign-up">Create your account</a>
            <p className="plan__note">Payment is handled by Stripe.</p>
          </div>
          <MarginQuote name="pricing" />
        </div>

        <section className="wrap section" aria-labelledby="start-heading">
          <h2 id="start-heading">From account to first flag</h2>
          <GettingStartedSteps />
        </section>

        <section className="wrap section" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Questions</h2>
          <div className="faq">
            {/* Task L-04 (bluff-eval/legal-risk-research.md, item 7): what Bluff is not, and what its figures mean.
                No accuracy figure is published: none would be, without a representative evaluation on file. */}
            <details className="faq__item" open>
              <summary className="faq__question">Does Bluff check facts or detect lies?</summary>
              <p className="faq__answer">No. Bluff doesn’t check facts or detect lies. It points out where a step in an argument may be weak, with a short reason, and it can be wrong. It doesn’t say who is right.</p>
            </details>
            <details className="faq__item" open>
              <summary className="faq__question">What does the percentage beside a note mean?</summary>
              <p className="faq__answer">It is how sure Bluff’s AI model is about that one note: “Fairly sure” or “Less sure”. It is not a measure of how accurate Bluff is, and Bluff publishes no accuracy figure.</p>
            </details>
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
              {/* The cap and stopping at it: proxy/limits.js (capSeconds), DECISIONS.md 2026-11-14. */}
              <p className="faq__answer">Transcription and analysis have a running cost, so each account can listen for up to {CAP}. Listening stops when you reach the cap. Only the price is still to be set.</p>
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
