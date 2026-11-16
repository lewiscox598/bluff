// Install page, from design/mockups/08-install.html: the post-install page of decision 5, where someone lands
// after subscribing. Until sign-in exists (task 2) it shows the public nav, not the mockup's Account and
// Sign out links. data-draft="legal" marks wording for Lewis's sign-off.
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { CHROME_WEB_STORE_URL } from '../../lib/launch.js';
import './install.css';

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

        <section className="section" aria-labelledby="next-heading">
          <h2 id="next-heading">What happens next</h2>
          <div className="prose">
            <p>Once the extension is added, open it from the Chrome toolbar and press Sign in. A separate window opens for you to sign in with your Bluff account.</p>
            <p>That window closes when you are done. Open the extension again to see that you are signed in, then go to the tab you want and press start.</p>
          </div>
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
