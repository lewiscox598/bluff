// On-device history for the web app (task P4-11; decision 8, the recommended default: on, with "Delete all
// history" beside it; security item 10). Browser-side.
//
// Each listening session is kept in this browser's IndexedDB when it stops: its notes (each with the possible
// fallacy or kind, the quote, the reason, the explanation, the fair version and the question if they came, the
// confidence and the moment), the overview, the shared tab's name if the browser gave one, when it was and how
// long. Never audio, never a transcript, and nothing is sent anywhere: the record is built from a fixed list of
// fields (cleanSession), so nothing else can slip in. Export is a file the person saves. "Delete all history"
// empties it. Turning history off (a choice kept in localStorage) stops any new saves.
// navigator.storage.persist() is asked for only after the first session is saved.

export const DB_NAME = 'bluff-history';
export const STORE = 'sessions';
export const SETTING = 'bluff-history';
const NOTE_FIELDS = ['fallacy', 'family', 'quote', 'explanation', 'confidence', 'label', 'sinceStart', 'text', 'fair', 'question'];
const str = (v, max = 1200) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

// A session as it may be kept: only these fields, each its expected type.
export function cleanSession(s) {
  const notes = (Array.isArray(s?.notes) ? s.notes : []).slice(0, 200).map((n) => {
    const kept = {};
    for (const f of NOTE_FIELDS) {
      const v = ['confidence', 'sinceStart'].includes(f) ? num(n?.[f]) : str(n?.[f]);
      if (v !== undefined) kept[f] = v;
    }
    return kept;
  }).filter((n) => n.fallacy && n.quote);
  return {
    savedAt: num(s?.savedAt) ?? Date.now(),
    title: str(s?.title, 200) ?? '',
    source: s?.source === 'mic' ? 'mic' : 'tab',
    seconds: num(s?.seconds) ?? 0,
    overall: str(s?.overall) ?? '',
    notes,
  };
}

export const historyOn = (storage = globalThis.localStorage) => {
  try { return storage?.getItem(SETTING) !== 'off'; } catch { return true; }
};
export const setHistoryOn = (on, storage = globalThis.localStorage) => {
  try { storage?.setItem(SETTING, on ? 'on' : 'off'); } catch { /* private browsing: nothing to keep anyway */ }
};

const done = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

export async function openHistory(idb = globalThis.indexedDB) {
  const open = idb.open(DB_NAME, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
  const db = await done(open);
  const store = (mode) => db.transaction(STORE, mode).objectStore(STORE);
  return {
    async save(session) { return done(store('readwrite').add(cleanSession(session))); },
    // The same session, completed (the overview and explanations come after Stop).
    async update(id, session) { return done(store('readwrite').put({ ...cleanSession(session), id })); },
    async list() { return (await done(store('readonly').getAll())).sort((a, b) => b.savedAt - a.savedAt); },
    async get(id) { return done(store('readonly').get(id)); },
    async remove(id) { return done(store('readwrite').delete(id)); },
    async clear() { return done(store('readwrite').clear()); },
    close() { db.close(); },
  };
}

// A session as plain text, for a file the person saves.
export function sessionText(s, clock) {
  const when = new Date(s.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  const lines = [`Bluff: ${s.title || (s.source === 'mic' ? 'the microphone' : 'a shared tab')}, ${when}, ${clock(s.seconds)} listened`];
  if (s.overall) lines.push('', s.overall);
  for (const n of s.notes) {
    lines.push('', `Possible ${n.fallacy}${typeof n.sinceStart === 'number' ? `, at ${clock(n.sinceStart)}` : ''}`, `“${n.quote}”`, n.text ?? n.explanation ?? '');
    if (n.fair) lines.push(`At its strongest: ${n.fair}`);
    if (n.question) lines.push(`A question to ask: ${n.question}`);
  }
  lines.push('', 'Made by AI (Bluff). Automatic transcript, may contain errors. Bluff suggests; it does not judge.');
  return lines.join('\n');
}
