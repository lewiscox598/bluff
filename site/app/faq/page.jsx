// The FAQ and the comparisons (task P4-04). Factual only: every answer has a source comment beside it, from
// this repository or from the competitor analysis (bluff-eval/competitor-analysis.md, every page read on
// 18 November 2026). Nothing here says Bluff is accurate or checks facts (task L-04), and nothing says more
// about another product than its source says. Judgements are in Draft blocks for Lewis; the price is not set.
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { CAP } from '../../lib/launch.js';
import { Draft } from '../../lib/legal.jsx';
import '../../lib/legal.css';
import '../pricing/pricing.css';
import '../how-it-works/how.css';

export const metadata = {
  title: 'Questions about Bluff',
  description: 'What Bluff does and doesn’t do, what it listens to, what happens to the audio, and how it differs from other tools.',
};

const NAV = [{ href: '/how-it-works', label: 'How it works' }, { href: '/pricing', label: 'Pricing' }, { href: '/log-in', label: 'Log in' }];

// Each question, its answer, and the source of every fact in the answer.
const QUESTIONS = [
  // src: app/page.jsx (the lede); proxy/analyser.js (possible fallacies only, with an explanation)
  ['What does Bluff do?', 'Bluff listens to the tab you choose. When a step in the reasoning may be weak, it marks the speaker’s words and writes a short note beside them, with one plain reason. It suggests; you decide.'],
  // src: task L-04 (bluff-eval/legal-risk-research.md, item 7); app/page.jsx "What Bluff won’t do"
  ['Does Bluff check facts or detect lies?', 'No. It looks at how an argument is made, not at whether it is true. It doesn’t say who is right, and it doesn’t judge the person speaking.'],
  // src: app/pricing/page.jsx (the percentage); no accuracy figure is published (task L-04)
  ['Can it be wrong?', 'Yes. Each note is a suggestion to think again, not a verdict. The “Fairly sure” or “Less sure” beside a note is how sure Bluff’s AI model is about that one note. It is not a measure of how accurate Bluff is, and Bluff publishes no accuracy figure.'],
  // src: docs/FALLACIES.md (the twelve); infra/deploy.sh KINDS (dodging, unsupported, loaded word, slogan instead of a reason, false urgency, bandwagon appeal)
  ['What kinds of weak step does it look for?', 'Twelve kinds of fallacy, listed on the home page, such as a straw man or a false dilemma. It can also note an answer that may not address the question, a number given without context, a claim given with no reason in what it heard, a loaded word, a slogan used in place of a reason, pressure to act now with no reason given, or how many people agree offered as the reason to agree.'],
  // src: app/privacy/page.jsx "Audio while Bluff is listening" (extension/background.js activeTab; the notice and consent version)
  ['What does it listen to?', 'Only the tab you choose, and only after you open Bluff from the Chrome toolbar on that tab and press Start. Before it first listens, it shows a notice saying what is sent and to whom.'],
  // src: app/privacy/page.jsx (proxy/session.js: audio relayed to ElevenLabs, never written to disk; text to Anthropic; no table holds audio or text)
  ['What happens to the audio?', 'The tab’s audio goes to Bluff’s server, which passes it straight on to ElevenLabs for transcription. The text goes to Anthropic, whose Claude model looks for possible weak steps. Bluff’s server does not write the audio to disk and Bluff does not store transcripts. What ElevenLabs and Anthropic keep is set out in the privacy policy.'],
  // src: task L-01 (e96d411); the panel's start notice
  ['Can I use it on calls or meetings?', 'No. Bluff is for speech you are watching or listening to, such as a debate, an interview or a video. It is not for live calls or meetings.'],
  // src: app/install/page.jsx; extension/manifest.json (a Chrome MV3 extension)
  ['What do I need?', 'An account, a subscription, and Chrome on a computer. You add the extension from the Chrome Web Store and sign in to it with the same account.'],
  // src: lib/launch.js (CAP, price placeholder); proxy/limits.js (capSeconds)
  ['How much does it cost?', `The price is not set yet. Each account can listen for up to ${CAP}, and listening stops at the cap.`],
];

// Other tools, each described only as its own page (or the named press report) describes it, as read on
// 18 November 2026. src: bluff-eval/competitor-analysis.md section 1, rows as named, and section 6.
const OTHERS = [
  // src: competitor-analysis.md §1 InTruth, https://intruth-beta.vercel.app/
  ['InTruth', 'Chrome extension', 'Listens to political video in the browser and checks claims live, giving verdicts from true to false with sources.', 'https://intruth-beta.vercel.app/'],
  // src: competitor-analysis.md §1 BSmeter, https://bsmeter.ai/pricing
  ['BSmeter', 'Chrome and Firefox extension', 'Takes a YouTube video’s transcript, scores each claim from 0 to 100, and labels framing and fallacies. Live streams are analysed after broadcast.', 'https://bsmeter.ai/pricing'],
  // src: competitor-analysis.md §1 LogicLens (vendor page and The Register, 13 Nov 2026)
  ['LogicLens', 'Chrome extension and iPhone app', 'Analyses articles, posts and videos on demand for claims, framing, missing context, loaded language and fallacies.', 'https://logiclenshome.web.app/news/intro'],
  // src: competitor-analysis.md §2 LogicalFallacies.org, https://www.logicalfallacies.org/pricing.html
  ['LogicalFallacies.org', 'Website', 'A fallacy detector and bias checker for text you paste in, with quizzes and a reference library.', 'https://www.logicalfallacies.org/pricing.html'],
];

export default function Faq() {
  return (
    <>
      <SiteHeader nav={NAV} />
      <main id="main" className="wrap page-title">
        <h1>Questions about Bluff</h1>
        <p className="lead">What Bluff does and doesn’t do, and what happens while it listens. The <a className="link" href="/privacy">privacy policy</a> has the full detail.</p>

        <section className="section" aria-labelledby="questions-heading">
          <h2 id="questions-heading">Questions</h2>
          <div className="faq">
            {QUESTIONS.map(([question, answer]) => (
              <details key={question} className="faq__item" open>
                <summary className="faq__question">{question}</summary>
                <p className="faq__answer">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="section" aria-labelledby="compare-heading">
          <h2 id="compare-heading">How Bluff differs from other tools</h2>
          <p className="lead">Each tool below is described as its own page described it on 18 November 2026. Bluff’s row describes Bluff.</p>
          <Draft id="naming-others" title="naming other products">
            <p>Whether to name other products on the site at all, and whether these four are the right ones. Every description is from the product’s own page, except LogicLens, whose page showed no detail of its plans; its row uses only what its own page says.</p>
          </Draft>
          <div className="compare-wrap">
            <table className="compare">
              <caption className="visually-hidden">Bluff and four other tools: what each works on and what it gives you</caption>
              <thead>
                <tr><th scope="col">Tool</th><th scope="col">Where it runs</th><th scope="col">What it does, in its own words, summarised</th></tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Bluff</th>
                  <td>Chrome extension</td>
                  {/* src: QUESTIONS above (app/page.jsx, app/privacy/page.jsx, task L-04) */}
                  <td>Listens to the tab you choose while it plays, and notes possible weak steps in the reasoning, each with a plain reason. It gives no true-or-false verdicts and no scores.</td>
                </tr>
                {OTHERS.map(([name, where, what, url]) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{where}</td>
                    <td>{what} <span className="muted">Source: {url.replace(/^https:\/\//, '')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
