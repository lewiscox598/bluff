// Reads docs/FALLACIES.md, the single source for the fallacy definitions, so the analyser prompt
// is built from the same text people read. Only the definition, conditions and lookalikes are
// used. Sources stay in the document.

import { readFileSync } from 'node:fs';

const DOC_URL = new URL('../docs/FALLACIES.md', import.meta.url);

export function parseFallacies(markdown) {
  return markdown.split(/^## /m).slice(1).map((section) => {
    const [heading, ...rest] = section.split('\n');
    const body = rest.join('\n');
    const definition = body.match(/^\*\*Definition:\*\* (.+)$/m)?.[1];
    const notThis = body.match(/^\*\*Not this fallacy:\*\* (.+)$/m)?.[1];
    const conditionsBlock = body.match(/^\*\*Conditions:\*\*\n((?:\d+\. .+\n?)+)/m)?.[1] ?? '';
    const conditions = conditionsBlock.trim().split('\n').filter(Boolean).map((line) => line.replace(/^\d+\. /, ''));
    if (!definition || !notThis || conditions.length === 0) {
      throw new Error(`docs/FALLACIES.md: the section "${heading.trim()}" is missing a definition, conditions or lookalikes`);
    }
    return { name: heading.trim(), definition, conditions, notThis };
  });
}

export const FALLACY_DEFINITIONS = parseFallacies(readFileSync(DOC_URL, 'utf8'));
export const FALLACIES = FALLACY_DEFINITIONS.map((f) => f.name);

// The definitions as they appear in the prompt.
export function definitionsForPrompt(definitions = FALLACY_DEFINITIONS) {
  return definitions.map((f) => [
    `${f.name}: ${f.definition}`,
    'All of these must hold:',
    ...f.conditions.map((c, i) => `  ${i + 1}. ${c}`),
    `Not this fallacy: ${f.notThis}`,
  ].join('\n')).join('\n\n');
}
