// Parts of the privacy and terms pages (plan task 10). A Draft block holds a legal judgement that is not
// made yet: it carries data-draft="legal" and a visible "For Lewis to decide" label, and the site tests and
// the screenshot script check that every such block is shown.
import { SiteFooter, SiteHeader } from './chrome.jsx';
import './legal.css';

export function Draft({ id, title, children }) {
  return (
    <div className="draft" data-draft="legal" id={id}>
      <p className="draft__label">For Lewis to decide: {title}</p>
      {children}
    </div>
  );
}

export function LegalPage({ title, current, updated, children }) {
  return (
    <>
      <SiteHeader current={current} />
      <main id="main" className="wrap page-title">
        <h1>{title}</h1>
        <Draft id="status" title="this whole page">
          <p>This is a draft. It describes what Bluff does today and marks every legal point that is still open. It has not been reviewed and is not legal advice. Last changed {updated}.</p>
        </Draft>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
