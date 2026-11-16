// Development copies only, like the rest of this folder (left out of the published build). Two buttons on
// the options page for Stripe test mode (plan task 8): they ask the API for a Checkout or customer portal
// page for the test user, with the saved test pass, and open it in a new tab. Real billing comes with the
// site (task 9).
import { LOCAL_API_URL } from './local-api.js';

const HOSTED_API = 'https://bluff-api-3e5ed6.azurewebsites.net';
const LOCAL_API = LOCAL_API_URL.replace(/^ws:/, 'http:');
const STRIPE_PAGE = /^https:\/\/(checkout|billing)\.stripe\.com\//; // nothing else is opened

export function addBillingButtons(section, status) {
  for (const [label, path] of [['Subscribe (test)', '/billing/checkout'], ['Manage subscription (test)', '/billing/portal']]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.addEventListener('click', async () => {
      const { testPass, useLocalApi } = await chrome.storage.local.get(['testPass', 'useLocalApi']);
      if (!testPass) { status.textContent = 'Save the test pass first.'; return; }
      try {
        const response = await fetch(`${useLocalApi === true ? LOCAL_API : HOSTED_API}${path}`, {
          method: 'POST', headers: { Authorization: `Bearer ${testPass}` },
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !STRIPE_PAGE.test(body.url ?? '')) {
          status.textContent = `Billing: ${body.error ?? `the API answered ${response.status}`}.`;
          return;
        }
        await chrome.tabs.create({ url: body.url });
      } catch {
        status.textContent = 'Billing: could not reach the API.';
      }
    });
    section.append(button);
  }
}
