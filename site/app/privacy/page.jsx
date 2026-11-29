// Privacy policy and processor list, drafted for Lewis (plan task 10, P3-10a). Every factual statement has
// a source comment (file:line) beside it. Legal judgements are in <Draft> blocks (data-draft="legal").
// "plan" means docs/PHASE3_PLAN.md. Vendor statements come from the vendor pages quoted in the plan's
// sources, as read when the plan was written (2026-11-14); they were not re-read for this draft.
import { Draft, LegalPage } from '../../lib/legal.jsx';

export const metadata = { title: 'Privacy policy | Bluff' };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" current="/privacy" updated="17 November 2026">
      <section className="legal-section" aria-labelledby="today-heading">
        <h2 id="today-heading">Bluff today</h2>
        {/* src: plan task 12 (the Web Store submission is not made yet); DECISIONS.md (Stripe test mode only) */}
        <p>Bluff is still being built and is not yet open to the public. Payments run in Stripe’s test mode. This page describes what the code does now.</p>
        {/* src: proxy/analyser.js, proxy/review.js; task L-02 (EU AI Act Art. 50) */}
        <p>Bluff uses AI: its flags, explanations, answers and summaries are written by AI models from Anthropic, and Bluff labels them as made by AI. They are suggestions and can be wrong.</p>
      </section>

      <section className="legal-section" aria-labelledby="audio-heading">
        <h2 id="audio-heading">Audio while Bluff is listening</h2>
        <ul className="legal-list">
          {/* src: extension/background.js (action.onClicked opens the panel for that tab; startCapture uses that tab's activeTab grant) */}
          <li>Bluff listens only to the tab you choose, and only after you open Bluff from the Chrome toolbar on that tab and press Start.</li>
          {/* src: extension/panel.html:38-39; proxy/api.js (no audio before consent, code 4412); proxy/consent.test.js */}
          <li>Before Bluff first listens, it shows a notice saying what is sent and to whom. Listening starts only after you press “I understand”, and Bluff records which version of the notice you accepted.</li>
          {/* src: extension/offscreen.js:66; proxy/session.js:2-3, 22 (audio relayed to wss://api.elevenlabs.io, never written to disk) */}
          <li>The extension sends that tab’s audio to Bluff’s server, which passes it straight on to ElevenLabs for transcription. Bluff’s server does not write the audio to disk.</li>
          {/* src: proxy/analyser.js:19, 168, 194-199 (transcript text sent to the Claude model claude-haiku-5-5) */}
          <li>The transcribed text goes to Anthropic, whose Claude model looks for possible logical fallacies in it.</li>
          {/* src: proxy/session.js:1-3 (flags sent back); extension: no chrome.storage call holds audio, text or flags (sign-in.js:43, background.js:288, options.js:18, 35) */}
          <li>Any flags come back to the extension and show in Bluff’s side panel and on the page. The extension keeps them only in the open panel, and they go when you close it.</li>
          {/* src: proxy/review.js:4, 12, 21, 27 (flags with about 600 characters of context, questions, 20 a session); extension/panel-view.js:54 (reviewPayload) */}
          <li>When you ask Bluff to explain a flag, break a session down, or answer a question, the extension sends the flags (each with its quote and about 600 characters of the text around it) and your question to Bluff’s server, which passes them to Anthropic for the answer. Nothing of this is stored, and the server logs only counts and timings.</li>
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
          {/* src: proxy/db/migrations/001_schema.sql:31-35 (users: id, external_id, created_at; no name, email or password column); 005_sign_in.sql (external_id is 'entra:' and the sign-in object ID) */}
          <li><strong>Your account:</strong> a random account ID, the ID that Microsoft’s sign-in service gives your account, and when the account was created. Bluff’s database holds no name, email address or password.</li>
          {/* src: 001_schema.sql:37-45; 004_stripe_billing.sql:9; proxy/db/billing.js:24-34; proxy/stripe-events.js:21-30 */}
          <li><strong>Your subscription:</strong> its status, your Stripe customer and subscription IDs, the start and end of the current billing period, and when the record last changed.</li>
          {/* src: 001_schema.sql:47-52; proxy/limits.js:10-18 (audible frames only, peak 0.01, 3-second hangover); proxy/db/connect.js:79-82 */}
          <li><strong>Your usage:</strong> the number of seconds of listening in each billing period, used for the monthly cap. Only time with sound counts: silence longer than 3 seconds is not counted.</li>
          {/* src: 001_schema.sql:54-59 (consents: version, accepted_at); proxy/api.js (consent message); extension/panel.html:38-39 */}
          <li><strong>Your consent:</strong> which version of the listening notice you accepted, and when.</li>
          {/* src: 001_schema.sql:61-65 (stripe_events: id, type, received_at; no user column) */}
          <li><strong>Payment events:</strong> the ID, type and arrival time of each message from Stripe, kept so each one is handled once. In Bluff’s database these records hold no name and no account ID, but Stripe’s own records link each event to its customer.</li>
        </ul>
        {/* src: 006_account_deletion.sql (deletion_requests: subject, requested_at) */}
        <p>After you delete your account, Bluff keeps only the sign-in ID and when you asked, until your sign-in account is removed (see “Deleting your account”).</p>
        {/* src: proxy/api.js (createRateLimiter: in-memory, 10-minute window; wrong passes and bad sign-in tokens call limiter.fail); proxy/api.test.js; no log line holds the address */}
        <p>The server remembers in memory the internet address of a connection that fails to sign in, so it can refuse repeated attempts within 10 minutes. It keeps each address for at most 10 minutes after its last failure. This is never written to its logs or database.</p>
        {/* src: proxy/token.js:24-48 (the token is checked, then only its object ID is used); proxy/api.js (logs "token: ok" or the reason only) */}
        <p>When the extension connects, it sends your sign-in token. The server checks it and uses only the account ID inside it; it does not store the token or log it.</p>
        {/* src: site/lib/billing.js (Checkout and portal sessions: Bluff receives only their links); 001_schema.sql (no card columns) */}
        <p>Bluff never receives your card details. You enter them on a page hosted by Stripe, and Bluff receives only a link to that page.</p>
        {/* src: site/lib/session.js:4-6, 16-19, 52-56 (__Host-bluff-session holds the account ID and expiry, 8 hours; __Host-bluff-auth, 10 minutes, during sign-in) */}
        <p>On the website, Bluff sets two cookies that only keep you signed in: one holding your account ID and when the sign-in ends (8 hours), and one used for 10 minutes while you sign in. There are no tracking or analytics cookies.</p>
        {/* src: extension/background.js:288 (accepted notice version, chrome.storage.local); extension/sign-in.js:43 (token, chrome.storage.session); background.js (panelState: the tab's title and address are shown in the panel only) */}
        <p>On your computer, the extension keeps which notice version you accepted in Chrome’s storage for extensions, and your sign-in token in Chrome’s memory only, cleared when Chrome closes. It reads the tab’s title and address only to show them in its panel, and does not send them.</p>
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
            <h3>Microsoft Entra External ID</h3>
            {/* src: site/lib/auth.js (the tenant's own page takes the email and password); extension/sign-in.js; DECISIONS.md (External ID, P3-02) */}
            <p><span className="processor__label">Receives:</span> your email address and password, which you enter on Bluff’s sign-in page run by Microsoft. Bluff never sees the password.</p>
            <p><span className="processor__label">For:</span> creating your account, signing in and resetting your password.</p>
          </div>
          <div className="card processor">
            <h3>Microsoft Azure</h3>
            {/* src: infra/provision.sh:5-12, 26, 31, 34 */}
            <p><span className="processor__label">Receives:</span> everything Bluff’s server and database handle.</p>
            <p><span className="processor__label">For:</span> hosting.</p>
            <p><span className="processor__label">Where:</span> the server and database in Denmark East, and Bluff’s keys in Sweden Central, both in the EU.</p>
          </div>
        </div>
        <Draft id="sign-in-provider" title="the sign-in service's data location">
          {/* src: none in the repo: the tenant's data location was chosen when Lewis created it (P3-02) */}
          <p>Where Microsoft Entra External ID keeps the sign-in data for Bluff’s tenant (chosen when the tenant was created), and whether that needs a transfer safeguard.</p>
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

      <section className="legal-section" aria-labelledby="share-heading">
        <h2 id="share-heading">Sharing a note</h2>
        {/* extension/share.js; off until signed off (chrome.storage.local shareCards, P4-19d) */}
        <Draft id="shared-cards" title="sharing a note (not switched on yet)">
          <p>Bluff may later let you share one note, or a summary of a session, as text or an image. It would hold the speaker’s words as transcribed, the possible fallacy and its reason, how sure Bluff is, the time in the video, the site’s name, and a link to that moment. It is made on your computer only when you choose to share, and goes only where you paste or save it. Bluff does not send it anywhere or keep it. This is not switched on, and its wording is still to be reviewed.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="patterns-heading">
        <h2 id="patterns-heading">Spotting weak steps yourself</h2>
        {/* extension/spot.js; off until signed off (chrome.storage.local spotItFirst, P4-20e) */}
        <Draft id="spot-patterns" title="your own patterns (not switched on yet)">
          <p>Bluff may later let you mark the moments you think a step was weak, and compare them with its own notes. Your marks stay in the side panel and go when you close it. Bluff would keep only counts on your computer, such as how many possible straw men it noted and how many you marked first, week by week for 12 weeks. It keeps no words, pages or times of day, and never sends the counts anywhere. You could clear them, or turn them off, at any time. This is not switched on, and its wording is still to be reviewed.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="practise-heading">
        <h2 id="practise-heading">Practising with your microphone</h2>
        {/* site/app/practise; off until signed off (BLUFF_PRACTISE, P4-21e) */}
        <Draft id="practise" title="practise mode (not switched on yet)">
          <p>Bluff may later let you practise answering out loud on this website, with your own microphone. While you answer, what the microphone hears is sent for transcription and analysis, in the same way as audio from a tab, and is not kept. Bluff keeps a record that you accepted the practise notice, and the time you practised, which counts towards your monthly limit. The notes stay on the page until you close it, unless you save them as a file on your device. The microphone may also hear other people near you, so the notice asks you to practise where they know. This is not switched on, and its wording is still to be reviewed.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="kinds-heading">
        <h2 id="kinds-heading">Other notes and the argument map</h2>
        {/* src: infra/deploy.sh KINDS (switched on 2026-11-17 and 2026-11-29, DECISIONS.md); proxy/fallacies.js kindsIn; docs/BEYOND_FALLACIES.md.
            site/test/privacy-kinds.test.js keeps this list the same as deploy.sh's. */}
        <p>As well as possible fallacies, Bluff can point out these other kinds of possible weak step:</p>
        <ul className="legal-list">
          <li data-kind="question dodging">an answer that may not address the question asked;</li>
          <li data-kind="number without context">a number given without what it would need to mean something, such as a comparison;</li>
          <li data-kind="claim with no reason given">a claim given with no reason in what Bluff heard;</li>
          <li data-kind="loaded word">a word that may carry a judgement in place of a reason;</li>
          <li data-kind="slogan instead of a reason">a slogan that may stand in for a reason;</li>
          <li data-kind="false urgency">pressure to decide or act now, with no reason given for why it cannot wait;</li>
          <li data-kind="bandwagon appeal">how many people agree, offered as the reason to agree.</li>
        </ul>
        <p>Like every note, each is only a possible weak step, not a verdict, and Bluff doesn’t check facts. They work on the same words, in the same way, and are not kept.</p>
        {/* proxy/outline.js; off until signed off (BLUFF_MAP=off in infra/deploy.sh; task P4-22d) */}
        <Draft id="other-kinds" title="the argument map (not switched on yet)">
          <p>Bluff may later draw a map of the claims and reasons in what you listened to. It would work on the same words, in the same way, and would not be kept: the map stays in the side panel until you close it. It is not switched on, and its wording is still to be reviewed.</p>
        </Draft>
      </section>

      <section className="legal-section" aria-labelledby="webapp-heading">
        <h2 id="webapp-heading">Listening in your browser</h2>
        {/* site/app/listen, site/lib/history.js; off until signed off (BLUFF_WEBAPP; tasks P4-08 to P4-11) */}
        <Draft id="web-app" title="the web app (not switched on yet)">
          <p>Bluff may later listen on this website, to a tab you share or, for sound playing near you, to your microphone, which has its own notice because it picks up everyone nearby. The sound is handled as tab audio is: sent for transcription and analysis, not kept by Bluff. On your device, the web app can keep a history of your sessions (the notes and their explanations, never the audio or a transcript) in your browser only; it is never sent to Bluff, you can turn it off, export it, or delete it all at once. This is not switched on, and its wording is still to be reviewed.</p>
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
