// Install page, from design/mockups/08-install.html: the post-install page of decision 5, where someone lands
// after subscribing. Until sign-in exists (task 2) it shows the public nav, not the mockup's Account and
// Sign out links. data-draft="legal" marks wording for Lewis's sign-off.
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { CHROME_WEB_STORE_URL } from '../../lib/launch.js';
import './install.css';

// The steps, matching extension/panel.html as built (its button labels are quoted exactly).
const GUIDE = [
  { title: 'Add Bluff to Chrome', text: 'On your computer, open the Chrome Web Store page with the button above and press “Add to Chrome”. Chrome asks you to confirm.' },
  { title: 'Pin it, then open it on a tab', text: 'Chrome’s puzzle-piece button lists your extensions; pin Bluff so its icon stays in the toolbar. Press the icon on the tab you want, and Bluff’s side panel opens beside it.' },
  { title: 'Sign in', text: 'Press “Sign in” and use your Bluff account in the window that opens. It closes when you are done, and the panel shows the address you signed in with.', shot: 'sign-in', height: 280, alt: 'Bluff’s side panel, signed out, with the heading “Sign in to use Bluff” and a Sign in button.' },
  { title: 'Read the notice', text: 'The first time, Bluff says what is sent while it listens, and to whom. Pressing “I understand” records that you have read it and starts listening.', shot: 'notice', height: 503, alt: 'Bluff’s side panel showing the notice “Before you start”, which says the tab’s audio goes to ElevenLabs and the transcript to Anthropic, with an “I understand” button.' },
  { title: 'Start on a video', text: 'Open a debate or an interview, open Bluff on that tab and press “Start listening to this tab”. Bluff isn’t for live calls or meetings.', shot: 'start', height: 379, alt: 'Bluff’s side panel, ready, with the button “Start listening to this tab”.' },
  { title: 'Read the notes', text: 'Possible weak steps show in the panel as they are spoken, each with the words, a plain reason and when it was said. Press “Stop listening” when you are done.', shot: 'notes', height: 863, alt: 'Bluff’s side panel while listening, with invented notes: a possible false dilemma, a possible straw man and a possible appeal to authority.' },
];

export const metadata = {
  title: 'Install Bluff for Chrome',
};

export default function Install() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="wrap page-title">
        <h1>Install Bluff for Chrome</h1>
        <p className="lead">Bluff is an extension for Chrome on a computer. <span data-draft="legal">It listens to a tab you choose once you press start.</span></p>
        <p className="install-action"><a className="button" href={CHROME_WEB_STORE_URL}>Add from the Chrome Web Store</a></p>
        <p className="install-phone">Installing needs Chrome on a computer, so it cannot be done on this phone. Open this page on your computer to continue.</p>

        <section className="section" aria-labelledby="steps-heading">
          <h2 id="steps-heading">Where you are</h2>
          <ol className="steps">
            <li className="card step">
              <h3>Create your account</h3>
              <p>Sign up on this site.</p>
            </li>
            <li className="card step">
              <h3>Pay for your subscription</h3>
              <p>Payment is handled by Stripe.</p>
            </li>
            <li className="card step step--current" aria-current="step">
              <h3>Install the extension</h3>
              <p>Add it to Chrome from the Chrome Web Store.</p>
              <span className="step__here">This step</span>
            </li>
            <li className="card step">
              <h3>Sign in to the extension</h3>
              <p>Use the same account.</p>
            </li>
          </ol>
        </section>

        {/* Task P4-05: the install guide, step by step. Each screenshot is the real built side panel
            (extension/panel.html), made by scripts/install-screenshots.js in the silent harness; the notes in
            the last one are invented. Light and dark versions follow the reader's setting. */}
        <section className="section" aria-labelledby="guide-heading">
          <h2 id="guide-heading">Step by step</h2>
          <ol className="guide">
            {GUIDE.map(({ title, text, shot, height, alt }) => (
              <li key={title} className="guide__step">
                <div className="guide__words">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                {shot && (
                  <picture className="guide__shot">
                    <source srcSet={`/install/${shot}-dark.png`} media="(prefers-color-scheme: dark)" />
                    <img src={`/install/${shot}-light.png`} width="360" height={height} alt={alt} loading="lazy" />
                  </picture>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section className="section" aria-labelledby="permissions-heading">
          <h2 id="permissions-heading">Permissions</h2>
          <div className="prose">
            <p data-draft="legal">The permissions Bluff will ask Chrome for are not settled yet, so this page does not list them.</p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
