// Spot it first, and your own patterns (task P4-20; design: docs/P4-20_SKILL_BUILDING.md). Pure functions:
// the panel keeps the marks in memory and the pattern counts in chrome.storage.local, and nothing here is ever
// sent anywhere. Off unless chrome.storage.local has spotItFirst: true, until Lewis signs off the wording.
//
// Times are seconds on the listening clock (the panel's elapsed count). A flag has sinceStart (where its words
// began, once the flag times are known) and arrivedAt (when the panel first saw it).

// The twelve, as the analyser names them (proxy/fallacies.js; a test keeps the two the same).
export const FALLACY_NAMES = ['ad hominem', 'straw man', 'false dilemma', 'slippery slope', 'appeal to authority', 'appeal to emotion',
  'circular reasoning', 'hasty generalisation', 'red herring', 'tu quoque', 'no true Scotsman', 'post hoc'];

export const BEFORE_S = 5; // a mark up to this long before the flagged words began still counts
export const EXTRA_AFTER_S = 30; // a mark with no flag arriving within this long after it is one Bluff didn't flag
export const KIND_WINDOW_S = 10; // the kind may be picked this long after the press
export const WEEKS = 12; // patterns are kept for this many weeks
export const ENOUGH = 3; // notes of one kind before a pattern line is shown

// Words the game never uses: it sets the person and Bluff side by side, and never scores either.
export const SCORE_WORDS = /\b(right|wrong|correct(ly)?|incorrect|scored?|points?|fail(ed|s)?|win|won|lose|lost|beat)\b/i;

// Which mark goes with which flag. Each flag (in the order they arrived) takes the earliest unused mark from
// BEFORE_S before its words began up to the moment it arrived. Returns { matches: [{ flagId, markId, sameKind }],
// missed: [flagId], extra: [markId] }. sameKind is null when no kind was picked.
export function matchMarks(marks, flags) {
  const used = new Set();
  const matches = [];
  const missed = [];
  const arrived = (f) => f.arrivedAt ?? f.sinceStart ?? 0;
  for (const flag of [...flags].sort((a, b) => arrived(a) - arrived(b))) {
    const from = Math.min(flag.sinceStart ?? arrived(flag), arrived(flag)) - BEFORE_S;
    const mark = marks.filter((m) => !used.has(m.id) && m.at >= from && m.at <= arrived(flag)).sort((a, b) => a.at - b.at)[0];
    if (mark) {
      used.add(mark.id);
      matches.push({ flagId: flag.id, markId: mark.id, sameKind: mark.kind ? mark.kind === flag.fallacy : null });
    } else missed.push(flag.id);
  }
  const extra = marks.filter((m) => !used.has(m.id) && !flags.some((f) => arrived(f) >= m.at && arrived(f) <= m.at + EXTRA_AFTER_S)).map((m) => m.id);
  return { matches, missed, extra };
}

// The comparison after listening, in time order. clock: seconds -> "12:04" (labels.js).
export function compareLines(result, flags, marks, clock) {
  const flag = (id) => flags.find((f) => f.id === id);
  const mark = (id) => marks.find((m) => m.id === id);
  const lines = [];
  for (const { flagId, markId, sameKind } of result.matches) {
    const f = flag(flagId);
    const m = mark(markId);
    let text = `You and Bluff both noticed the moment at ${clock(m.at)}.`;
    if (sameKind === true) text += ` You both heard a possible ${f.fallacy}.`;
    if (sameKind === false) text += ` You picked a possible ${m.kind}; Bluff noted a possible ${f.fallacy}.`;
    lines.push({ kind: 'both', at: m.at, text });
  }
  for (const id of result.missed) {
    const f = flag(id);
    lines.push({ kind: 'missed', at: f.sinceStart ?? f.arrivedAt ?? 0, text: `Bluff noted a possible ${f.fallacy} at ${clock(f.sinceStart ?? f.arrivedAt ?? 0)}. You didn't mark it.` });
  }
  for (const id of result.extra) {
    const m = mark(id);
    lines.push({ kind: 'extra', at: m.at, text: `You marked ${clock(m.at)}. Bluff didn't flag it. Bluff can miss things too: listen again if you like.` });
  }
  return lines.sort((a, b) => a.at - b.at);
}

// ---- Patterns: counts only, per week (Monday, UTC) and per kind. No quotes, notes, pages or times of day.

export function weekOf(ms) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday is 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}

const count = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);

// A store read from storage, kept to the allowed shape: { weeks: { 'YYYY-MM-DD': { kinds: { name: { noted, first,
// same } }, extra } } }. Anything else is dropped.
export function cleanStore(store) {
  const weeks = {};
  for (const [week, w] of Object.entries(store?.weeks ?? {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || typeof w !== 'object' || !w) continue;
    const kinds = {};
    for (const name of FALLACY_NAMES) {
      const k = w.kinds?.[name];
      if (k) kinds[name] = { noted: count(k.noted), first: count(k.first), same: count(k.same) };
    }
    weeks[week] = { kinds, extra: count(w.extra) };
  }
  return { weeks };
}

// Drops weeks older than WEEKS before now.
export function roll(store, nowMs) {
  const oldest = weekOf(nowMs - (WEEKS - 1) * 7 * 86400000);
  const weeks = Object.fromEntries(Object.entries(cleanStore(store).weeks).filter(([week]) => week >= oldest));
  return { weeks };
}

// Adds one session's result to the store, in the week it ended, and rolls old weeks off.
export function recordSession(store, result, flags, nowMs) {
  const clean = roll(store, nowMs);
  const week = weekOf(nowMs);
  const w = clean.weeks[week] ?? { kinds: {}, extra: 0 };
  const matched = new Map(result.matches.map((m) => [m.flagId, m]));
  for (const f of flags) {
    if (!FALLACY_NAMES.includes(f.fallacy)) continue;
    const k = w.kinds[f.fallacy] ?? { noted: 0, first: 0, same: 0 };
    k.noted += 1;
    const m = matched.get(f.id);
    if (m) { k.first += 1; if (m.sameKind) k.same += 1; }
    w.kinds[f.fallacy] = k;
  }
  w.extra += result.extra.length;
  clean.weeks[week] = w;
  return clean;
}

// The "Your patterns" lines, most noted first; ties in the analyser's order of the twelve.
export function patternLines(store) {
  const totals = {};
  let extra = 0;
  for (const w of Object.values(cleanStore(store).weeks)) {
    extra += w.extra;
    for (const [name, k] of Object.entries(w.kinds)) {
      const t = (totals[name] ??= { noted: 0, first: 0, same: 0 });
      t.noted += k.noted; t.first += k.first; t.same += k.same;
    }
  }
  const lines = Object.entries(totals).filter(([, t]) => t.noted > 0).sort((a, b) => b[1].noted - a[1].noted || FALLACY_NAMES.indexOf(a[0]) - FALLACY_NAMES.indexOf(b[0])).map(([name, t]) => ({
    name,
    text: t.noted < ENOUGH ? `Possible ${name}: not enough yet.` : `Possible ${name}: you marked ${t.first} of ${t.noted} first.`,
  }));
  if (extra) lines.push({ name: 'extra', text: `You also marked ${extra} moment${extra === 1 ? '' : 's'} Bluff didn't flag.` });
  return lines;
}
