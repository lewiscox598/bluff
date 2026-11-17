// infra/deploy.sh's verifier settings (task P3-13d): kept as variables at the top, set as plain app settings,
// read back after the deploy, and values the API accepts at start.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { verifierSettings } from './verifier.js';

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
