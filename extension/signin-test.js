// Test-only page for plan task 2: proves launchWebAuthFlow with PKCE against the External ID tenant.
// Lewis opens chrome-extension://<id>/signin-test.html and signs in himself. The page shows only
// non-secret claims, never the token itself. "Copy access token" is for infra/README.md step 2's
// local check, which also never prints it.
import { signIn as signInFlow } from './sign-in.js';

const out = document.getElementById('out');
const show = (lines) => { out.textContent = lines.join('\n'); };

async function signIn(interactive) {
  const { expiresIn, refreshToken, claims: c } = await signInFlow(interactive);
  show([
    `${interactive ? 'Signed in' : 'Renewed silently'} at ${new Date().toLocaleTimeString('en-GB')}.`,
    `Refresh token returned: ${refreshToken ? 'yes (not kept)' : 'no'}`,
    `Token lasts: ${Math.round(expiresIn / 60)} minutes`,
    `Claims: ver ${c.ver}, aud ${c.aud}, scp ${c.scp}, iss ${c.iss}`,
  ]);
}

const run = (fn) => () => fn().catch((error) => show([`Failed: ${error.message}`]));

document.getElementById('sign-in').addEventListener('click', run(() => signIn(true)));
document.getElementById('renew').addEventListener('click', run(() => signIn(false)));
document.getElementById('copy').addEventListener('click', run(async () => {
  const { accessToken } = await chrome.storage.session.get('accessToken');
  if (!accessToken) throw new Error('No token yet. Sign in first.');
  await navigator.clipboard.writeText(accessToken);
  show(['Access token copied. Run the check in step 2, then copy something else to clear the clipboard.']);
}));
document.getElementById('sign-out').addEventListener('click', run(async () => {
  await chrome.storage.session.remove(['accessToken', 'expiresAt']);
  show(['Token forgotten.']);
}));
