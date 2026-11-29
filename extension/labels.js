// Words and numbers shown in the side panel and the on-page B (task P3-12a, design P3-D4). A classic
// script, so the content script and the panel can both load it; it sets globalThis.BluffLabels. Tested in
// Node by proxy/extension-panel.test.js.
(() => {
  // Confidence in words and the number. The word changes at 80%, the existing lower-confidence line;
  // the API never sends flags under 70% (CONFIDENCE_FLOOR in proxy/analyser.js). When the API's verifier
  // checked the flag (task P3-13d), it sends a label, 'fairly' or 'less', and the word comes from that
  // instead; the number is still shown beside it, for now.
  const LOWER_BELOW = 80;

  function confidenceLabel(confidence, label) {
    const percent = Math.round(confidence * 100);
    const lower = label === 'fairly' ? false : label === 'less' ? true : percent < LOWER_BELOW;
    return { text: `${lower ? 'Less sure' : 'Fairly sure'} · ${percent}%`, lower };
  }

  // 754 -> "12:34", 3754 -> "1:02:34".
  function clock(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  // The day listening comes back after the monthly limit: the usage period is the UTC calendar month
  // (periodStart in proxy/limits.js), so it is the first of the next UTC month. "1 December".
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function resetDate(nowMs) {
    const now = new Date(nowMs);
    return `1 ${MONTHS[(now.getUTCMonth() + 1) % 12]}`;
  }

  // Where a flag is, for the panel and the B. With a video time it can be replayed; without one, the time
  // since listening started, and no Jump.
  function timeLabel(flag) {
    if (flag.video?.replayable) return { text: `At ${clock(flag.video.start)} in the video`, jump: true };
    return { text: `At ${clock(flag.sinceStart ?? 0)} since you started`, jump: false };
  }

  // Notes of the other kinds (task P4-22; question dodging, a loaded word and so on) carry a family from the
  // API; the twelve fallacies do not. Those notes are possible weak steps, not fallacies (task P4-22g), and
  // this is the one place their wording lives, for the B, the panel and the shared cards.
  const isFallacy = (flag) => !flag?.family;
  // For one note, or for a list: a list with any other kind among its notes says "weak step".
  const anyOther = (flagOrList) => (Array.isArray(flagOrList) ? flagOrList.some((f) => !isFallacy(f)) : !isFallacy(flagOrList));
  function notRuling(flagOrList) {
    return `${anyOther(flagOrList) ? 'A possible weak step' : 'A possible fallacy'}, not a ruling on who is right.`;
  }
  // "fallacy" or "fallacies" for a list of fallacies only; "weak step" or "weak steps" once another kind is in it.
  function noteNoun(list, count = list.length) {
    if (anyOther(list)) return count === 1 ? 'weak step' : 'weak steps';
    return count === 1 ? 'fallacy' : 'fallacies';
  }

  globalThis.BluffLabels = { LOWER_BELOW, confidenceLabel, clock, resetDate, timeLabel, isFallacy, notRuling, noteNoun };
})();
