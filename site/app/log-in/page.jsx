// Log in (task P3-09b), from design/mockups/06-log-in.html. The tenant's own page takes the email address
// and password; this page only sends the browser there, through /auth/log-in.
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import '../../lib/forms.css';
import { MarginQuote } from '../../lib/margin-quote.jsx';

export const metadata = { title: 'Log in | Bluff' };

const PROBLEMS = {
  'sign-in': 'That sign-in did not complete. Please try again.',
  unavailable: 'Sign-in is not available just now. Please try again later.',
  deleted: 'This account is being deleted. Its sign-in is removed within a month; after that you can create a new account.',
};

export default async function Page({ searchParams }) {
  const problem = PROBLEMS[(await searchParams)?.problem];
  return (
    <>
      <SiteHeader current="/log-in" />
      <main id="main" className="form-page with-margin">
        <h1>Log in</h1>
        <p className="lead">Use the email address and password you chose when you created your account.</p>
        {problem && <p className="card form-problem" role="alert">{problem}</p>}
        <div className="card form-card">
          <p>You enter them on Bluff’s sign-in page, run by Microsoft. Bluff never sees your password.</p>
          <a className="button form-submit" href="/auth/log-in">Log in</a>
        </div>
        <p className="form-after">No account yet? <a className="link" href="/sign-up">Create your account</a></p>
        <MarginQuote name="log-in" />
      </main>
      <SiteFooter />
    </>
  );
}
