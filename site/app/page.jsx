// The home page (task P4-06), built from the approved prototype (design/prototype/, P4-03 to P4-05): the
// marked quote as the hero, the scroll-driven device demo with its chapter bar and hotspots, "mark it
// yourself", the deck of the twelve, the hidden layer, and the plan. Server-rendered; the moving and
// interactive parts are client components (app/home/), so every script carries the CSP nonce.
// Speech and settings are invented and attributed to nobody. data-draft marks wording that is not settled:
// "legal" for Lewis's sign-off, "pricing" until the price is set.
import { SiteFooter, SiteHeader } from '../lib/chrome.jsx';
import { CAP, PRICE_PLACEHOLDER } from '../lib/launch.js';
import { HeroOpening } from './home/hero.jsx';
import { Chapters, Deck, TryIt } from './home/widgets.jsx';
import './home.css';

export const metadata = {
  title: 'Bluff: notes in the margin of every argument',
  description: 'Bluff is a Chrome extension that listens to the tab you choose and writes a short note beside any step in the argument that may be weak.',
};

// The twelve the analyser looks for, in docs/FALLACIES.md order (a test keeps the names the same), each with
// a plain description and an invented example.
const TYPES = [
  ['Ad hominem', 'Attacking the person instead of their argument.', '“Why listen to him on tax? He failed his driving test twice.”'],
  ['Straw man', 'Answering a weaker or twisted version of what was said.', '“So she wants every car off the road by next summer.”'],
  ['False dilemma', 'Offering two options when there are more.', '“We patch the bridge, or the town falls apart.”'],
  ['Slippery slope', 'Claiming one step must lead to an extreme end.', '“Allow one food van and soon the square is a car park.”'],
  ['Appeal to authority', 'Treating someone’s say-so as proof, outside what they know.', '“A famous chef says the bypass is wrong, so it is.”'],
  ['Appeal to emotion', 'Using feelings in place of reasons.', '“Think of the children, and you’ll vote yes.”'],
  ['Circular reasoning', 'Using the conclusion as its own proof.', '“The plan is trustworthy because it’s a plan you can trust.”'],
  ['Hasty generalisation', 'A broad claim from a few examples.', '“Everyone I met in Leeds hates the scheme.”'],
  ['Red herring', 'Changing the subject to avoid the point.', '“Never mind the budget. Look at the new logo.”'],
  ['Tu quoque', 'Dismissing a point because the speaker doesn’t follow it.', '“You drive too, so you can’t talk about traffic.”'],
  ['No true Scotsman', 'Redefining a group to dodge a counter-example.', '“No real local would ever object to this.”'],
  ['Post hoc', 'Assuming that what came first caused what came next.', '“The park opened, then crime fell. The park did that.”'],
];

const NAV = [{ href: '/how-it-works', label: 'How it works' }, { href: '/pricing', label: 'Pricing' }, { href: '/log-in', label: 'Log in' }];

// The hotspots on the device: a number, what it points at, and its one-line note.
const HOTSPOTS = [
  ['hs-b', 'The B', 'The B sits on the video and counts the notes you haven’t seen yet.'],
  ['hs-words', 'The marked words', 'Only the exact words are marked, never the speaker.'],
  ['hs-time', 'The timeline', 'Every note keeps its moment, so you can hear it again.'],
  ['hs-panel', 'The side panel', 'The side panel lists every note while you listen.'],
];

const LAYERS = [
  ['“My opponent was caught speeding last year. Why would you trust ', 'his transport plan', '?”', 'Possible ad hominem.', 'A speeding fine says nothing about whether the plan works.'],
  ['“The new park opened in May, and burglaries fell in June. ', 'The park did that.', '”', 'Possible post hoc.', 'One thing following another doesn’t show that one caused the other.'],
  ['“If we allow one food van on the square, ', 'soon it’ll be a car park', '.”', 'Possible slippery slope.', 'It jumps to an extreme end without showing the steps between.'],
];

export default function Home() {
  return (
    <>
      <SiteHeader nav={NAV} />
      <main id="main">
        {/* 1. The opening: the speaker's words, huge, the weak step marked, and Bluff's note beside them. */}
        <section className="opening" aria-label="Bluff, in one quote">
          <HeroOpening />
          <div className="opening__claim">
            <h1>Notes in the margin of every argument you hear.</h1>
            <p className="opening__lede">Bluff listens to the tab you choose. When a step in the reasoning may be weak, it marks the speaker’s words and writes a short note beside them, with one plain reason. It suggests; you decide.</p>
            <div className="opening__actions">
              <a className="button" href="/sign-up">Create your account</a>
              <a className="link" href="/pricing">See pricing</a>
            </div>
            <p className="muted small">Bluff is an extension for Chrome on a computer. It doesn’t check facts or detect lies.</p>
          </div>
          <p className="opening__aside" aria-hidden="true"><svg className="caret" viewBox="0 0 40 40"><path d="M6 32 L 20 8 L 34 32" /></svg>scroll to watch it work</p>
        </section>

        {/* 2. The demo: a device pinned while four steps play out with the scroll. */}
        <section className="demo" id="demo" aria-labelledby="demo-title">
          <h2 id="demo-title" className="visually-hidden">How Bluff works, in four steps</h2>
          <Chapters />
          <div className="stage">
            <div className="device">
              <div className="device__screen" role="img" aria-label="A laptop showing a council debate video with Bluff's side panel. The words just spoken are marked, the B shows one note, and the panel explains a possible false dilemma.">
                <div className="app">
                  <div className="app__main">
                    <div className="player">
                      <div className="player__picture" aria-hidden="true"><span></span><span></span></div>
                      <div className="dev-b"><span className="dev-b__letter">B</span><span className="dev-b__count">1</span></div>
                      <div className="player__bar">
                        <span className="num">12:02</span>
                        <span className="track"><span className="played"></span><span className="head"><i></i></span></span>
                        <span className="num">18:00</span>
                      </div>
                    </div>
                    <p className="live speech"><span className="live__words">“…or we watch this town fall apart. <span className="live__mark">Those are the only two choices.<span className="live__rule" aria-hidden="true"></span></span>”</span></p>
                  </div>
                  <div className="app__panel">
                    <div className="p-head"><span className="p-wordmark">Bluff</span><span className="p-status"><i className="p-dot"></i>Listening <span className="num">12:04</span></span></div>
                    <div className="p-note">
                      <p className="p-kind">Possible false dilemma</p>
                      <p className="p-quote speech">“Those are the only two choices.”</p>
                      <p className="p-meta"><span>At 12:02</span><span>Fairly sure, 86%</span></p>
                      <span className="p-jump">Jump back</span>
                    </div>
                    <div className="p-explain">
                      <p className="p-explain__title">Why it may be weak</p>
                      <p>The speaker offers two options, patch or decline, as if there were no others. Mending the bridge properly, or running more buses, might also be possible. Listen for whether other choices are mentioned.</p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="device__base" aria-hidden="true"></div>
              <div className="hotspots">
                {HOTSPOTS.map(([id, name, text], i) => [
                  <button key={id} type="button" className={`hotspot hotspot--${i + 1}`} aria-describedby={id}><span aria-hidden="true">{i + 1}</span><span className="visually-hidden">{name}</span></button>,
                  <span key={`${id}-note`} className={`hotspot__note hotspot__note--${i + 1}`} id={id} role="tooltip">{text}</span>,
                ])}
              </div>
            </div>
            <p className="look-closer">Look closer: hover over or tab to the numbered marks on the device.</p>
            <ol className="captions">
              <li className="caption" id="ch-listen"><span className="caption__n">Listen.</span>You start Bluff on the tab you’re watching. It transcribes the speech as it’s spoken.</li>
              <li className="caption" id="ch-flag"><span className="caption__n">Flag.</span>When a step may be weak, Bluff marks the exact words and the B shows a note is waiting.</li>
              <li className="caption" id="ch-jump"><span className="caption__n">Jump back.</span>One press takes the video back to the moment, so you can hear it again.</li>
              <li className="caption" id="ch-explain"><span className="caption__n">Explain.</span>A plain reason, in a sentence or two. Bluff suggests; the judgement stays yours.</li>
            </ol>
          </div>
        </section>

        {/* 3. Try it: an ink section, for rhythm. */}
        <section className="ink-section" id="try" aria-labelledby="try-title">
          <div className="ink__inner">
            <h2 id="try-title" className="section-title">Mark the weak step yourself.</h2>
            <p className="section-lede">Select the words that do the weak work in this quote, or pick a phrase below. The margin note answers.</p>
            <TryIt />
          </div>
        </section>

        {/* 4. The twelve, as a deck, with the full list beside it. */}
        <section className="types" id="types" aria-labelledby="types-title">
          <div className="types__head">
            <h2 id="types-title" className="section-title section-title--serif">Twelve kinds of weak step.</h2>
            <p className="section-lede">Bluff looks for these twelve, and only ever flags a possible one. Flick through them.</p>
            <ul className="names" aria-label="The twelve">
              {TYPES.map(([name]) => <li key={name} className="name">{name}</li>)}
            </ul>
          </div>
          <Deck types={TYPES} />
        </section>

        {/* 5. The hidden layer: a reason under every note. */}
        <section className="layered-section" aria-labelledby="layer-title">
          <h2 id="layer-title" className="section-title">Under every note, a reason.</h2>
          <p className="section-lede">Hover over a passage, tap it, or move to it with the Tab key, to lift the page and read the note beneath.</p>
          <div className="layers">
            {LAYERS.map(([before, marked, after, kind, reason], i) => (
              <article key={kind} className="layer" tabIndex={0} aria-describedby={`layer-${i + 1}`}>
                <p className="layer__words speech">{before}<span className="pencil">{marked}</span>{after}</p>
                <p className="layer__note" id={`layer-${i + 1}`}><strong>{kind}</strong> {reason}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 6. What Bluff does not do, and the audio. */}
        <section className="limits-section" aria-labelledby="limits-heading">
          <h2 id="limits-heading" className="section-title">What Bluff won’t do.</h2>
          <ul className="limits">
            {/* Task L-04 (bluff-eval/legal-risk-research.md, item 7): plainly, no fact-checking and no lie detection. */}
            <li>It doesn’t check facts or detect lies. It looks at how an argument is made, not at whether it is true.</li>
            <li>It won’t say who is right, or judge the person speaking.</li>
            <li>It can be wrong. Each note is a suggestion to think again, not a verdict.</li>
          </ul>
          <div className="prose limits__audio">
            <p data-draft="legal">While Bluff is listening, audio from the tab you chose is sent for transcription and analysis. It listens only after you press start, and you can stop at any time.</p>
            <p data-draft="legal">Who processes that audio, and how long anything is kept, will be set out in the <a className="link" href="/privacy">privacy policy</a>.</p>
            <p data-draft="legal">Using Bluff does not in itself give you permission to analyse what you listen to. Check what applies to you.</p>
          </div>
        </section>

        {/* 7. The plan, in an ink section. */}
        <section className="ink-section" id="price" aria-labelledby="price-title">
          <div className="ink__inner home-price">
            <h2 id="price-title" className="section-title">One plan.</h2>
            <div>
              {/* LAUNCH: the price is set at launch (lib/launch.js). */}
              <p className="home-price__figure" data-draft="pricing">{PRICE_PLACEHOLDER}</p>
              <ul className="home-price__list">
                <li>Up to {CAP} of listening</li>
                <li>Possible fallacies marked, each with a plain reason</li>
                <li>Cancel from your account page, at any time</li>
              </ul>
              <a className="button" href="/sign-up">Create your account</a>
              <p className="home-price__more">The steps from account to first note are on the <a className="link" href="/pricing">pricing page</a>.</p>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
