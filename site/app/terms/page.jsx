// Terms, drafted for Lewis (plan task 10, P3-10a). Every factual statement has a source comment (file:line)
// beside it; contract terms are legal judgements and are in <Draft> blocks (data-draft="legal").
// "plan" means docs/PHASE3_PLAN.md.
import { Draft, LegalPage } from '../../lib/legal.jsx';

export const metadata = { title: 'Terms | Bluff' };

export default function Terms() {
  return (
    <LegalPage title="Terms" current="/terms" updated="16 November 2026">
      <Draft id="parties" title="who the agreement is with">
        {/* src: DECISIONS.md:15 (Managed Payments open for launch) */}
        <p>The name and address of the business that offers Bluff, and so who you have an agreement with. This also depends on whether Stripe Managed Payments stays on, which makes Stripe the seller of record; that is an open launch decision.</p>
      </Draft>

      <section className="legal-section" aria-labelledby="what-heading">
        <h2 id="what-heading">What Bluff is</h2>
        {/* src: site/app/page.jsx:27; extension/background.js:1, 118; proxy/analyser.js:19 */}
        <p>Bluff is an extension for Chrome on a computer. Once you start it on a tab, it transcribes what is said and points out possible logical fallacies, each with a short reason and a confidence figure.</p>
        {/* src: site/app/page.jsx:84-86 */}
        <p>A flag is a suggestion to think again, not a verdict. Bluff can be wrong, it does not say who is right, and it does not check whether facts are correct.</p>
        {/* src: proxy/analyser.js, proxy/review.js (Anthropic's models); task L-02 (EU AI Act Art. 50) */}
        <p>Bluff’s flags, explanations, answers, summaries and shareable cards are made by AI, and Bluff labels them as such. Card images also carry a machine-readable mark saying they were made by AI.</p>
      </section>

      <section className="legal-section" aria-labelledby="limits-heading">
        <h2 id="limits-heading">Limits</h2>
        <ul className="legal-list">
          {/* src: proxy/limits.js:7, 10; proxy/api.js:28; DECISIONS.md:40 (20-hour cap) */}
          <li>Each account can listen for up to 20 hours in each billing period, counted as seconds of audio sent for transcription. Listening stops at that limit.</li>
          {/* src: proxy/api.js:29, 92 */}
          <li>An account can listen in one tab at a time.</li>
          {/* src: proxy/limits.js:12; proxy/api.js:30 */}
          <li>A single listening session ends after 3 hours. You can start a new one.</li>
        </ul>
      </section>

      <section className="legal-section" aria-labelledby="pay-heading">
        <h2 id="pay-heading">Paying and cancelling</h2>
        {/* src: proxy/billing.js:3-4, 73-88 (Checkout in subscription mode; customer portal) */}
        <p>Bluff is a subscription. You pay on a page hosted by Stripe, and you change your payment method or cancel in a customer portal hosted by Stripe.</p>
        {/* src: proxy/db/connect.js:65-68 (active or trialing only); proxy/limits.js:13; proxy/api.js:24 */}
        <p>Listening needs an active subscription. If your subscription stops being active while you are listening, Bluff stops within about a minute.</p>
        <Draft id="price" title="price, billing and refunds">
          {/* src: site/lib/launch.js (price placeholder); plan:39 */}
          <p>The price and billing period (set at launch), what cancelling does to the time already paid for, refunds, and the 14-day right to cancel for consumers. Also VAT.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="use-heading">
        <h2 id="use-heading">Using Bluff</h2>
        <Draft id="permission" title="permission to analyse what you listen to">
          {/* src: site/app/page.jsx:100 (draft wording on the landing page); plan:33 */}
          <p>Using Bluff does not in itself give you permission to analyse what you listen to. Decide what users must confirm about the content and the people in it.</p>
        </Draft>
        <Draft id="acceptable-use" title="acceptable use">
          <p>What users may not do (for example, misusing the service or trying to get around the limits), and what happens if they do.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="general-heading">
        <h2 id="general-heading">General</h2>
        <Draft id="availability" title="availability and changes to the service">
          <p>What Bluff promises about being available, and how changes to the service or these terms are announced.</p>
        </Draft>
        <Draft id="liability" title="liability">
          <p>Limits on liability, including for flags that are wrong.</p>
        </Draft>
        <Draft id="ending" title="ending the agreement">
          {/* src: plan:27 (decision 7: deleting an account) */}
          <p>How either side can end the agreement. Deleting an account removes Bluff’s records of it, as the privacy policy describes.</p>
        </Draft>
        <Draft id="law" title="governing law and contact">
          <p>Which law governs these terms, where disputes are heard, and how to contact Bluff.</p>
        </Draft>
      </section>
    </LegalPage>
  );
}
