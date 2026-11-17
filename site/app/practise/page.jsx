// /practise: practise mode on the website (task P4-21; design: docs/P4-21_PRACTISE_MODE.md). Hidden (404)
// unless BLUFF_PRACTISE is "on", and signed-in users only. The page is server-rendered; the microphone, the
// API connection and the feedback are a client component, so its script carries the CSP nonce. Only this
// page may use the microphone (proxy.js), and only from this site.
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { SiteFooter, SiteHeader } from '../../lib/chrome.jsx';
import { apiUrl, practiseOn } from '../../lib/practise.js';
import { currentUser, sessionKey, siteOrigin } from '../../lib/server.js';
import { SESSION_COOKIE, csrfToken } from '../../lib/session.js';
import { PractiseApp } from './practise-app.jsx';
import './practise.css';

export const metadata = { title: 'Practise | Bluff' };

// Invented prompts, attributed to nobody: interview questions, debate motions and meeting points.
const PROMPTS = [
  'Why do you want this job, and why should we choose you over the other candidates?',
  'Tell us about a time you changed someone’s mind at work.',
  'Should the town build a bypass around the old high street?',
  'Should school start an hour later for teenagers?',
  'Should the council spend this year’s budget on the library or the swimming pool?',
  'Make the case for a four-day working week at your workplace.',
  'Argue that your team should move its weekly meeting online.',
  'Should our street be closed to cars on Sundays?',
];

export default async function Page({ searchParams }) {
  if (!practiseOn()) notFound();
  const cookieValue = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!currentUser(cookieValue)) redirect(`${siteOrigin()}/log-in`);
  const api = apiUrl();
  const problem = (await searchParams)?.problem === 'token' ? 'Bluff could not get ready to practise just now. Please try again.' : null;
  return (
    <>
      <SiteHeader signedIn csrf={csrfToken(cookieValue, sessionKey())} current="/practise" />
      <main id="main" className="wrap page-title practise">
        <h1>Practise out loud</h1>
        <p className="lead">Answer a question out loud. Afterwards Bluff points out where a step in your reasoning may be weak, and a stronger way to make your point.</p>
        {problem && <p className="card practise__problem" role="alert">{problem}</p>}
        {api
          ? <PractiseApp apiUrl={api} csrf={csrfToken(cookieValue, sessionKey())} prompts={PROMPTS} />
          : <p className="card practise__problem" role="alert">Practise mode is not set up on this site yet.</p>}
      </main>
      <SiteFooter />
    </>
  );
}
