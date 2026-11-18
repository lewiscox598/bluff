// The privacy page's list of other kinds of note switched on (task P4-22) must be exactly the kinds that
// infra/deploy.sh switches on, so the page and the deployed API cannot drift apart again.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { kindsSettings } from '../../proxy/analyser.js';
import { kindsIn } from '../../proxy/fallacies.js';

test('the privacy page lists exactly the kinds deploy.sh switches on, each as possible, never a verdict', () => {
  const deploy = readFileSync(new URL('../../infra/deploy.sh', import.meta.url), 'utf8');
  const kinds = deploy.match(/^KINDS="([^"]*)"$/m)?.[1];
  assert.ok(kinds !== undefined, 'deploy.sh sets KINDS');
  const on = kindsIn(kindsSettings({ BLUFF_KINDS: kinds }).listening).map((k) => k.name).sort();
  const page = readFileSync(new URL('../app/privacy/page.jsx', import.meta.url), 'utf8');
  const section = page.split('id="kinds-heading"')[1].split('</section>')[0];
  const listed = [...section.matchAll(/<li data-kind="([^"]+)">/g)].map((m) => m[1]).sort();
  assert.deepEqual(listed, on);
  assert.match(section, /only a possible weak step, not a verdict/);
  assert.match(section, /doesn’t check facts/);
});
