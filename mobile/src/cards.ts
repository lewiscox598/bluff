// Flags from the API as cards on the phone (task P4-14), with the same words as the web app's notes
// (site/app/listen/listen-app.jsx, site/lib/labels.js): "Possible <name>", the quote, the reason, the
// confidence in words and the time since listening started. Pure, for tests.

export const LOWER_BELOW = 80; // as extension/labels.js: the word changes at 80% unless the verifier labelled it
export const TRANSCRIPT_NOTE = 'Automatic transcript, may contain errors.'; // as extension/share.js
export const MADE_BY_AI = 'Made by AI (Bluff): notes can be wrong.';

export type Flag = { id: number; fallacy: string; quote: string; explanation?: string; confidence: number; label?: 'fairly' | 'less'; family?: string; sinceStart?: number };
export type Card = { id: number; title: string; quote: string; reason: string; sure: string; lower: boolean; when: string | null };

export function confidenceLabel(confidence: number, label?: string) {
  const percent = Math.round(confidence * 100);
  const lower = label === 'fairly' ? false : label === 'less' ? true : percent < LOWER_BELOW;
  return { text: `${lower ? 'Less sure' : 'Fairly sure'} · ${percent}%`, lower };
}

export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

// A flag the API sent, checked: anything malformed is left out rather than shown half-made.
export function isFlag(f: unknown): f is Flag {
  const x = f as Flag;
  return typeof x?.id === 'number' && typeof x.fallacy === 'string' && x.fallacy !== '' && typeof x.quote === 'string' && typeof x.confidence === 'number';
}

export function cardOf(f: Flag): Card {
  const c = confidenceLabel(f.confidence, f.label);
  return { id: f.id, title: `Possible ${f.fallacy}`, quote: f.quote, reason: f.explanation ?? '', sure: c.text, lower: c.lower, when: typeof f.sinceStart === 'number' ? `At ${clock(f.sinceStart)}` : null };
}

// The list shown: newest first, a repeated id replaced, a retracted one removed.
export function withFlags(cards: Card[], flags: unknown[], sinceStart: number): Card[] {
  const fresh = flags.filter(isFlag).map((f) => cardOf({ ...f, sinceStart: f.sinceStart ?? sinceStart }));
  const ids = new Set(fresh.map((c) => c.id));
  return [...fresh.reverse(), ...cards.filter((c) => !ids.has(c.id))];
}
export const withoutCard = (cards: Card[], id: number) => cards.filter((c) => c.id !== id);
