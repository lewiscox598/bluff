'use client';
// Opens the Stripe customer portal (task P3-09b). The POST carries the session's CSRF token in a header;
// the answer is { url }, which this opens. A plain form could not follow the redirect to Stripe under the
// site's form-action 'self' policy.
import { useState } from 'react';

export function PortalButton({ csrf, children }) {
  const [problem, setProblem] = useState('');
  async function open() {
    setProblem('');
    const response = await fetch('/account/portal', { method: 'POST', headers: { 'X-CSRF-Token': csrf } }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    if (response?.ok && body?.url) { window.location.assign(body.url); return; }
    setProblem(response?.status === 409 ? 'There is no subscription to manage yet.' : 'The payment portal could not be opened just now.');
  }
  return (
    <>
      <button className="button button--outline" type="button" onClick={open}>{children}</button>
      {problem && <p className="card__note" role="alert">{problem}</p>}
    </>
  );
}
