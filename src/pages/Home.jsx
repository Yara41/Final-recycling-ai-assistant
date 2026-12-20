import React from 'react';
import { copy } from './copy.js';
import './pages.css';

export const DEMO_UNI = '00000000-0000-4000-8000-000000000001';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
// How much screen n is in view: 1 when centred, 0 one screen away.
const near = (p, n) => clamp01(1 - Math.abs(p - n));
// Scroll progress in screens (0..4).
const progress = () => Math.min(4, Math.max(0, window.scrollY / window.innerHeight));

// Where the "camera" looks on the faculty photo for each screen: [x %, y %, zoom].
const FRAMES = [[50, 50, 1.0], [50, 62, 1.12], [42, 70, 1.2], [60, 58, 1.16], [50, 46, 1.05]];
const lerp = (a, b, k) => a + (b - a) * k;
function frameAt(p) {
  const i = Math.min(FRAMES.length - 2, Math.floor(p));
  const f = p - i; const k = f * f * (3 - 2 * f);
  return FRAMES[i].map((v, j) => lerp(v, FRAMES[i + 1][j], k));
}

// The landing page: five screens, one idea each, over the real Faculty of Business
// (photo from its official virtual tour; a slow drift moves it, scrolling reframes it).
export default function Home({ lang, onStart, onFaculty, onStaff }) {
  const c = copy(lang).home;
  const [screen, setScreen] = React.useState(0);
  const photo = React.useRef(null);
  const plus = React.useRef(null);
  const warn = React.useRef(null);
  const card = React.useRef(null);
  const result = React.useRef(null);
  const reduce = React.useMemo(() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } }, []);

  React.useEffect(() => {
    // Each swipe lands on one screen (CSS scroll snap, home page only).
    document.documentElement.classList.add('snap-home');
    return () => document.documentElement.classList.remove('snap-home');
  }, []);

  // One loop reframes the photo and shows the cards of the current screen. No React render per frame.
  React.useEffect(() => {
    let raf = 0, last = -1;
    const show = (el, on) => { if (el) { el.style.opacity = on ? '1' : '0'; el.style.visibility = on ? 'visible' : 'hidden'; } };
    const tick = () => {
      const p = progress();
      const n = Math.round(p);
      if (n !== last) { last = n; setScreen(n); }
      if (photo.current && !reduce) {
        const [x, y, z] = frameAt(p);
        photo.current.style.setProperty('--fx', `${x.toFixed(2)}%`);
        photo.current.style.setProperty('--fy', `${y.toFixed(2)}%`);
        photo.current.style.setProperty('--fz', z.toFixed(3));
      }
      const snap = clamp01((near(p, 1) - 0.35) / 0.65);
      if (card.current) {
        card.current.style.opacity = snap.toFixed(3);
        card.current.style.visibility = snap > 0 ? 'visible' : 'hidden';
        card.current.style.transform = `translate(-50%, -50%) scale(${(0.92 + snap * 0.08).toFixed(3)})`;
      }
      if (result.current) result.current.style.opacity = clamp01((p - 0.85) / 0.15).toFixed(3);
      show(plus.current, near(p, 2) > 0.5);
      show(warn.current, near(p, 3) > 0.5);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduce]);

  // Numbers such as +10 keep their order inside Arabic text.
  const title = (tt, level) => React.createElement(level === 1 ? 'h1' : 'h2', null, tt[0], <em dir={/^[+\d]/.test(tt[1]) ? 'ltr' : undefined}>{tt[1]}</em>, tt[2]);

  return (
    <main className="home" data-screen={screen}>
      <div className="home-faculty" ref={photo}>
        <picture>
          <source media="(max-width: 640px) and (orientation: portrait)" srcSet="/faculty/front-phone.webp" />
          <img src="/faculty/front-wide.webp" alt={c.photoAlt} fetchpriority="high" />
        </picture>
      </div>
      <div className="home-scrim" aria-hidden="true" />
      <div className="story-tags" aria-hidden="true">
        <span ref={plus} className="story-tag plus" style={{ visibility: 'hidden', opacity: 0 }}>+10</span>
        <span ref={warn} className="story-tag warn" style={{ visibility: 'hidden', opacity: 0 }}>{c.pickupSent}</span>
      </div>
      <div ref={card} className="snap-card" aria-hidden="true" style={{ opacity: 0, visibility: 'hidden' }}>
        <img src="/items/bottle.webp" alt="" />
        <i className="c1" /><i className="c2" /><i className="c3" /><i className="c4" />
        <span className="scan" />
        <span ref={result} className="result" style={{ opacity: 0 }}><b />{c.scan}</span>
      </div>
      <nav className="rail" aria-hidden="true">{c.screens.map((s, i) => <i key={s.kicker} className={i === screen ? 'on' : undefined} />)}</nav>

      {c.screens.map((s, i) => (
        <section className={`screen${i === screen ? ' active' : ''}`} data-screen={i} key={s.kicker}>
          <div className="screen-text">
            <span className="kicker">{s.kicker}</span>
            {title(s.title, i === 0 ? 1 : 2)}
            {s.text && <p>{s.text}</p>}
            {s.cta && (
              <div className="screen-cta">
                {i === 0
                  ? <button type="button" className="btn btn-primary" onClick={onStart}>{s.cta[0]}</button>
                  : <>
                      <button type="button" className="btn btn-primary" onClick={onFaculty}>{s.cta[0]}</button>
                      <button type="button" className="btn btn-ghost" onClick={onStart}>{s.cta[1]}</button>
                    </>}
              </div>
            )}
            {s.hint && <span className="hint"><i />{s.hint}</span>}
          </div>
        </section>
      ))}
      <footer className="site-footer">
        {c.footer}
        {onStaff && <button type="button" className="footer-link" onClick={onStaff}>{c.staffLink}</button>}
      </footer>
    </main>
  );
}
