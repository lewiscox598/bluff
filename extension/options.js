// Options page (plan task 5): Lewis pastes the test pass, which is kept in chrome.storage.local.
// The saved pass is never read back into the page, shown or logged; the page only says whether one is saved.
const input = document.getElementById('pass');
const status = document.getElementById('status');

async function showState() {
  const { testPass } = await chrome.storage.local.get('testPass');
  status.textContent = testPass ? 'A test pass is saved.' : 'No test pass is saved.';
}

document.getElementById('save').addEventListener('click', async () => {
  const value = input.value.trim();
  input.value = '';
  if (!/^[0-9a-f]{64}$/.test(value)) {
    status.textContent = 'That does not look like a test pass (64 characters, 0 to 9 and a to f). Nothing was saved.';
    return;
  }
  await chrome.storage.local.set({ testPass: value });
  await showState();
});

document.getElementById('forget').addEventListener('click', async () => {
  await chrome.storage.local.remove('testPass');
  await showState();
});

showState();

// Development copies only: dev/local-api.js is left out of the published build, so there the import fails
// and this section stays hidden.
import('./dev/local-api.js').then(async ({ LOCAL_API_URL }) => {
  const box = document.getElementById('local');
  document.getElementById('local-address').textContent = LOCAL_API_URL;
  box.checked = (await chrome.storage.local.get('useLocalApi')).useLocalApi === true;
  box.addEventListener('change', () => chrome.storage.local.set({ useLocalApi: box.checked }));
  document.getElementById('dev').hidden = false;
  const { addBillingButtons } = await import('./dev/billing.js');
  addBillingButtons(document.getElementById('dev'), status);
}).catch(() => {});
