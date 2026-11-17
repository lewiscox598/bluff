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
