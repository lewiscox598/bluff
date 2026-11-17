// /listen: the web app's listening page (task P4-10; docs/PHASE4_PLAN.md "Web app", docs/WEB_APP.md). Hidden
// (404) unless BLUFF_WEBAPP is "on", and signed-in users only. Server-rendered; the sharing, the API connection
// and the notes are a client component, so its script carries the CSP nonce. Only this page may share a tab and
// use the microphone (proxy.js).
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { apiUrl, webappOn } from '../../lib/practise.js';
import { currentUser, sessionKey, siteOrigin } from '../../lib/server.js';
import { SESSION_COOKIE, csrfToken } from '../../lib/session.js';
import { ListenApp } from './listen-app.jsx';
import './listen.css';

export const metadata = { title: 'Listen | Bluff' };

export default async function Page({ searchParams }) {
  if (!webappOn()) notFound();
  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!currentUser(cookieValue)) redirect(`${siteOrigin()}/log-in`);
  const api = apiUrl();
  const problem = (await searchParams)?.problem === 'token' ? 'Bluff could not get ready to listen just now. Please try again.' : null;
  return (
    <>
      <SiteHeader signedIn csrf={csrfToken(cookieValue, sessionKey())} current="/listen" />
      <main id="main" className="wrap page-title listen">
        <h1>Listen in your browser</h1>
        <p className="lead">Share a tab with Bluff, and it writes a short note beside any step in the argument that may be weak. Bluff doesn’t check facts or detect lies.</p>
        {problem && <p className="card listen__problem" role="alert">{problem}</p>}
        {api
          ? <ListenApp apiUrl={api} csrf={csrfToken(cookieValue, sessionKey())} />
          : <p className="card listen__problem" role="alert">The web app is not set up on this site yet.</p>}
      </main>
      <SiteFooter />
    </>
  );
}
