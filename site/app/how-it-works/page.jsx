// How it works (task P4-04; the scroll demo, P4-04b): the demo of a flag happening, the three steps (matching
// the privacy page), and real examples from Hansard. The demo is made only in the silent harness, from the
// real built panel and on-page B, with invented flags and a placeholder video, and has no audio track. Which
// demo shows is BLUFF_SCROLL_DEMO (lib/demo.js): off (the default), the 14-second video from
// scripts/demo-video.js; on, scripts/record-demo.js's video inside a laptop, played by scrolling.
// Every fact has a source comment. Which examples to show, and how they are labelled, are Lewis's judgement,
// so they sit under a Draft block. Each example says "possible", never a verdict (task L-03).
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { Draft } from '../../lib/legal.jsx';
import '../../lib/legal.css';
import { EXAMPLES, OPL_ATTRIBUTION, OPL_URL } from './examples.js';
import { scrollDemoOn } from '../../lib/demo.js';
import DEMO from '../../public/demo/bluff-demo-scroll.json';
import './how.css';
import { ScrollDemo } from './scroll-demo.jsx';

export const metadata = {
  title: 'How Bluff works',
  description: 'What happens when Bluff listens, in three steps, with a short demo and real examples from Hansard.',
};

const NAV = [{ href: '/faq', label: 'Questions' }, { href: '/pricing', label: 'Pricing' }, { href: '/log-in', label: 'Log in' }];

export default function HowItWorks() {
  return (
    <>
      <SiteHeader nav={NAV} current="/how-it-works" />
      <main id="main" className="wrap page-title">
        <h1>How Bluff works</h1>
        <p className="lead">Bluff listens to the tab you choose. When a step in the reasoning may be weak, it marks the words and writes a short note beside them. It suggests; you decide.</p>

        {scrollDemoOn() ? (
          <>
            {/* src: scripts/record-demo.js (silent harness; the video is only seeked, never played; flags from
                scripts/demo-flags.placeholder.json, invented; no audio stream, test/scroll-demo.test.js) */}
            <ScrollDemo />
            <p className="demo-caption" id="demo-caption">A {Math.round(DEMO.length)}-second demo with no sound. On the left, a page with a placeholder video and invented speech; on the right, Bluff’s side panel. Possible weak steps are flagged a few seconds after they are spoken, and the B on the page counts them.</p>
          </>
        ) : (
          <>
            {/* src: scripts/demo-video.js (silent harness; invented flags; placeholder video; no audio stream, test/demo.test.js) */}
            <video className="demo-video" src="/demo/bluff-demo.mp4" poster="/demo/bluff-demo-poster.png" controls muted playsInline preload="none" width="1280" height="720" aria-describedby="demo-caption">
              <a className="link" href="/demo/bluff-demo.mp4">Download the demo video</a>
            </video>
            <p className="demo-caption" id="demo-caption">A 14-second demo with no sound. On the left, a page with a placeholder video and invented speech; on the right, Bluff’s side panel. Two possible weak steps are flagged as they are spoken, and the B on the page counts them.</p>
          </>
        )}

        <section className="section" aria-labelledby="steps-heading">
          <h2 id="steps-heading">Three steps</h2>
          <ol className="steps">
            <li className="card step">
              {/* src: app/privacy/page.jsx "Audio while Bluff is listening", items 1 and 2 (extension/background.js; the notice and consent version) */}
              <h3>You choose the tab</h3>
              <p>Open Bluff from the Chrome toolbar on the tab you want and press Start. The first time, it shows a notice saying what is sent and to whom.</p>
            </li>
            <li className="card step">
              {/* src: app/privacy/page.jsx items 3 and 4 (proxy/session.js: relayed to ElevenLabs, never written to disk; proxy/analyser.js: text to Anthropic) */}
              <h3>The speech becomes text, and the text is read</h3>
              <p>The tab’s audio goes through Bluff’s server to ElevenLabs for transcription, without being written to disk. The text goes to Anthropic, whose Claude model looks for possible weak steps.</p>
            </li>
            <li className="card step">
              {/* src: app/privacy/page.jsx item 5 (flags shown in the side panel and on the page; kept only in the open panel) */}
              <h3>Notes come back to you</h3>
              <p>Each note shows in Bluff’s side panel and on the page, with a plain reason. They are kept only while the panel is open.</p>
            </li>
          </ol>
        </section>

        <section className="section" aria-labelledby="examples-heading">
          <h2 id="examples-heading">Real examples, from Parliament</h2>
          <p className="lead">Short passages from Hansard, the record of what is said in Parliament, with a note of the kind Bluff writes. Each is a possible weak step, not a verdict on the speaker or the policy.</p>
          <Draft id="examples" title="the examples">
            <p>Which passages to show, and the wording of each note. Speakers are shown by role, house and date only, with no name or party; whether to name them is for after the solicitor’s review. The notes were written by hand for this page, not by Bluff. The words were checked against Parliament’s Hansard data service, but parliament.uk refused automated reads, so each Hansard link and the licence page need opening by eye before this page goes live.</p>
          </Draft>
          <ul className="examples">
            {EXAMPLES.map((e) => (
              <li key={e.url} className="card example">
                <p className="example__kind">Possible {e.kind}</p>
                <blockquote className="example__quote speech" cite={e.url}><p>“{e.quote}”</p></blockquote>
                <p className="example__reason">{e.reason}</p>
                <p className="example__source">{e.role}, {e.house}, {e.date}, “{e.debate}”{e.column ? `, ${e.column}` : ''}. Hansard: {e.url.replace(/^https:\/\//, '')}</p>
              </li>
            ))}
          </ul>
          {/* src: the Open Parliament Licence's own page (OPL_URL), its attribution statement */}
          <p className="demo-caption"><a className="link" href={OPL_URL}>{OPL_ATTRIBUTION}</a></p>
        </section>

        <section className="section" aria-labelledby="more-heading">
          <h2 id="more-heading">More</h2>
          <div className="prose">
            <p>Answers to common questions are on the <a className="link" href="/faq">questions page</a>, and the full detail of what is sent and kept is in the <a className="link" href="/privacy">privacy policy</a>.</p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
