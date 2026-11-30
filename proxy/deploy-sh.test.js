// infra/deploy.sh's verifier settings (task P3-13d): kept as variables at the top, set as plain app settings,
// read back after the deploy, and values the API accepts at start.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { verifierSettings } from './verifier.js';
import { fairSettings } from './review.js';

const source = readFileSync(new URL('../infra/deploy.sh', import.meta.url), 'utf8');

test('deploy.sh sets the verifier from variables at its top, reads them back, and the API accepts them', () => {
  const verifier = source.match(/^VERIFIER=(\w+)$/m)?.[1];
  const floor = source.match(/^PROPOSER_FLOOR=([\d.]+)$/m)?.[1];
  assert.equal(verifier, 'sonnet');
  assert.equal(floor, '0.6');
  assert.ok(source.indexOf('VERIFIER=sonnet') < source.indexOf('source "$ROOT/infra/common.sh"'), 'near the top, before any work');
  assert.match(source, /"BLUFF_VERIFIER=\$VERIFIER" \\\n {2}"BLUFF_PROPOSER_FLOOR=\$PROPOSER_FLOOR" \\/);
  assert.match(source, /--query "\[\?name=='BLUFF_VERIFIER' \|\| name=='BLUFF_PROPOSER_FLOOR'\]\.\[name, value\]"/);
  assert.match(source, /STOP: the app's verifier settings are not \$VERIFIER and \$PROPOSER_FLOOR/);
  assert.deepEqual(verifierSettings({ BLUFF_VERIFIER: verifier, BLUFF_PROPOSER_FLOOR: floor }), { mode: 'sonnet', model: 'claude-sonnet-5-5', floor: 0.6 });
  assert.doesNotMatch(source, /BLUFF_VERIFIER=\$\(ref /, 'not a Key Vault reference');
});

test('deploy.sh sets the fair version (task P4-18) from a variable at its top, on since Lewis approved it, and reads it back', () => {
  const fair = source.match(/^FAIR=(\w+)$/m)?.[1];
  assert.equal(fair, 'on', 'on since Lewis approved the wording (2026-11-17)');
  assert.ok(source.indexOf('FAIR=on') < source.indexOf('source "$ROOT/infra/common.sh"'), 'near the top, before any work');
  assert.match(source, /"BLUFF_PROPOSER_FLOOR=\$PROPOSER_FLOOR" \\\n {2}"BLUFF_FAIR=\$FAIR" \\/);
  assert.match(source, /--query "\[\?name=='BLUFF_FAIR'\]\.\[name, value\]"/);
  assert.match(source, /grep -qx "BLUFF_FAIR\t\$FAIR"/);
  assert.match(source, /STOP: the app's fair-version setting is not \$FAIR/);
  assert.equal(fairSettings({ BLUFF_FAIR: fair }), true);
  assert.equal(fairSettings({ BLUFF_FAIR: 'off' }), false, 'switching it off gives a value the API accepts');
  assert.doesNotMatch(source, /BLUFF_FAIR=\$\(ref /, 'not a Key Vault reference');
});

test('deploy.sh and deploy-site.sh switch practise mode (task P4-21) on together, and the origin is one the API accepts', async () => {
  const { siteOrigin } = await import('./api.js');
  const site = readFileSync(new URL('../infra/deploy-site.sh', import.meta.url), 'utf8');
  assert.equal(source.match(/^PRACTISE=(\w+)$/m)?.[1], 'on', 'deploy.sh: on since Lewis ran the tenant script (2026-11-17)');
  assert.equal(site.match(/^PRACTISE=(\w+)$/m)?.[1], 'on', 'deploy-site.sh: on too');
  assert.match(source, /SITE_ORIGIN=""\n\{ \[ "\$PRACTISE" = on \] \|\| \[ "\$WEBAPP" = on \]; \} && SITE_ORIGIN="https:\/\/callbluff\.app,https:\/\/bluff-site-\$SUFFIX\.azurewebsites\.net"/, 'the origins only when on: the domain, and the old address while it serves (P4-07)');
  assert.match(source, /"BLUFF_SITE_ORIGIN=\$SITE_ORIGIN" \\/);
  assert.match(source, /--query "\[\?name=='BLUFF_SITE_ORIGIN'\]\.\[name, value\]"/);
  assert.match(source, /STOP: the app's website-origin setting is not/);
  assert.equal(siteOrigin(''), null, 'off: the API accepts only the extension');
  assert.deepEqual(siteOrigin('https://callbluff.app,https://bluff-site-3e5ed6.azurewebsites.net'), ['https://callbluff.app', 'https://bluff-site-3e5ed6.azurewebsites.net'], 'on: a value the API accepts');
  assert.match(site, /"BLUFF_PRACTISE=\$PRACTISE" \\\n {2}"BLUFF_API_URL=wss:\/\/bluff-api-\$SUFFIX\.azurewebsites\.net" \\/);
  assert.match(site, /\/practise answered \$practise_code, not 404/, 'checked after the deploy while off');
});

test('deploy.sh sets the other kinds of note (task P4-22), as Lewis approved, and reads them back', async () => {
  const { kindsSettings } = await import('./analyser.js');
  const kinds = source.match(/^KINDS="([^"]*)"$/m)?.[1];
  const practise = source.match(/^PRACTISE_KINDS="([^"]*)"$/m)?.[1];
  assert.equal(kinds, 'dodging,unsupported,loaded,slogan instead of a reason,false urgency,bandwagon appeal', 'listening, as Lewis approved on 2026-11-17 and 2026-11-29');
  assert.equal(practise, '');
  const { kindsIn } = await import('./fallacies.js');
  const on = kindsSettings({ BLUFF_KINDS: kinds, BLUFF_PRACTISE_KINDS: practise });
  assert.deepEqual(kindsIn(on.listening).map((k) => k.name).sort(),
    ['bandwagon appeal', 'claim with no reason given', 'false urgency', 'loaded word', 'number without context', 'question dodging', 'slogan instead of a reason']);
  assert.deepEqual(on.practise, []);
  assert.deepEqual(kindsSettings({ BLUFF_PRACTISE_KINDS: 'loaded' }).practise, ['loaded'], 'the first planned value is accepted');
  assert.match(source, /"BLUFF_KINDS=\$KINDS" \\\n {2}"BLUFF_PRACTISE_KINDS=\$PRACTISE_KINDS" \\/);
  assert.match(source, /for pair in "BLUFF_KINDS:\$KINDS" "BLUFF_PRACTISE_KINDS:\$PRACTISE_KINDS" "BLUFF_MAP:\$MAP" "BLUFF_WEBAPP:\$WEBAPP"; do/);
  assert.equal(source.match(/^MAP=(\w+)$/m)?.[1], 'off', 'the argument map: off');
  assert.match(source, /"BLUFF_MAP=\$MAP" \\/);
  assert.match(source, /STOP: the app's \$name is/);
});

test('the web app (task P4-09) is on in both scripts, and the website origin follows practise or the web app', () => {
  const site = readFileSync(new URL('../infra/deploy-site.sh', import.meta.url), 'utf8');
  assert.equal(source.match(/^WEBAPP=(\w+)$/m)?.[1], 'on');
  assert.equal(site.match(/^WEBAPP=(\w+)$/m)?.[1], 'on');
  assert.match(source, /\{ \[ "\$PRACTISE" = on \] \|\| \[ "\$WEBAPP" = on \]; \} && SITE_ORIGIN=/);
  assert.match(source, /"BLUFF_WEBAPP=\$WEBAPP" \\/);
  assert.match(source, /"BLUFF_MAP:\$MAP" "BLUFF_WEBAPP:\$WEBAPP"; do/, 'read back');
  assert.match(site, /"BLUFF_WEBAPP=\$WEBAPP" \\/);
  assert.match(site, /\/listen answered \$listen_code, not 404/);
});
