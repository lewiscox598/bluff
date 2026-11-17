// The extension's labels (extension/labels.js), for the web app (task P4-10). The extension's file is a classic
// script for its pages; this is the same logic as a module. site/test/listen.test.js checks the two agree.
export const LOWER_BELOW = 80; // as the extension: the word changes at 80% unless the verifier labelled the note

export function confidenceLabel(confidence, label) {
  const percent = Math.round(confidence * 100);
  const lower = label === 'fairly' ? false : label === 'less' ? true : percent < LOWER_BELOW;
  return { text: `${lower ? 'Less sure' : 'Fairly sure'} · ${percent}%`, lower };
}

// 754 -> "12:34", 3754 -> "1:02:34".
export function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
