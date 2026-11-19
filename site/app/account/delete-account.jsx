'use client';
// "Delete account" (task P3-10c): a first button opens the confirmation, where the user types DELETE; only
// then is the final button enabled. The POST carries the CSRF token; on success the browser goes to
// /account/deleted. If the Stripe cancel fails, nothing is deleted and the page says so.
import { useState } from 'react';

// deletedUrl (task P4-17): where to go once deleted; the bare page for the phone app asks for the deleted page
// without its site links. Only these two fixed addresses are ever passed.
export function DeleteAccount({ csrf, deletedUrl = '/account/deleted' }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function remove() {
    setBusy(true);
    setProblem('');
    const response = await fetch('/account/delete', {
      method: 'POST', headers: { 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'DELETE' }),
    }).catch(() => null);
    if (response?.ok) { window.location.assign(deletedUrl); return; }
    const body = await response?.json().catch(() => ({}));
    setBusy(false);
    setProblem(body?.cancelled
      ? 'Your subscription was cancelled, but the deletion could not finish. Please try again.'
      : 'The deletion could not finish, and nothing was deleted. Please try again later.');
  }
  if (!open) {
    return <button className="button button--outline" type="button" onClick={() => setOpen(true)}>Delete account</button>;
  }
  return (
    <div className="stack">
      <p className="card__note">This cancels any subscription at once and deletes your account, listening time and consent records. It cannot be undone.</p>
      <label htmlFor="confirm-delete">Type DELETE to confirm</label>
      <input id="confirm-delete" className="input" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      <div className="actions">
        <button className="button" type="button" disabled={typed !== 'DELETE' || busy} onClick={remove}>Delete my account permanently</button>
        <button className="button button--outline" type="button" onClick={() => { setOpen(false); setTyped(''); }}>Keep my account</button>
      </div>
      {problem && <p className="card__note" role="alert">{problem}</p>}
    </div>
  );
}
