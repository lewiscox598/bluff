'use client';
// The demo inside a laptop, played by scrolling (task P4-04b). The video is scripts/record-demo.js's output:
// the real built panel and B over a video file, recorded silently, with no audio track and every frame a
// keyframe, so setting currentTime from the scroll position is smooth. It is never played with sound: it is
// muted, and in scroll mode it is never played at all, only seeked.
//
// The server renders the still version: the laptop with the poster and the video's own controls, plus a
// Play button. After hydration, unless the visitor asks for reduced motion, the section becomes tall and the
// laptop stays pinned while the scroll position sets the video's time. The video loads only when the section
// comes near. No inline style attributes (the CSP): the layout changes by class only.
import { useEffect, useRef, useState } from 'react';
import DEMO from '../../public/demo/bluff-demo-scroll.json';

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function ScrollDemo() {
  const [mode, setMode] = useState('still'); // still | scroll
  const [beat, setBeat] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const section = useRef(null);
  const video = useRef(null);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduce.matches) return undefined;
    setMode('scroll');
    let frame = 0;
    const update = () => {
      frame = 0;
      const s = section.current;
      const v = video.current;
      if (!s || !v) return;
      const box = s.getBoundingClientRect();
      const span = box.height - window.innerHeight;
      const progress = span > 0 ? Math.min(1, Math.max(0, -box.top / span)) : 0;
      const t = progress * DEMO.length;
      if (v.readyState >= 1) v.currentTime = Math.min(t, (Number.isFinite(v.duration) ? v.duration : DEMO.length) - 0.05);
      setBeat(DEMO.beats.filter((b) => b.at <= t).length - 1);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      video.current.addEventListener('loadedmetadata', update, { once: true });
      video.current.preload = 'auto';
      video.current.load();
    }, { rootMargin: '50% 0px' });
    near.observe(section.current);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    const onReduce = () => { if (reduce.matches) setMode('still'); };
    reduce.addEventListener('change', onReduce);
    return () => {
      near.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      reduce.removeEventListener('change', onReduce);
    };
  }, []);

  const still = mode === 'still';
  return (
    <section ref={section} className={`scroll-demo scroll-demo--${mode}`} aria-labelledby="demo-heading">
      <div className="scroll-demo__pin">
        <h2 id="demo-heading" className="visually-hidden">The demo</h2>
        <div className="laptop">
          <div className="laptop__lid">
            <div className="laptop__screen">
              <video
                ref={video}
                className="laptop__video"
                src="/demo/bluff-demo-scroll.mp4"
                poster="/demo/bluff-demo-scroll-poster.png"
                muted
                playsInline
                preload="none"
                controls={still}
                width="1120"
                height="700"
                aria-describedby="demo-caption"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
              >
                <a className="link" href="/demo/bluff-demo-scroll.mp4">Download the demo video</a>
              </video>
            </div>
          </div>
          <div className="laptop__base" aria-hidden="true" />
        </div>
        {still && !playing && (
          <button className="button scroll-demo__play" type="button" onClick={() => video.current?.play()}>Play the demo</button>
        )}
        <ol className="scroll-demo__beats" aria-label="What Bluff flags in the demo">
          {DEMO.beats.map((b, i) => (
            <li key={b.at} className={!still && i <= beat ? 'scroll-demo__beat scroll-demo__beat--shown' : 'scroll-demo__beat'}>
              <span className="scroll-demo__time">{clock(b.at)}</span> Possible {b.kind}
            </li>
          ))}
        </ol>
        {!still && <p className="scroll-demo__hint" aria-hidden="true">Scroll to play the demo</p>}
      </div>
    </section>
  );
}
