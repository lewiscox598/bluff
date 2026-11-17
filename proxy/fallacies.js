// Reads docs/FALLACIES.md, the single source for the fallacy definitions, so the analyser prompt
// is built from the same text people read. Only the definition, conditions and lookalikes are
// used. Sources stay in the document.

import { readFileSync } from 'node:fs';

const DOC_URL = new URL('../docs/FALLACIES.md', import.meta.url);
// Task P4-22: other kinds of possible weak step, in the same format, each with a **Kind:** (its family).
const KINDS_URL = new URL('../docs/BEYOND_FALLACIES.md', import.meta.url);
export const FAMILIES = ['dodging', 'tactics', 'unsupported', 'loaded'];

export function parseFallacies(markdown, source = 'docs/FALLACIES.md') {
  return markdown.split(/^## /m).slice(1).map((section) => {
    const [heading, ...rest] = section.split('\n');
    const body = rest.join('\n');
    const definition = body.match(/^\*\*Definition:\*\* (.+)$/m)?.[1];
    const notThis = body.match(/^\*\*Not this(?: fallacy)?:\*\* (.+)$/m)?.[1];
    const family = body.match(/^\*\*Kind:\*\* (.+)$/m)?.[1];
    const conditionsBlock = body.match(/^\*\*Conditions:\*\*\n((?:\d+\. .+\n?)+)/m)?.[1] ?? '';
    const conditions = conditionsBlock.trim().split('\n').filter(Boolean).map((line) => line.replace(/^\d+\. /, ''));
    if (!definition || !notThis || conditions.length === 0) {
      throw new Error(`${source}: the section "${heading.trim()}" is missing a definition, conditions or lookalikes`);
    }
    return { name: heading.trim(), definition, conditions, notThis, ...(family ? { family } : {}) };
  });
}

export const FALLACY_DEFINITIONS = parseFallacies(readFileSync(DOC_URL, 'utf8'));
export const FALLACIES = FALLACY_DEFINITIONS.map((f) => f.name);

// The other kinds (task P4-22): every one names a family from FAMILIES.
export const KIND_DEFINITIONS = parseFallacies(readFileSync(KINDS_URL, 'utf8'), 'docs/BEYOND_FALLACIES.md');
for (const k of KIND_DEFINITIONS) {
  if (!FAMILIES.includes(k.family)) throw new Error(`docs/BEYOND_FALLACIES.md: "${k.name}" has no known **Kind:** (${FAMILIES.join(', ')})`);
}
export const KINDS = KIND_DEFINITIONS.map((k) => k.name);
// Every name a note may carry, the twelve first; and a name's family ('fallacy' for the twelve).
export const ALL_NAMES = [...FALLACIES, ...KINDS];
export const familyOf = (name) => KIND_DEFINITIONS.find((k) => k.name === name)?.family ?? (FALLACIES.includes(name) ? 'fallacy' : null);
// The kinds the settings name: whole families, or single kinds by their exact name.
export const kindsIn = (families) => KIND_DEFINITIONS.filter((k) => families.includes(k.family) || families.includes(k.name));

// The definitions as they appear in the prompt.
export function definitionsForPrompt(definitions = FALLACY_DEFINITIONS) {
  return definitions.map((f) => [
    `${f.name}: ${f.definition}`,
    'All of these must hold:',
    ...f.conditions.map((c, i) => `  ${i + 1}. ${c}`),
    `${f.family ? 'Not this' : 'Not this fallacy'}: ${f.notThis}`,
  ].join('\n')).join('\n\n');
}
