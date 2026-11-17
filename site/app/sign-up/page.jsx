// Sign-up (task P3-09b), from design/mockups/06-sign-up.html. The email and password are collected on the
// Bluff tenant's own page (Microsoft Entra External ID), not here, so this page has no form: its button goes
// to /auth/sign-up, which opens that page.
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import '../../lib/forms.css';
import { MarginQuote } from '../../lib/margin-quote.jsx';

export const metadata = { title: 'Create your account | Bluff' };

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="form-page with-margin">
        <h1>Create your account</h1>
        <p className="lead">After this you pay through Stripe, then install the extension.</p>
        <div className="card form-card">
          <p>You choose your email address and password on Bluff’s sign-in page, run by Microsoft. Bluff never sees your password.</p>
          {/* DRAFT WORDING for Lewis: legal. */}
          <p className="form-consent" data-draft="legal">By creating an account you agree to the <a className="link" href="/terms">terms</a> and confirm you have read the <a className="link" href="/privacy">privacy policy</a>.</p>
          <a className="button form-submit" href="/auth/sign-up">Create your account</a>
        </div>
        <p className="form-after">Already have an account? <a className="link" href="/log-in">Log in</a></p>
        <MarginQuote name="sign-up" />
      </main>
      <SiteFooter />
    </>
  );
}
