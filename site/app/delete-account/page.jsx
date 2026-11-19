// Delete your account (task P4-17): the page the phone app's "Delete account" opens, and the web link for
// Google Play's account deletion form. It has no site links, pricing or Subscribe, so nothing on it leads
// on to payment (docs/STORE_PAYMENT_RULES.md). The deletion itself is the account page's own flow
// (DeleteAccount: the typed confirmation, then POST /account/delete, which cancels at Stripe first).
// Signed out, it goes to sign-in, which comes back here (lib/server.js SIGN_IN_RETURNS, key "delete").
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { BareHeader } from '../../lib/chrome.jsx';
import { sessionKey, siteOrigin, currentUser } from '../../lib/server.js';
import { SESSION_COOKIE, csrfToken } from '../../lib/session.js';
import { DeleteAccount } from '../account/delete-account.jsx';
import '../../lib/forms.css';
import '../account/account.css';

export const metadata = { title: 'Delete your Bluff account | Bluff' };

export default async function Page() {
  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value;
  const uid = currentUser(cookieValue);
  if (!uid) redirect(`${siteOrigin()}/auth/log-in?next=delete`); // absolute on BLUFF_SITE_URL, as /account does
  const csrf = csrfToken(cookieValue, sessionKey());
  return (
    <>
      <BareHeader />
      <main id="main" className="wrap page-title">
        <h1>Delete your Bluff account</h1>
        <div className="stack">
          <section className="card" aria-labelledby="what-heading">
            <h2 id="what-heading">What deleting does</h2>
            {/* lib/deletion.js: Stripe cancel first, then delete_account (006_account_deletion.sql, ON DELETE CASCADE) */}
            <p className="card__note">Deleting your account cancels any subscription at once, so you are not charged again. It deletes your account, your subscription record, your listening time and your consent records, for the website, the Chrome extension and the phone app alike. Bluff never stored audio or transcripts.</p>
            {/* Decision 7 (docs/PHASE3_PLAN.md): the Microsoft sign-in account is removed by hand */}
            <p className="card__note">Your sign-in (your email address and password on Bluff’s sign-in page, run by Microsoft) is removed by hand within a month. Until then it cannot be used.</p>
            <DeleteAccount csrf={csrf} deletedUrl="/account/deleted?bare=1" />
          </section>
        </div>
      </main>
    </>
  );
}
