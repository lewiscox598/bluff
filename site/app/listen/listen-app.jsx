'use client';
// The web app's listening page (task P4-10; docs/WEB_APP.md). One tab's sound, shared by the person, or the
// microphone for sound playing nearby (decision 4), streamed to the API as the extension streams a tab; the notes
// beside it, or in a Picture-in-Picture window that stays on top of the video; after Stop, the breakdown with
// the overview, every note explained, and questions. Nothing is kept by Bluff: the notes live in this page until
// it closes (on-device history, task P4-11, is the person's choice).
//
// Live calls and meetings (task L-01): the person confirms the tab is not one before anything is shared, and a
// shared tab named like a call service is refused (lib/capture.js). The extension's own block is by address,
// which a web page is not given.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShareProblem, shareTab } from '../../lib/capture.js';
import { clock, confidenceLabel } from '../../lib/labels.js';
import { historyOn, openHistory, sessionText, setHistoryOn } from '../../lib/history.js';

const CLOSED = {
  4401: 'Your listening session needs you to sign in again. Start again to continue.',
  4402: 'Listening needs an active subscription.',
  4408: 'You have reached this month’s listening limit.',
  4409: 'Bluff is already listening somewhere else. Stop it there first, then start again.',
  4410: 'This listening session reached its time limit. Start again to carry on.',
  4412: 'Bluff needs you to accept the notice before it listens.',
  4429: 'Too many attempts. Please wait a minute and try again.',
};
const MAX_REVIEW_FLAGS = 30;
const payload = (list) => list.slice(0, MAX_REVIEW_FLAGS).map((f) => ({ id: f.id, fallacy: f.fallacy, quote: String(f.quote).slice(0, 600), reason: typeof f.explanation === 'string' ? f.explanation.slice(0, 600) : undefined, confidence: f.confidence }));

export function ListenApp({ apiUrl, csrf }) {
  const [step, setStep] = useState('ready'); // ready | connecting | notice | listening | stopped
  const [declared, setDeclared] = useState(false);
  const [source, setSource] = useState(null); // 'tab' | 'mic'
  const [problem, setProblem] = useState(null);
  const [flags, setFlags] = useState([]); // newest first
  const [explained, setExplained] = useState({}); // id -> { status, text, fair, question }
  const [overall, setOverall] = useState({ status: 'idle', text: '' });
  const [chat, setChat] = useState({ log: [], left: 20, asking: false });
  const [pip, setPip] = useState(null);
  const [seconds, setSeconds] = useState(0);
  // On-device history (task P4-11): on by default; saved at Stop and completed when the breakdown arrives.
  const [keepHistory, setKeepHistory] = useState(true);
  const [past, setPast] = useState([]);
  const [opened, setOpened] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const saved = useRef({ id: null, title: '' });
  // The latest notes and explanations, read by Stop and the breakdown (no side effects inside state updates).
  const latest = useRef({ flags: [], explained: {} });
  latest.current = { flags, explained };
  const run = useRef({ ws: null, review: null, token: null, consentVersion: null, requestId: 1, pending: new Map(), audio: null, frames: 0, timer: null });
  const focusAfter = useRef(null);
  useEffect(() => { if (focusAfter.current) { document.querySelector(focusAfter.current)?.focus(); focusAfter.current = null; } });
  useEffect(() => () => { stopAudio(); run.current.ws?.close(1000); run.current.review?.close(1000); }, []);
  useEffect(() => { setKeepHistory(historyOn()); refreshHistory(); }, []);

  async function refreshHistory() {
    try { const h = await openHistory(); setPast(await h.list()); h.close(); } catch { setPast([]); }
  }
  // The session as it is now, for the history. Notes with their explanations; never audio or a transcript.
  const sessionNow = (list, explanations, overallText) => ({
    savedAt: Date.now(), title: saved.current.title, source, seconds, overall: overallText,
    notes: list.map((f) => ({ ...f, ...(explanations[f.id]?.status === 'done' ? { text: explanations[f.id].text, fair: explanations[f.id].fair, question: explanations[f.id].question } : {}) })),
  });
  // Writes are queued, so the breakdown's update never races the first save into a second record.
  function keep(list, explanations, overallText) {
    saved.current.queue = (saved.current.queue ?? Promise.resolve()).then(() => write(list, explanations, overallText));
    return saved.current.queue;
  }
  async function write(list, explanations, overallText) {
    if (!historyOn() || !list.length) return;
    try {
      const h = await openHistory();
      if (saved.current.id === null) {
        saved.current.id = await h.save(sessionNow(list, explanations, overallText));
        // Kept through storage clean-ups, asked for only once something is saved.
        navigator.storage?.persist?.().catch(() => {});
      } else await h.update(saved.current.id, sessionNow(list, explanations, overallText));
      h.close();
      refreshHistory();
    } catch { /* history is a convenience: listening is not affected */ }
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const go = (next, focus) => { focusAfter.current = focus ?? null; setStep(next); };

  async function token() {
    const response = await fetch('/practise/token', { method: 'POST', headers: { 'X-CSRF-Token': csrf } }).catch(() => null);
    const answer = response?.ok ? await response.json() : null;
    if (answer?.needsToken || (answer?.expiresAt && answer.expiresAt - Date.now() < 15 * 60 * 1000)) {
      location.assign('/practise/token/start?next=listen');
      return null;
    }
    if (!answer?.token) throw new Error('no token');
    return answer.token;
  }

  async function startTab() {
    setProblem(null);
    let shared;
    try { shared = await shareTab(); } catch (error) {
      setProblem(error instanceof ShareProblem ? error.message : 'No tab was shared.');
      focusAfter.current = '.listen__share';
      return;
    }
    saved.current = { id: null, title: shared.label && !/^web-contents-media-stream:/.test(shared.label) ? shared.label : '' };
    begin(shared.audio, shared.stop, 'tab');
  }

  async function startMic() {
    setProblem(null);
    let stream;
    try {
      // As the sound plays: no echo cancelling, noise suppression or level changes (decision 4).
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch {
      setProblem('Bluff could not use your microphone. Check that this site may use it, then try again.');
      return;
    }
    saved.current = { id: null, title: '' };
    begin(stream.getAudioTracks()[0], () => stream.getTracks().forEach((t) => t.stop()), 'mic');
  }

  async function begin(track, stopTrack, kind) {
    setSource(kind);
    go('connecting');
    let t;
    try { t = await token(); } catch { stopTrack(); setProblem('Bluff could not get ready to listen just now. Please try again.'); go('ready', '.listen__share'); return; }
    if (!t) { stopTrack(); return; }
    run.current.token = t;
    run.current.audio = { track, stopTrack };
    // The person can stop sharing from the browser's own bar: then listening stops too.
    track.addEventListener?.('ended', () => stop());
    const ws = new WebSocket(apiUrl);
    run.current.ws = ws;
    // The microphone has its own notice and consent version (MIC_CONSENT_VERSION): the API asks for it.
    ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', token: t, ...(kind === 'mic' ? { source: 'mic' } : {}) })));
    ws.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string') return;
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (m.type === 'ready' && m.consent) {
        run.current.consentVersion = m.consent.version;
        if (m.consent.recorded) startStreaming(); else go('notice', '.listen__accept');
      }
      if (m.type === 'flags' && Array.isArray(m.flags)) setFlags((list) => [...m.flags.filter((f) => !list.some((x) => x.id === f.id)).reverse(), ...list]);
      if (m.type === 'retract') setFlags((list) => list.filter((f) => f.id !== m.id));
      settle(m);
    });
    ws.addEventListener('close', ({ code }) => {
      if (run.current.ws !== ws) return;
      run.current.ws = null;
      stopAudio();
      if (code !== 1000) { setProblem(CLOSED[code] ?? 'The connection to Bluff closed. Start again to carry on.'); go('stopped'); }
    });
  }

  const settle = (m) => {
    if ((m.type === 'explanations' || m.type === 'answer' || m.type === 'review-error') && run.current.pending.has(m.requestId)) {
      run.current.pending.get(m.requestId)(m);
      run.current.pending.delete(m.requestId);
    }
  };
  const request = (ws, message) => new Promise((resolve) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) { resolve(null); return; }
    const requestId = run.current.requestId;
    run.current.requestId += 1;
    run.current.pending.set(requestId, resolve);
    ws.send(JSON.stringify({ ...message, requestId }));
    setTimeout(() => { if (run.current.pending.delete(requestId)) resolve(null); }, 20000);
  });

  const accept = () => run.current.ws?.send(JSON.stringify({ type: 'consent', version: run.current.consentVersion }));
  const decline = () => { run.current.ws?.close(1000); stopAudio(); go('ready', '.listen__share'); };

  async function startStreaming() {
    const a = run.current.audio;
    if (!a || a.context) { go('listening', '.listen__stop'); return; }
    const context = new AudioContext();
    await context.audioWorklet.addModule('/practise/pcm-worklet.js');
    const node = context.createMediaStreamSource(new MediaStream([a.track]));
    // No outputs: this node only listens; the tab plays as it always does.
    const worklet = new AudioWorkletNode(context, 'pcm-worklet', { numberOfOutputs: 0 });
    node.connect(worklet);
    Object.assign(a, { context, node, worklet });
    worklet.port.onmessage = ({ data }) => {
      const ws = run.current.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(data);
      ws.send(JSON.stringify({ type: 'frame', n: run.current.frames, at: Date.now() }));
      run.current.frames += 1;
    };
    setSeconds(0);
    run.current.timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    go('listening', '.listen__stop');
  }

  function stopAudio() {
    const a = run.current.audio;
    clearInterval(run.current.timer);
    if (!a) return;
    run.current.audio = null;
    if (a.worklet) a.worklet.port.onmessage = null;
    a.node?.disconnect();
    a.stopTrack();
    a.context?.close().catch(() => {});
  }

  async function explain(flag) {
    setExplained((e) => ({ ...e, [flag.id]: { status: 'loading' } }));
    const ws = run.current.ws ?? run.current.review;
    const m = await request(ws, { type: 'explain', flags: payload([flag]), overall: false });
    const item = m?.items?.find((i) => i.id === flag.id);
    setExplained((e) => ({ ...e, [flag.id]: item?.text ? { status: 'done', ...item } : { status: 'failed' } }));
  }

  function stop() {
    if (!run.current.ws && !run.current.audio) return;
    stopAudio();
    const ws = run.current.ws;
    run.current.ws = null;
    ws?.close(1000);
    go('stopped', '.listen__breakdown-heading');
    keep(latest.current.flags, latest.current.explained, '');
    openReview();
  }

  // After Stop: a review connection for the overview, every note explained, and questions.
  function openReview() {
    if (!run.current.token) return;
    const review = new WebSocket(apiUrl);
    run.current.review = review;
    review.addEventListener('open', () => review.send(JSON.stringify({ type: 'auth', token: run.current.token, mode: 'review' })));
    review.addEventListener('message', async ({ data }) => {
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (m.type === 'ready' && m.mode === 'review') {
        setChat((c) => ({ ...c, left: m.questionsLeft }));
        breakdown(review, latest.current.flags);
      }
      settle(m);
    });
  }

  async function breakdown(review, list) {
    if (!list.length) return;
    setOverall({ status: 'loading', text: '' });
    const m = await request(review, { type: 'explain', flags: payload(list), overall: true });
    const added = m?.items ? Object.fromEntries(m.items.filter((i) => i.text).map((i) => [i.id, { status: 'done', ...i }])) : {};
    setExplained((e) => ({ ...e, ...added }));
    keep(list, { ...latest.current.explained, ...added }, m?.overall ?? '');
    setOverall(m?.overall ? { status: 'done', text: m.overall } : { status: 'failed', text: '' });
  }

  async function ask(question) {
    const q = question.trim().slice(0, 500);
    if (!q || chat.asking) return;
    setChat((c) => ({ ...c, asking: true, log: [...c.log, { role: 'you', text: q }] }));
    const history = chat.log.slice(-6);
    const m = await request(run.current.review, { type: 'ask', question: q, flags: payload(flags), history });
    setChat((c) => ({ asking: false, left: m?.questionsLeft ?? c.left, log: [...c.log, { role: 'bluff', text: m?.text ?? 'That question could not be answered just now.' }] }));
  }

  async function openPip() {
    if (!('documentPictureInPicture' in window)) return;
    const w = await window.documentPictureInPicture.requestWindow({ width: 380, height: 560 });
    // The page's own stylesheets (from this site, as the CSP allows), so the notes look the same.
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) w.document.head.append(link.cloneNode(true));
    w.document.body.className = 'listen-pip';
    w.addEventListener('pagehide', () => setPip(null));
    setPip(w);
  }

  const live = flags.filter((f) => f.family !== 'unsupported'); // unsupported claims wait for the breakdown (P4-22)
  const notes = <Notes list={step === 'stopped' ? flags : live} explained={explained} onExplain={explain} quietUnsupported={step === 'stopped'} />;
  const canPip = typeof window !== 'undefined' && 'documentPictureInPicture' in window;

  return (
    <div className="listen__app">
      {problem && <p className="card listen__problem" role="alert">{problem}</p>}

      {step === 'ready' && (
        <section aria-labelledby="start-heading">
          <h2 id="start-heading">Choose what to listen to</h2>
          <label className="listen__declare">
            <input type="checkbox" className="listen__declare-box" checked={declared} onChange={(e) => setDeclared(e.target.checked)} />
            <span>This tab is not a live call or meeting. Bluff doesn’t listen to live calls, where everyone would need to agree to being recorded.</span>
          </label>
          <div className="listen__actions">
            <button type="button" className="button listen__share" disabled={!declared} onClick={startTab}>Share a tab</button>
            <button type="button" className="button button--quiet listen__mic" disabled={!declared} onClick={startMic}>Use the microphone instead</button>
          </div>
          <p className="muted small">Share a tab in Chrome or Edge on a computer, and tick “Also share tab audio”. The microphone is for sound playing near you, such as a TV or radio, not a conversation.</p>
        </section>
      )}

      {step === 'ready' && (
        <section className="listen__history" aria-labelledby="history-heading">
          <h2 id="history-heading">Your history</h2>
          <p className="muted small">Kept in this browser only, never sent anywhere: the notes and their explanations, not the audio or a transcript.</p>
          <label className="listen__declare">
            <input type="checkbox" className="listen__history-box" checked={keepHistory} onChange={(e) => { setHistoryOn(e.target.checked); setKeepHistory(e.target.checked); }} />
            <span>Keep a history of my sessions on this device</span>
          </label>
          {past.length === 0 ? <p className="listen__none">No sessions kept yet.</p> : (
            <ul className="listen__past">
              {past.map((s) => (
                <li key={s.id} className="listen__past-item">
                  <span>{new Date(s.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}: {s.title || (s.source === 'mic' ? 'the microphone' : 'a shared tab')}, {s.notes.length} {s.notes.length === 1 ? 'note' : 'notes'}</span>
                  <span className="listen__actions">
                    <button type="button" className="button button--quiet listen__open" onClick={() => setOpened(opened?.id === s.id ? null : s)} aria-expanded={opened?.id === s.id}>Open</button>
                    <button type="button" className="button button--quiet" onClick={() => download(`bluff-${s.id}.txt`, sessionText(s, clock), 'text/plain')}>Export</button>
                    <button type="button" className="button button--quiet" onClick={async () => { const h = await openHistory(); await h.remove(s.id); h.close(); if (opened?.id === s.id) setOpened(null); refreshHistory(); }}>Delete</button>
                  </span>
                  {opened?.id === s.id && (
                    <div className="listen__opened">
                      {s.overall && <p>{s.overall}</p>}
                      <Notes list={s.notes.map((n, i) => ({ ...n, id: i + 1 }))} explained={Object.fromEntries(s.notes.map((n, i) => [i + 1, n.text ? { status: 'done', text: n.text, fair: n.fair, question: n.question } : undefined]).filter(([, v]) => v))} onExplain={null} quietUnsupported />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <div className="listen__actions">
              <button type="button" className="button button--quiet" onClick={() => download('bluff-history.json', JSON.stringify(past.map(({ id, ...s }) => s), null, 2), 'application/json')}>Export all (JSON)</button>
              {confirmClear ? (
                <>
                  <span className="listen__confirm">Delete every kept session? This cannot be undone.</span>
                  <button type="button" className="button listen__clear-yes" onClick={async () => { const h = await openHistory(); await h.clear(); h.close(); setConfirmClear(false); setOpened(null); refreshHistory(); }}>Yes, delete all</button>
                  <button type="button" className="button button--quiet listen__clear-no" onClick={() => setConfirmClear(false)}>Keep them</button>
                </>
              ) : <button type="button" className="button button--quiet listen__clear" onClick={() => { setConfirmClear(true); focusAfter.current = '.listen__clear-no'; }}>Delete all history</button>}
            </div>
          )}
        </section>
      )}

      {step === 'connecting' && <p className="listen__status" role="status">Getting ready…</p>}

      {step === 'notice' && (
        <section className="card listen__notice" aria-labelledby="notice-heading">
          <h2 id="notice-heading">Before you start</h2>
          {source === 'mic' ? (
            <>
              {/* DRAFT WORDING for Lewis and the solicitor: the microphone's own notice (MIC_CONSENT_VERSION; decision 4). */}
              <p data-draft="legal" className="listen__mic-notice">While Bluff is listening, the sound your microphone picks up is sent to ElevenLabs to be transcribed, and the transcript to Anthropic to look for possible fallacies. Both are US companies.</p>
              <p data-draft="legal">The microphone picks up everyone nearby, not only the sound you want Bluff to hear. Use it only for sound playing near you, such as a TV or radio, and only where the people near you know Bluff is listening. On Bluff’s current plan, ElevenLabs keeps the audio and transcripts. Bluff itself does not store them.</p>
            </>
          ) : (
            <>
              {/* DRAFT WORDING for Lewis: the extension's consent notice, word for word (one CONSENT_VERSION). */}
              <p data-draft="legal">While Bluff is listening, the audio of the tab is sent to ElevenLabs to be transcribed, and the transcript to Anthropic to look for possible fallacies. Both are US companies.</p>
              <p data-draft="legal">The audio can include other people’s voices, such as the speakers in a video. On Bluff’s current plan, ElevenLabs keeps the audio and transcripts. Bluff itself does not store them.</p>
            </>
          )}
          <div className="listen__actions">
            <button type="button" className="button listen__accept" onClick={accept}>I understand</button>
            <button type="button" className="button button--quiet" onClick={decline}>Not now</button>
          </div>
          <p className="muted small">Pressing “I understand” records that you have read this notice (version {run.current.consentVersion}) and starts listening.</p>
        </section>
      )}

      {step === 'listening' && (
        <section aria-labelledby="listening-heading">
          <h2 id="listening-heading" className="listen__status"><span className="listen__dot" aria-hidden="true"></span>Listening to {source === 'mic' ? 'the microphone' : 'the shared tab'} <span className="num">{clock(seconds)}</span></h2>
          <div className="listen__actions">
            <button type="button" className="button listen__stop" onClick={stop}>Stop listening</button>
            {canPip && !pip && <button type="button" className="button button--quiet listen__pip" onClick={openPip}>Keep notes on top</button>}
          </div>
          <p className="muted small">Notes are made by AI (Bluff) and can be wrong.</p>
          {pip ? <p className="muted small">The notes are in the window on top.</p> : notes}
          {pip && createPortal(<div className="listen__pip-body"><h2>Bluff</h2>{notes}</div>, pip.document.body)}
        </section>
      )}

      {step === 'stopped' && (
        <section aria-labelledby="breakdown-heading">
          <h2 id="breakdown-heading" className="listen__breakdown-heading" tabIndex={-1}>Let’s break it down</h2>
          <p className="muted small">Made by AI (Bluff): the overview, explanations and answers here can be wrong.</p>
          <p className="listen__overall" aria-live="polite">{overall.status === 'loading' ? 'Bluff is writing an overview of these notes…' : overall.status === 'done' ? overall.text : flags.length ? '' : 'Bluff made no notes this time.'}</p>
          {notes}
          {flags.length > 0 && (
            <form className="listen__ask" onSubmit={(e) => { e.preventDefault(); ask(e.currentTarget.elements.question.value); e.currentTarget.reset(); }}>
              <label htmlFor="question">Ask about these notes <span className="muted small">({chat.left} questions left)</span></label>
              <input id="question" name="question" className="input" maxLength={500} disabled={chat.asking || chat.left <= 0} />
              <button type="submit" className="button button--quiet" disabled={chat.asking || chat.left <= 0}>Ask</button>
            </form>
          )}
          <ol className="listen__chat" aria-live="polite">
            {chat.log.map((m, i) => <li key={i}><strong>{m.role === 'you' ? 'You' : 'Bluff (AI)'}:</strong> {m.text}</li>)}
          </ol>
          <button type="button" className="button listen__again" onClick={() => { setFlags([]); setExplained({}); setOverall({ status: 'idle', text: '' }); setChat({ log: [], left: 20, asking: false }); run.current.review?.close(1000); go('ready', '.listen__share'); }}>Listen again</button>
        </section>
      )}
    </div>
  );
}

function Notes({ list, explained, onExplain, quietUnsupported }) {
  if (!list.length) return <p className="listen__none">No notes yet. Possible weak steps appear here, newest first.</p>;
  return (
    <ol className="listen__notes">
      {list.map((f) => {
        const c = confidenceLabel(f.confidence, f.label);
        const e = explained[f.id];
        return (
          <li key={f.id} className={`card listen__note${c.lower ? ' listen__note--lower' : ''}${quietUnsupported && f.family === 'unsupported' ? ' listen__note--quiet' : ''}`}>
            <p className="listen__title">Possible <strong>{f.fallacy}</strong></p>
            <blockquote className="speech listen__quote">“{f.quote}”</blockquote>
            <p>{e?.status === 'done' ? e.text : e?.status === 'loading' ? 'Explaining…' : f.explanation}</p>
            {e?.fair && <><p className="listen__label">At its strongest</p><p>{e.fair}</p></>}
            {e?.question && <><p className="listen__label">A question to ask</p><p className="speech">{e.question}</p></>}
            <p className="listen__meta"><span>{c.text}</span>{typeof f.sinceStart === 'number' && <span className="num">At {clock(f.sinceStart)}</span>}</p>
            {!e && onExplain && <button type="button" className="button button--quiet listen__explain" onClick={() => onExplain(f)}>Explain</button>}
          </li>
        );
      })}
    </ol>
  );
}
