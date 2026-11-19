// The getting-started checklist on the account page (task P4-05): install, sign in, accept the notice, try
// a video. Each step matches the extension as built (extension/panel.html: Sign in, the notice's
// "I understand", Start) and the install guide (app/install/page.jsx).
export const CHECKLIST = [
  { title: 'Install the extension', text: 'Add Bluff to Chrome on your computer.', href: '/install', link: 'The install guide, step by step' },
  { title: 'Sign in to the extension', text: 'Open Bluff from the Chrome toolbar and press Sign in, with this same account. The panel then shows the address you signed in with.' },
  { title: 'Read the notice', text: 'The first time you start, Bluff shows what is sent while it listens, and to whom. Pressing “I understand” records that you have read it and starts listening.' },
  { title: 'Try a video', text: 'Open a debate or an interview in a tab, open Bluff there and press “Start listening to this tab”. Possible weak steps show in the panel as they are spoken.' },
];
