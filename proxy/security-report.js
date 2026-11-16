// Prints the security coverage report (security-coverage.js, task P3-12s): for each item of the plan's
// security table, each check, its status and its tests, then every gap and partial check with its note, and the
// live tests the orchestrator runs. Reads files only. Run by infra/security-pass.sh.
import { readdirSync } from 'node:fs';
import { ITEMS, LIVE } from './security-coverage.js';

const counts = { covered: 0, partial: 0, gap: 0, manual: 0 };
for (const { item, name, checks } of ITEMS) {
  console.log(`\n${item}. ${name}`);
  for (const { check, status, tests } of checks) {
    counts[status] += 1;
    console.log(`  ${status.toUpperCase().padEnd(7)} ${check}`);
    for (const ref of tests) console.log(`            ${ref.split(': ')[0]}${ref.includes('.live.js') ? ' (live)' : ''}: ${ref.split(/: (.*)/s)[1]}`);
  }
}
console.log('\nNot fully tested:');
for (const { item, checks } of ITEMS) {
  for (const { check, status, note } of checks) if (status !== 'covered') console.log(`  [${status}] item ${item}, ${check}\n      ${note}`);
}
const live = readdirSync(new URL('./db/', import.meta.url)).filter((f) => f.endsWith('.live.js')).sort();
console.log(`\nLive tests (the orchestrator runs them against bluff_test with: ${LIVE}):\n  ${live.map((f) => `db/${f}`).join('\n  ')}`);
console.log(`\nChecks: ${counts.covered} covered, ${counts.partial} partial, ${counts.gap} gap, ${counts.manual} manual.`);
