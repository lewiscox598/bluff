// Landing page, from design/mockups/04-landing.html. data-draft marks wording that is not settled:
// "legal" is for Lewis's sign-off.
import { GettingStartedSteps, SiteFooter, SiteHeader } from '../lib/chrome.jsx';
import './landing.css';

export const metadata = {
  title: 'Bluff: notice the weak step in an argument',
  description: 'Bluff is a Chrome extension that points out possible logical fallacies in what a tab is saying.',
};

// The names the analyser looks for, in docs/FALLACIES.md order; a test keeps the two lists the same.
const FALLACY_NAMES = [
  'Ad hominem', 'Straw man', 'False dilemma', 'Slippery slope', 'Appeal to authority', 'Appeal to emotion',
  'Circular reasoning', 'Hasty generalisation', 'Red herring', 'Tu quoque', 'No true Scotsman', 'Post hoc',
];

const NAV = [{ href: '#getting-started', label: 'Getting started' }, { href: '/pricing', label: 'Pricing' }, { href: '/log-in', label: 'Log in' }];

export default function Landing() {
  return (
    <>
      <SiteHeader nav={NAV} />
      <main id="main">
        <div className="wrap hero">
          <div>
            <h1>Notice the weak step in an argument, as it is made.</h1>
            <p className="lead">Bluff listens to the tab you choose, transcribes it live and points out possible logical fallacies on the page, aiming to do so within seconds. It shows you where to look twice. It does not say who is right.</p>
            <div className="hero__action">
              <a className="button" href="/sign-up">Create your account</a>
              <a className="link" href="/pricing">See pricing</a>
            </div>
            <p className="muted small hero__note">Bluff is an extension for Chrome on a computer.</p>
          </div>
          <figure className="demo">
            <div className="frame" role="img" aria-label="Illustration: a possible straw man flag at the top right of a placeholder video, with the player controls left clear below it.">
              <svg className="frame__art" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="170" y="400" width="170" height="320" /><circle cx="255" cy="320" r="62" /></svg>
              <div className="callout">
                <div className="callout__header">
                  <p className="callout__title">Possible <span className="callout__name">straw man</span></p>
                  <svg className="callout__dismiss" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
                </div>
                <blockquote className="callout__quote">“So they want every car off the road by next summer.”</blockquote>
                <p className="callout__reason">This seems to answer a stronger position than the one under discussion.</p>
                <p className="callout__confidence"><span className="callout__marker" />Confidence 86%</p>
              </div>
              <div className="controls">
                <svg className="controls__icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" /></svg>
                <span>12:04</span>
                <div className="controls__scrub"><div className="controls__played" /></div>
                <span>31:40</span>
                <svg className="controls__icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14v10H3zM6 9h4M6 12h8" /></svg>
                <svg className="controls__icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /></svg>
              </div>
            </div>
            <figcaption className="demo__caption">Illustration only. The player is a placeholder and the quote is invented.</figcaption>
          </figure>
        </div>

        <section className="wrap section" aria-labelledby="flag-heading">
          <h2 id="flag-heading">What a flag shows you</h2>
          <div className="grid">
            <div className="card">
              <h3>The words</h3>
              <p>The part of what was said that the flag refers to, as transcribed.</p>
            </div>
            <div className="card">
              <h3>The possible fallacy</h3>
              <p>Its name and a one-line reason, so you can judge it for yourself.</p>
            </div>
            <div className="card">
              <h3>How sure Bluff is</h3>
              <p>A confidence figure to weigh it by. Dismiss any flag you do not need.</p>
            </div>
          </div>
          <h3 className="names-heading">The fallacies Bluff looks for</h3>
          <ul className="names">
            {FALLACY_NAMES.map((name) => <li key={name} className="name">{name}</li>)}
          </ul>
        </section>

        <section className="wrap section" aria-labelledby="limits-heading">
          <h2 id="limits-heading">What Bluff does not do</h2>
          <ul className="limits">
            <li>It does not say who is right, or judge the person speaking.</li>
            <li>It looks at how an argument is made, not at whether its facts are correct.</li>
            <li>It can be wrong. Each flag is a suggestion to think again, not a verdict.</li>
          </ul>
        </section>

        <section className="wrap section" id="getting-started" aria-labelledby="start-heading">
          <h2 id="start-heading">Getting started</h2>
          <GettingStartedSteps />
        </section>

        <section className="wrap section" aria-labelledby="audio-heading">
          <h2 id="audio-heading">Audio and what you listen to</h2>
          <div className="prose">
            <p data-draft="legal">While Bluff is listening, audio from the tab you chose is sent for transcription and analysis. It listens only after you press start, and you can stop at any time.</p>
            <p data-draft="legal">Who processes that audio, and how long anything is kept, will be set out in the <a className="link" href="/privacy">privacy policy</a>.</p>
            <p data-draft="legal">Using Bluff does not in itself give you permission to analyse what you listen to. Check what applies to you.</p>
          </div>
        </section>

        <section className="wrap section" aria-labelledby="closing-heading">
          <div className="closing">
            <h2 id="closing-heading">Ready for the next debate you watch</h2>
            <a className="button" href="/sign-up">Create your account</a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
