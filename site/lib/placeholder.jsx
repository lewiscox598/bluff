// A page that holds a route until its real page exists: sign-up and log-in until sign-in is built (task 2),
// privacy and terms until task 10. It has no forms and collects nothing.
import { SiteFooter, SiteHeader } from './chrome.jsx';
import './placeholder.css';

export function Placeholder({ title, message, current }) {
  return (
    <>
      <SiteHeader current={current} />
      <main id="main" className="wrap page-title">
        <h1>{title}</h1>
        <p className="lead">{message}</p>
        <p className="placeholder__back"><a className="link" href="/">Back to the home page</a></p>
      </main>
      <SiteFooter />
    </>
  );
}
