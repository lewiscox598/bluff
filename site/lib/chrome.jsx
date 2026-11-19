// The parts every page shares: skip link, header, footer and the four getting-started steps.
// Links are plain <a> elements: each page is a full load, so no client-side router or prefetching runs.
import { CHROME_WEB_STORE_URL } from './launch.js';

// The main nav on the public pages.
export const PUBLIC_NAV = [
  { href: '/pricing', label: 'Pricing' },
  { href: '/log-in', label: 'Log in' },
];

// signedIn: the header shows Account and a Sign out button (a POST carrying the session's CSRF token).
// The header for pages the phone app opens (task P4-17): the wordmark as plain text, with no links, so
// nothing leads on to pricing or payment (docs/STORE_PAYMENT_RULES.md).
export function BareHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header__inner">
        <span className="wordmark">Bluff</span>
      </div>
    </header>
  );
}

export function SiteHeader({ nav = PUBLIC_NAV, current, signedIn = false, csrf }) {
  return (
    <>
      <a className="skip-link" href="#main">Skip to main content</a>
      <header className="site-header">
        <div className="wrap site-header__inner">
          <a className="wordmark" href="/">Bluff</a>
          <nav className="site-nav" aria-label="Main">
            {signedIn ? (
              <>
                <a className="link" href="/account" aria-current={current === '/account' ? 'page' : undefined}>Account</a>
                <form className="sign-out" method="post" action="/auth/sign-out">
                  <input type="hidden" name="csrf" value={csrf} />
                  <button className="link link--button" type="submit">Sign out</button>
                </form>
              </>
            ) : nav.map(({ href, label }) => (
              <a key={href} className="link" href={href} aria-current={href === current ? 'page' : undefined}>{label}</a>
            ))}
          </nav>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer__inner">
        <p className="site-footer__brand"><a className="wordmark" href="/">Bluff</a><span className="muted">Possible, never a verdict.</span></p>
        <nav className="site-nav" aria-label="Footer">
          <a className="link" href="/how-it-works">How it works</a>
          <a className="link" href="/faq">Questions</a>
          <a className="link" href="/privacy">Privacy policy</a>
          <a className="link" href="/terms">Terms</a>
        </nav>
      </div>
    </footer>
  );
}

// The steps on the landing and pricing pages. The install page has its own, which marks the current step.
export function GettingStartedSteps() {
  return (
    <ol className="steps">
      <li className="card step">
        <h3>Create your account</h3>
        <p>Sign up on this site.</p>
      </li>
      <li className="card step">
        <h3>Pay for your subscription</h3>
        <p>Payment is handled by Stripe.</p>
      </li>
      <li className="card step">
        <h3>Install the extension</h3>
        <p>Add it to Chrome from the <a className="link" href={CHROME_WEB_STORE_URL}>Chrome Web Store</a>.</p>
      </li>
      <li className="card step">
        <h3>Sign in to the extension</h3>
        <p>Use the same account, then start listening on the tab you choose.</p>
      </li>
    </ol>
  );
}
