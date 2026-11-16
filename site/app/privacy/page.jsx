// Privacy policy and processor list, drafted for Lewis (plan task 10, P3-10a). Every factual statement has
// a source comment (file:line) beside it. Legal judgements are in <Draft> blocks (data-draft="legal").
// "plan" means docs/PHASE3_PLAN.md. Vendor statements come from the vendor pages quoted in the plan's
// sources, as read when the plan was written (2026-11-14); they were not re-read for this draft.
import { Draft, LegalPage } from '../../lib/legal.jsx';

export const metadata = { title: 'Privacy policy | Bluff' };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" current="/privacy" updated="16 November 2026">
      <section className="legal-section" aria-labelledby="today-heading">
        <h2 id="today-heading">Bluff today</h2>
        {/* src: plan:212 (task 2, sign-in, undecided), plan:320-321 (tasks 10 and 11); site/app/sign-up/page.jsx (placeholder) */}
        <p>Bluff is still being built. Sign-in, the account page and the consent screen do not exist yet. This page describes what the code does now, and it will change when those parts are added.</p>
      </section>

      <section className="legal-section" aria-labelledby="audio-heading">
        <h2 id="audio-heading">Audio while Bluff is listening</h2>
        <ul className="legal-list">
          {/* src: extension/background.js:1, 93, 118 (capture starts from the toolbar click, for that tab only) */}
          <li>Bluff listens only to the tab you choose, and only after you start it from the Chrome toolbar.</li>
          {/* src: extension/offscreen.js:66; proxy/session.js:2-3, 22 (audio relayed to wss://api.elevenlabs.io, never written to disk) */}
          <li>The extension sends that tab’s audio to Bluff’s server, which passes it straight on to ElevenLabs for transcription. Bluff’s server does not write the audio to disk.</li>
          {/* src: proxy/analyser.js:19, 168, 194-199 (transcript text sent to the Claude model claude-haiku-5-5) */}
          <li>The transcribed text goes to Anthropic, whose Claude model looks for possible logical fallacies in it.</li>
          {/* src: proxy/session.js:1-3 (flags sent back); extension: the only storage calls are extension/options.js:7, 18, 23, 35 and extension/background.js:88, none of which hold audio, text or flags */}
          <li>Any flags come back to the extension and show on the page. The extension does not save them.</li>
          {/* src: proxy/session.js:6-7, 25-30; proxy/session-logging.test.js:40, 50; proxy/db/migrations/001_schema.sql:31-65 (no table holds audio or text) */}
          <li>Bluff does not store audio or transcripts. Its server logs in production hold no transcript or quoted text, and a production server refuses to start with transcript logging switched on.</li>
          {/* src: plan:33, 136 (third parties' speech) */}
          <li>The audio can include the voices of other people, such as the speakers in a video.</li>
        </ul>
        <Draft id="lawful-basis" title="lawful basis">
          {/* src: plan:33 */}
          <p>The lawful basis under UK GDPR for sending tab audio, including other people’s voices, for transcription and analysis. The plan suggests legitimate interests, which needs a written assessment. Also the basis for account, subscription and usage records.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="keep-heading">
        <h2 id="keep-heading">What Bluff keeps</h2>
        <p>Bluff’s database holds these records:</p>
        <ul className="legal-list">
          {/* src: proxy/db/migrations/001_schema.sql:31-35 (users: id, external_id, created_at; no name, email or password column) */}
          <li><strong>Your account:</strong> a random account ID, the identifier the sign-in service gives your account, and when the account was created. Bluff’s database holds no name, email address or password.</li>
          {/* src: 001_schema.sql:37-45; 004_stripe_billing.sql:9; proxy/db/billing.js:24-34; proxy/stripe-events.js:21-30 */}
          <li><strong>Your subscription:</strong> its status, your Stripe customer and subscription IDs, the start and end of the current billing period, and when the record last changed.</li>
          {/* src: 001_schema.sql:47-52; proxy/limits.js:7; proxy/db/connect.js:79-82 */}
          <li><strong>Your usage:</strong> the number of seconds of audio sent for transcription in each billing period, used for the monthly cap.</li>
          {/* src: 001_schema.sql:54-59 (consents: version, accepted_at); plan:136, 321 (consent screen is task 11) */}
          <li><strong>Your consent:</strong> which version of the consent wording you accepted, and when. The consent screen that records this is not built yet.</li>
          {/* src: 001_schema.sql:61-65 (stripe_events: id, type, received_at; no user column) */}
          <li><strong>Payment events:</strong> the ID, type and arrival time of each message from Stripe, kept so each one is handled once. In Bluff’s database these records hold no name and no account ID, but Stripe’s own records link each event to its customer.</li>
        </ul>
        {/* src: proxy/api.js:44-67 (in-memory map, 10-minute window, each address forgotten 10 minutes after its last failure; test in proxy/api.test.js), 146, 223 (no log line holds the address: api.js:128-270) */}
        <p>The server remembers in memory the internet address of a connection that gives a wrong pass, so it can refuse repeated attempts within 10 minutes. It keeps each address for at most 10 minutes after its last wrong pass. This is never written to its logs or database.</p>
        {/* src: proxy/billing.js:74-83 (Bluff receives only the Checkout link); 001_schema.sql (no card columns) */}
        <p>Bluff never receives your card details. You enter them on a page hosted by Stripe, and Bluff’s server receives only a link to that page.</p>
        {/* src: extension/options.js:35; extension/background.js:88 (chrome.storage.local) */}
        <p>On your computer, the extension keeps its settings in Chrome’s storage for extensions.</p>
        <Draft id="retention" title="how long Bluff keeps its own records">
          {/* src: no expiry exists in proxy/db/migrations/001-004; deploy.sh:96 sets App Service logging with no retention */}
          <p>Nothing in the code deletes these records on a schedule today: they stay until the account is deleted, and the payment event records stay indefinitely. Decide retention periods for each record, for the server logs, and for after a subscription ends.</p>
        </Draft>
      </section>

      <section className="legal-section" id="processors" aria-labelledby="processors-heading">
        <h2 id="processors-heading">Who processes data for Bluff</h2>
        <div className="processors">
          <div className="card processor">
            <h3>ElevenLabs</h3>
            {/* src: proxy/session.js:22 */}
            <p><span className="processor__label">Receives:</span> the audio of the tab while Bluff is listening.</p>
            <p><span className="processor__label">For:</span> transcription.</p>
            {/* src: plan:37 */}
            <p><span className="processor__label">Where:</span> a US company.</p>
          </div>
          <div className="card processor">
            <h3>Anthropic</h3>
            {/* src: proxy/analyser.js:19, 194-199 */}
            <p><span className="processor__label">Receives:</span> the transcribed text.</p>
            <p><span className="processor__label">For:</span> finding possible fallacies, with its Claude model.</p>
            {/* src: plan:37 */}
            <p><span className="processor__label">Where:</span> a US company.</p>
          </div>
          <div className="card processor">
            <h3>Stripe</h3>
            {/* src: proxy/billing.js:3-4, 74-88 (Checkout and portal); billing.js:77 (client_reference_id) */}
            <p><span className="processor__label">Receives:</span> what you enter on its payment pages, and your Bluff account ID so a payment can be matched to your account.</p>
            <p><span className="processor__label">For:</span> payment, and changing or cancelling your subscription.</p>
          </div>
          <div className="card processor">
            <h3>Microsoft Azure</h3>
            {/* src: infra/provision.sh:5-12, 26, 31, 34 */}
            <p><span className="processor__label">Receives:</span> everything Bluff’s server and database handle.</p>
            <p><span className="processor__label">For:</span> hosting.</p>
            <p><span className="processor__label">Where:</span> the server and database in Denmark East, and Bluff’s keys in Sweden Central, both in the EU.</p>
          </div>
        </div>
        <Draft id="sign-in-provider" title="the sign-in provider">
          {/* src: DECISIONS.md:40 (email and password sign-in); plan:212, 336 (provider undecided) */}
          <p>Sign-in will use an email address and password, but the service that holds them is not chosen yet (task 2). Add it to this list once it is.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="vendor-heading">
        <h2 id="vendor-heading">What the processors keep</h2>
        <ul className="legal-list">
          {/* src: plan:36, 419 (https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) */}
          <li><strong>Anthropic</strong> says it deletes what is sent to its API, and its answers, within 30 days, and keeps them longer if a request is flagged for a safety review.</li>
          {/* src: plan:34, 416 (https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime: "Zero retention mode may only be used by enterprise customers.") */}
          <li><strong>ElevenLabs</strong> offers a mode that keeps nothing only to enterprise customers, and Bluff is not one. So ElevenLabs may keep the audio and its transcripts. Its privacy policy gives no period for how long it keeps audio.</li>
        </ul>
        <Draft id="vendor-terms" title="processor terms">
          {/* src: plan:34-35 */}
          <p>Re-read these vendor terms before publishing (they were read on 14 November 2026). Stripe’s and Microsoft’s retention are not stated here because they have not been checked. ElevenLabs lists a data processing agreement only under its Enterprise plan; decide whether Bluff needs one from each processor.</p>
        </Draft>
        <Draft id="transfers" title="international transfers">
          {/* src: plan:37, 80 */}
          <p>ElevenLabs and Anthropic are US companies, and Bluff is hosted in the EU, not the UK. State the safeguards for these transfers.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="delete-heading">
        <h2 id="delete-heading">Deleting your account</h2>
        {/* src: plan:27 (decision 7), plan:136 (security item 7); 001_schema.sql:38, 48, 55 (ON DELETE CASCADE); lib/deletion.js; 006_account_deletion.sql */}
        <p>When you delete your account from the account page, Bluff first cancels your Stripe subscription straight away, then deletes your account record and, with it, your subscription, usage and consent records.</p>
        {/* src: plan:27; 006_account_deletion.sql (deletion_requests holds only the sign-in ID and the time) */}
        <p>Your sign-in account is removed separately, by hand. Until then Bluff keeps only its sign-in ID and when you asked, so it knows which one to remove, and that sign-in cannot be used.</p>
        <Draft id="sign-in-removal" title="removing the sign-in account">
          {/* src: plan:27 ("within the month the law allows") */}
          <p>The time within which the sign-in account is removed by hand. Decision 7 says “within the month the law allows”; confirm the period, and what Stripe keeps after cancellation.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="who-heading">
        <h2 id="who-heading">Who is responsible, and your rights</h2>
        <Draft id="controller" title="who is responsible for your data">
          <p>The name, address and contact email of whoever is responsible for this data (the data controller). Not filled in.</p>
        </Draft>
        <Draft id="rights" title="your rights and complaints">
          {/* src: plan:38 */}
          <p>How people can see, correct or delete their data and object to processing, how to complain to the ICO, and whether Bluff has paid the ICO data protection fee.</p>
        </Draft>
        <Draft id="age" title="minimum age">
          <p>Whether Bluff has a minimum age.</p>
        </Draft>
        <Draft id="limited-use" title="Chrome Web Store statement">
          {/* src: plan:40 */}
          <p>The Chrome Web Store requires a privacy policy link and a “Limited Use” statement on this site.</p>
        </Draft>
        <Draft id="changes" title="changes to this policy">
          <p>How changes are announced, and the date this policy takes effect.</p>
        </Draft>
      </section>
    </LegalPage>
  );
}
