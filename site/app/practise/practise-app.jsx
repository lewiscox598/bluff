'use client';
// The practice page's client (task P4-21; design: docs/P4-21_PRACTISE_MODE.md). One person, their own
// microphone, feedback after each answer.
//
// The flow: choose a prompt -> Start: the page asks the site for the API token (POST /practise/token; if it has
// none, the browser goes to /practise/token/start and comes back) -> the API connection, {type:'auth', token,
// mode:'practise'} -> the notice if the API asks for it (its own version) -> "Start answering": the browser's
// microphone prompt, then 16 kHz PCM frames (the extension's worklet) -> "Done with this answer": the
// microphone stops, the notes that came during the answer are explained (practice wording) -> another answer,
// or the summary.
//
// Nothing is recorded or kept: the audio goes only to the API while answering, and the notes stay in this
// page until it closes, unless the person saves the summary as a text file.
import { useEffect, useRef, useState } from 'react';

const SETTLE_MS = 2500; // after "Done", the analyser's last call on the answer may still be on its way

// Why the API closed, in plain words (its 4000s codes; proxy/api.js REFUSALS).
const CLOSED = {
  4401: 'Your practice session needs you to sign in again. Start again to continue.',
  4402: 'Practise mode needs an active subscription.',
  4408: 'You have reached this month’s listening limit. Practice counts towards it too.',
  4409: 'Bluff is already listening in another tab. Stop that first, then start again.',
  4410: 'This practice session reached its time limit. Start again to carry on.',
  4412: 'Bluff needs you to accept the notice before you practise.',
  4429: 'Too many attempts. Please wait a minute and try again.',
};

export function PractiseApp({ apiUrl, csrf, prompts }) {
  const [step, setStep] = useState('choose'); // choose | connecting | notice | ready | answering | reading | feedback | summary | stopped
  const [prompt, setPrompt] = useState(null);
  const [own, setOwn] = useState('');
  const [problem, setProblem] = useState(null);
  const [answers, setAnswers] = useState([]); // [{ prompt, notes: [{ flag, explanation }] }]
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const run = useRef({ ws: null, consentVersion: null, flags: [], requestId: 1, pending: new Map(), audio: null, frames: 0, timer: null, meter: null });
  const focusAfter = useRef(null);

  useEffect(() => {
    if (focusAfter.current) { document.querySelector(focusAfter.current)?.focus(); focusAfter.current = null; }
  });
  useEffect(() => () => { stopAudio(); run.current.ws?.close(1000); }, []);

  const go = (next, focus) => { focusAfter.current = focus ?? null; setStep(next); };

  async function begin() {
    setProblem(null);
    go('connecting');
    let answer;
    try {
      const response = await fetch('/practise/token', { method: 'POST', headers: { 'X-CSRF-Token': csrf } });
      answer = response.ok ? await response.json() : null;
    } catch { answer = null; }
    // No token yet, or one that would run out mid-session: fetch a fresh one (the browser comes back here).
    if (answer?.needsToken || (answer?.expiresAt && answer.expiresAt - Date.now() < 15 * 60 * 1000)) {
      location.assign('/practise/token/start');
      return;
    }
    if (!answer?.token) { setProblem('Bluff could not get ready to practise just now. Please try again.'); go('choose', '.practise__start'); return; }
    connect(answer.token);
  }

  function connect(token) {
    const ws = new WebSocket(apiUrl);
    run.current.ws = ws;
    ws.addEventListener('open', () => ws.send(JSON.stringify({ type: 'auth', token, mode: 'practise' })));
    ws.addEventListener('message', ({ data }) => {
      if (typeof data !== 'string') return;
      let m;
      try { m = JSON.parse(data); } catch { return; }
      if (m.type === 'ready' && m.consent) {
        run.current.consentVersion = m.consent.version;
        if (m.consent.recorded) go('ready', '.practise__record'); else go('notice', '.practise__accept');
      }
      if (m.type === 'flags' && Array.isArray(m.flags)) run.current.flags.push(...m.flags);
      if (m.type === 'retract') run.current.flags = run.current.flags.filter((f) => f.id !== m.id);
      if ((m.type === 'explanations' || m.type === 'review-error') && run.current.pending.has(m.requestId)) {
        run.current.pending.get(m.requestId)(m.type === 'explanations' ? m.items ?? [] : []);
        run.current.pending.delete(m.requestId);
      }
    });
    ws.addEventListener('close', ({ code }) => {
      stopAudio();
      if (run.current.ws !== ws) return;
      run.current.ws = null;
      if (code === 1000) return;
      setProblem(CLOSED[code] ?? 'The connection to Bluff closed. Start again to carry on.');
      go('stopped', '.practise__restart');
    });
  }

  const accept = () => run.current.ws?.send(JSON.stringify({ type: 'consent', version: run.current.consentVersion }));
  const decline = () => { run.current.ws?.close(1000); go('choose', '.practise__start'); };

  async function startAnswer() {
    setProblem(null);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      setProblem('Bluff could not use your microphone. Check that this site may use it, then try again.');
      go('ready', '.practise__record');
      return;
    }
    const context = new AudioContext();
    await context.audioWorklet.addModule('/practise/pcm-worklet.js');
    const source = context.createMediaStreamSource(stream);
    // No outputs: this node only listens; nothing is played back.
    const worklet = new AudioWorkletNode(context, 'pcm-worklet', { numberOfOutputs: 0 });
    const meter = context.createAnalyser();
    meter.fftSize = 512;
    source.connect(worklet);
    source.connect(meter);
    run.current.flags = [];
    run.current.audio = { stream, context, source, worklet };
    worklet.port.onmessage = ({ data }) => {
      const ws = run.current.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(data);
      ws.send(JSON.stringify({ type: 'frame', n: run.current.frames, at: Date.now() }));
      run.current.frames += 1;
    };
    const samples = new Float32Array(meter.fftSize);
    run.current.meter = setInterval(() => {
      meter.getFloatTimeDomainData(samples);
      setLevel(Math.min(1, Math.sqrt(samples.reduce((a, v) => a + v * v, 0) / samples.length) * 4));
    }, 100);
    setSeconds(0);
    run.current.timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    go('answering', '.practise__done');
  }

  function stopAudio() {
    const a = run.current.audio;
    clearInterval(run.current.timer);
    clearInterval(run.current.meter);
    setLevel(0);
    if (!a) return;
    run.current.audio = null;
    a.worklet.port.onmessage = null;
    a.source.disconnect();
    a.stream.getTracks().forEach((t) => t.stop());
    a.context.close().catch(() => {});
  }

  const explain = (flags) => new Promise((resolve) => {
    const ws = run.current.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || !flags.length) { resolve([]); return; }
    const requestId = run.current.requestId;
    run.current.requestId += 1;
    run.current.pending.set(requestId, resolve);
    const payload = flags.slice(0, 30).map((f, i) => ({ id: Number.isInteger(f.id) ? f.id : i + 1, fallacy: f.fallacy, quote: String(f.quote).slice(0, 600), reason: typeof f.explanation === 'string' ? f.explanation.slice(0, 600) : undefined, confidence: f.confidence }));
    ws.send(JSON.stringify({ type: 'explain', requestId, flags: payload, overall: false }));
    setTimeout(() => { if (run.current.pending.delete(requestId)) resolve([]); }, 15000);
  });

  async function doneAnswer() {
    stopAudio();
    go('reading');
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    const flags = [...run.current.flags];
    const items = await explain(flags);
    const notes = flags.map((flag) => ({ flag, explanation: items.find((i) => i.id === flag.id) ?? null }));
    setAnswers((list) => [...list, { prompt: prompt ?? own, notes }]);
    go('feedback', '.practise__feedback-heading');
  }

  function finish() {
    run.current.ws?.close(1000);
    run.current.ws = null;
    go('summary', '.practise__summary-heading');
  }

  const summaryText = () => answers.map((a, n) => [
    `Answer ${n + 1}: ${a.prompt}`,
    ...(a.notes.length ? a.notes.map(({ flag, explanation }) => [
      `“${flag.quote}”`, noteTitle(flag), explanation?.text ?? flag.explanation,
      explanation?.fair ? `A stronger way to make your point: ${explanation.fair}` : null,
      explanation?.question ? `A question you might be asked: ${explanation.question}` : null,
    ].filter(Boolean).join('\n')) : ['Bluff noticed no weak steps in this answer. It can miss things, so it is worth a second listen.']),
  ].join('\n\n')).join('\n\n') + '\n\nMade by AI (Bluff). Bluff suggests; it does not judge.\n';

  function save() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([summaryText()], { type: 'text/plain' }));
    a.download = 'bluff-practice.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const topic = prompt ?? (own.trim() || null);
  const latest = answers.at(-1);
  const kinds = Object.entries(answers.flatMap((a) => a.notes.map((n) => n.flag.fallacy)).reduce((acc, k) => ({ ...acc, [k]: (acc[k] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);

  return (
    <div className="practise__app">
      {problem && <p className="card practise__problem" role="alert">{problem}</p>}

      {step === 'choose' && (
        <section aria-labelledby="choose-heading">
          <h2 id="choose-heading">Choose something to answer</h2>
          <ul className="practise__prompts">
            {prompts.map((p) => (
              <li key={p}><button type="button" className="practise__prompt" aria-pressed={prompt === p} onClick={() => { setPrompt(p); setOwn(''); }}>{p}</button></li>
            ))}
          </ul>
          <label className="practise__own-label" htmlFor="own-topic">Or your own topic</label>
          <input id="own-topic" className="input practise__own" value={own} maxLength={200} onChange={(e) => { setOwn(e.target.value); setPrompt(null); }} />
          <button type="button" className="button practise__start" disabled={!topic} onClick={begin}>Start practising</button>
        </section>
      )}

      {step === 'connecting' && <p className="practise__status" role="status">Getting ready…</p>}

      {step === 'notice' && (
        <section className="card practise__notice" aria-labelledby="notice-heading">
          {/* DRAFT WORDING for Lewis and the solicitor (P4-21e). */}
          <h2 id="notice-heading">Practise with your microphone</h2>
          <p data-draft="legal">While you practise, Bluff hears your microphone and sends what it hears for transcription and analysis, to point out where a step in your reasoning may be weak. Bluff does not keep a recording. Practise somewhere the people near you know you are using it, as the microphone hears them too. Bluff suggests; it does not judge.</p>
          <div className="practise__actions">
            <button type="button" className="button practise__accept" onClick={accept}>I understand</button>
            <button type="button" className="button button--quiet" onClick={decline}>Not now</button>
          </div>
        </section>
      )}

      {(step === 'ready' || step === 'answering') && (
        <section aria-labelledby="answer-heading">
          <h2 id="answer-heading" className="practise__topic speech">{topic}</h2>
          {step === 'ready' && <button type="button" className="button practise__record" onClick={startAnswer}>Start answering</button>}
          {step === 'answering' && (
            <>
              <p className="practise__status" role="status"><span className="practise__dot" aria-hidden="true"></span>Recording <span className="num">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span></p>
              <div className="practise__meter" aria-hidden="true"><div className="practise__meter-bar" data-level={Math.round(level * 10)}></div></div>
              <button type="button" className="button practise__done" onClick={doneAnswer}>Done with this answer</button>
            </>
          )}
        </section>
      )}

      {step === 'reading' && <p className="practise__status" role="status">Bluff is reading your answer…</p>}

      {step === 'feedback' && latest && (
        <section aria-labelledby="feedback-heading">
          <h2 id="feedback-heading" className="practise__feedback-heading" tabIndex={-1}>Notes on your answer</h2>
          <Notes notes={latest.notes} />
          <div className="practise__actions">
            <button type="button" className="button" onClick={() => go('ready', '.practise__record')}>Answer again</button>
            <button type="button" className="button button--quiet" onClick={finish}>Finish and see the summary</button>
          </div>
        </section>
      )}

      {step === 'summary' && (
        <section aria-labelledby="summary-heading">
          <h2 id="summary-heading" className="practise__summary-heading" tabIndex={-1}>Your practice</h2>
          {kinds.length > 0 && <p className="lead">The kinds that came up most: {kinds.slice(0, 3).map(([k, n]) => `possible ${k} (${n})`).join(', ')}.</p>}
          {answers.map((a, i) => (
            <div key={i} className="practise__answer">
              <h3 className="speech">{a.prompt}</h3>
              <Notes notes={a.notes} />
            </div>
          ))}
          <div className="practise__actions">
            <button type="button" className="button button--quiet" onClick={save}>Save as text</button>
            <button type="button" className="button" onClick={() => { setAnswers([]); setPrompt(null); setOwn(''); go('choose', '.practise__start'); }}>Practise something else</button>
          </div>
          <p className="muted small">Nothing is kept by Bluff. Saving puts a text file on this device only.</p>
        </section>
      )}

      {step === 'stopped' && <button type="button" className="button practise__restart" onClick={() => { setAnswers([]); go('choose', '.practise__start'); }}>Start again</button>}
    </div>
  );
}

// A note's title: a fallacy is a step that may be weak; another kind (task P4-22) is named as it is.
const noteTitle = (flag) => (flag.family ? `Possible ${flag.fallacy}.` : `This step may be weak: possible ${flag.fallacy}.`);

// AI disclosure (task L-02): every set of notes says it is made by AI.
function Notes({ notes }) {
  if (!notes.length) return <p className="practise__none">Bluff noticed no weak steps in this answer. It can miss things, so it is worth a second listen.</p>;
  return (
    <>
    <p className="practise__ai muted small">Made by AI (Bluff). These notes can be wrong.</p>
    <ol className="practise__notes">
      {notes.map(({ flag, explanation }, i) => (
        <li key={`${flag.id}-${i}`} className="card practise__note">
          <blockquote className="speech practise__quote"><span className="practise__mark">“{flag.quote}”</span></blockquote>
          <p className="practise__kind">{noteTitle(flag)}</p>
          <p>{explanation?.text ?? flag.explanation}</p>
          {explanation?.fair && <><p className="practise__label">A stronger way to make your point</p><p>{explanation.fair}</p></>}
          {explanation?.question && <><p className="practise__label">A question you might be asked</p><p className="speech">{explanation.question}</p></>}
        </li>
      ))}
    </ol>
    </>
  );
}
