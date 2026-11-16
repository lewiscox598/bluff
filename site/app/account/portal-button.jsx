'use client';
// Opens Stripe Checkout or the customer portal (tasks P3-09b and P3-14). The POST carries the session's CSRF
// token in a header; the answer is { url }, which this opens. A plain form could not follow the redirect to
// Stripe under the site's form-action 'self' policy.
import { useState } from 'react';

const PROBLEMS = {
  portal: { 409: 'There is no subscription to manage yet.', other: 'The payment portal could not be opened just now.' },
  checkout: { 409: 'You already have a subscription. Manage it below.', other: 'Checkout could not be opened just now.' },
};

export function BillingButton({ csrf, kind = 'portal', primary = false, children }) {
  const [problem, setProblem] = useState('');
  async function open() {
    setProblem('');
    const response = await fetch(`/account/${kind}`, { method: 'POST', headers: { 'X-CSRF-Token': csrf } }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    if (response?.ok && body?.url) { window.location.assign(body.url); return; }
    setProblem(PROBLEMS[kind][response?.status] ?? PROBLEMS[kind].other);
  }
  return (
    <>
      <button className={primary ? 'button' : 'button button--outline'} type="button" onClick={open}>{children}</button>
      {problem && <p className="card__note" role="alert">{problem}</p>}
    </>
  );
}

export const PortalButton = (props) => <BillingButton {...props} kind="portal" />;
