// Security item 7 (task P3-12s): the privacy page's processor list matches what the code actually talks to.
// Every host named in run-time code (comments left out), and every dependency that can make requests, maps to
// a processor on the list, or is known not to send data anywhere; and every processor listed is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

// Host -> processor, or null when no data is sent there.
const HOSTS = {
  'api.elevenlabs.io': 'ElevenLabs',
  'bluffauth.ciamlogin.com': 'Microsoft Entra External ID', // sign-in and its keys
  'vault.azure.net': 'Microsoft Azure', // Key Vault, for the site's signing (credential.js)
  'bluff-api-3e5ed6.azurewebsites.net': 'Microsoft Azure', // Bluff's own API, on App Service
  'bluff-site-3e5ed6.azurewebsites.net': 'Microsoft Azure', // Bluff's own site, on App Service
  // The site's address (task P4-07): served by the same App Service app. Cloudflare only answers the DNS
  // lookup (its proxy is off), so no request data goes to Cloudflare.
  'callbluff.app': 'Microsoft Azure',
  'ijmnaofgeenpabmhgglmpcibjnepacgf.chromiumapp.org': null, // Chrome catches this sign-in redirect itself
  'www.w3.org': null, // the SVG namespace name, not a request
  '127.0.0.1': null, // the local API, development copies only (dev/)
  'www.youtube.com': null, // a link to the moment, written into a shared card (share.js); nothing is sent there
  'youtu.be': null, // the same, for short YouTube addresses
  'iptc.org': null, // XMP namespace names in a card image's AI marking (share.js); not requests
  'cv.iptc.org': null,
  'ns.adobe.com': null,
  x: null, // a placeholder base for parsing a request path (billing.js)
  // Links on the site a reader may follow; Bluff sends nothing there (task P4-04).
  'hansard.parliament.uk': null, // each example's source (how-it-works/examples.js)
  'www.parliament.uk': null, // the Open Parliament Licence's page
  'intruth-beta.vercel.app': null, // the FAQ's comparisons, each tool's own page
  'bsmeter.ai': null,
  'logiclenshome.web.app': null,
  'www.logicalfallacies.org': null,
};
// Run-time dependencies -> the processor their requests go to, or null for none.
const DEPENDENCIES = {
  '@anthropic-ai/sdk': 'Anthropic',
  stripe: 'Stripe',
  pg: 'Microsoft Azure', // the database, Azure Database for PostgreSQL
  '@azure/msal-node': 'Microsoft Entra External ID', // the site's code exchange
  jose: 'Microsoft Entra External ID', // fetches the tenant's signing keys
  ws: null, // the API's own websocket server, and the client to api.elevenlabs.io above
  next: null, react: null, 'react-dom': null, // telemetry is off (NEXT_TELEMETRY_DISABLED=1)
};

function runtimeFiles() {
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return ['node_modules', '.next', 'eval', 'test', 'scripts', 'screenshots', 'dev'].includes(e.name) ? [] : walk(rel);
    return /\.(js|jsx|html|json)$/.test(e.name) && !/\.(test|live)\.js$|package(-lock)?\.json$|^check-/.test(e.name) ? [rel] : [];
  });
  return [...walk('proxy'), ...walk('site/app'), ...walk('site/lib'), ...walk('extension')];
}

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

test('every host the code names, and every dependency that sends data, is a listed processor or sends nothing', () => {
  const used = new Set();
  const unknown = [];
  for (const file of runtimeFiles()) {
    for (const [, host] of withoutComments(read(file)).matchAll(/(?:https?|wss?):\/\/([A-Za-z0-9.-]+)/g)) {
      if (!(host in HOSTS)) unknown.push(`${file}: ${host}`);
      else if (HOSTS[host]) used.add(HOSTS[host]);
    }
  }
  assert.deepEqual(unknown, [], 'a host that is not mapped to a processor');
  for (const pkg of ['proxy/package.json', 'site/package.json']) {
    for (const dep of Object.keys(JSON.parse(read(pkg)).dependencies)) {
      assert.ok(dep in DEPENDENCIES, `${pkg}: ${dep} is not mapped to a processor`);
      if (DEPENDENCIES[dep]) used.add(DEPENDENCIES[dep]);
    }
  }
  const page = read('site/app/privacy/page.jsx');
  const listed = [...page.split('id="processors"')[1].split('</section>')[0].matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
  assert.deepEqual([...used].sort(), [...listed].sort(), 'the privacy page lists exactly the processors the code uses');
});
