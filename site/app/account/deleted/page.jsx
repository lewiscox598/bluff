// After an account is deleted (task P3-10c; decision 7). Shown to anyone: it holds nothing about the user.
import { SiteFooter, SiteHeader } from '../../../lib/chrome.jsx';
import { Draft } from '../../../lib/legal.jsx';
import '../account.css';

export const metadata = { title: 'Account deleted | Bluff' };

export default function Page() {
  return (
    <>
      <SiteHeader current="/account" />
      <main id="main" className="wrap page-title">
        <h1>Your account has been deleted</h1>
        <div className="stack">
          <section className="card" aria-labelledby="gone-heading">
            <h2 id="gone-heading">What we have done</h2>
            {/* lib/deletion.js: Stripe cancel first, then delete_account (proxy/db/migrations/006_account_deletion.sql). */}
            <p>Any subscription was cancelled at Stripe straight away, so you will not be charged again.</p>
            {/* 006: the users row is deleted; ON DELETE CASCADE (001_schema.sql) removes subscriptions, usage and consents. */}
            <p>We deleted your account, your subscription record, your listening time and your consent records. Bluff never stored audio or transcripts.</p>
            {/* Decision 7 (docs/PHASE3_PLAN.md): the Microsoft sign-in account is removed by hand. */}
            <p>Your sign-in (the email address and password you use on Bluff’s sign-in page, run by Microsoft) is removed by hand within a month. Until then you cannot sign in with it.</p>
          </section>
          <Draft id="deletion-contact" title="the contact for questions about deletion">
            <p>Questions about your data: contact details to be added.</p>
          </Draft>
          <p><a className="link" href="/">Back to the home page</a></p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
