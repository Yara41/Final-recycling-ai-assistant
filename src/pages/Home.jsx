import React from 'react';
import { X } from 'lucide-react';
import { copy } from './copy.js';
import { ensureSession, getProfile } from '../lib/session.js';
import { listStations, tourUrl } from '../lib/stations.js';
import { detectDevice, shouldUse3D } from '../campus/gate.js';
import { DEMO_FACULTY_UNI, FALLBACK_STATIONS, LEVELS, askAbout, placeStations } from '../model/stationsLayout.js';
import './home3d.css';

export const DEMO_UNI = '00000000-0000-4000-8000-000000000001';
const FacultyModel = React.lazy(() => import('../model/FacultyModel.jsx'));
const BIN_COLORS = { paper: '#16a34a', plastic: '#2563eb', metal: '#ca8a04', general: '#6b7280' };
// Until the visitor takes over, the model shows outside, then the ground floor, then the first floor.
const TOUR = ['out', 0, 1];
const TOUR_MS = 7000;
const viewOfLevel = (level) => (level < 0 ? 'out' : level);

// ?3d=1 forces the live model (tests, demos), ?3d=0 the still photo. Reduced motion also keeps it still.
function want3D() {
  try {
    const force = new URLSearchParams(window.location.search).get('3d');
    if (force === '1') return true;
    if (force === '0') return false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return shouldUse3D(detectDevice());
  } catch {
    return false;
  }
}

class ModelBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

// The faculty's sorting stations: the visitor's own university when it has stations, else the demo faculty,
// else the built-in list (so the model always shows the six stations, even offline).
function useStations() {
  const [stations, setStations] = React.useState(() => placeStations(FALLBACK_STATIONS));
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await ensureSession();
        const profile = await getProfile().catch(() => null);
        let list = profile?.university_id ? await listStations(profile.university_id).catch(() => []) : [];
        if (!list.length) list = await listStations(DEMO_FACULTY_UNI);
        if (alive && list.length) setStations(placeStations(list));
      } catch { /* keep the built-in list */ }
    })();
    return () => { alive = false; };
  }, []);
  return stations;
}

function Still({ alt }) {
  return (
    <div className="home3d-still">
      <picture>
        <source media="(max-width: 640px) and (orientation: portrait)" srcSet="/faculty/front-phone.webp" />
        <img src="/faculty/front-wide.webp" alt={alt} />
      </picture>
    </div>
  );
}

// The landing page is the Faculty of Business itself: a 3D model that turns slowly, shows the plaza outside
// and each floor cut open like the tour's dollhouse view, with the sorting stations in place. A station's
// card links to the AI agent and to the virtual tour.
export default function Home({ lang, onAsk }) {
  const c = copy(lang).home;
  const stations = useStations();
  const [live] = React.useState(want3D);
  const [view, setView] = React.useState('out');
  const [selected, setSelected] = React.useState(null);
  const touched = React.useRef(false);
  const current = stations.find((s) => s.id === selected) ?? null;
  // Wide screens: the title card takes one side (the right in Arabic), so the model is centred on the other.
  // Phones: the station card is a sheet at the bottom, so the picture moves up while it is open.
  const [screen, setScreen] = React.useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  React.useEffect(() => {
    const on = () => setScreen({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const shift = screen.w > 1000
    ? [current ? 0 : (lang === 'en' ? -1 : 1) * 200, 0]
    : screen.w <= 700 && current ? [0, Math.round(screen.h * 0.2)] : [0, 0];

  React.useEffect(() => {
    if (!live) return undefined;
    let i = 0;
    const t = setInterval(() => {
      if (touched.current) { clearInterval(t); return; }
      i = (i + 1) % TOUR.length;
      setView(TOUR[i]);
    }, TOUR_MS);
    return () => clearInterval(t);
  }, [live]);

  const choose = (id) => {
    setSelected(id);
    const s = stations.find((x) => x.id === id);
    if (s) { touched.current = true; setView(viewOfLevel(s.level)); }
  };
  const show = (v) => { touched.current = true; setSelected(null); setView(v); };
  // Phones list only the stations of the current view, so the list stays one short row.
  const phone = screen.w <= 700 && live;
  const byLevel = LEVELS.filter((level) => !phone || viewOfLevel(level) === view)
    .map((level) => ({ level, list: stations.filter((s) => s.level === level) }));
  const materials = (s) => [...new Set([...(s.materials?.length ? s.materials : ['paper', 'plastic', 'metal']), 'general'])];

  return (
    <main className="home3d" data-view={String(view)} data-renderer={live ? '3d' : 'still'} data-card={current ? 'true' : undefined}>
      <div className="home3d-stage">
        {live ? (
          <ModelBoundary fallback={<Still alt={c.photoAlt} />}>
            <React.Suspense fallback={<Still alt={c.photoAlt} />}>
              <FacultyModel stations={stations} selected={selected} view={view} onSelect={choose} onInteract={() => { touched.current = true; }} lang={lang} shift={shift} />
            </React.Suspense>
          </ModelBoundary>
        ) : <Still alt={c.photoAlt} />}
      </div>

      <section className="home3d-panel">
        <span className="kicker">{c.kicker}</span>
        <h1>{c.title}</h1>
        <p>{c.text}</p>
        {live && (
          <div className="home3d-views" role="group" aria-label={c.viewLabel}>
            {TOUR.map((v) => (
              <button key={String(v)} type="button" className={`btn ${view === v ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={view === v} onClick={() => show(v)}>
                {c.views[String(v)]}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="btn btn-primary home3d-cta" onClick={() => onAsk?.('')}>{c.cta}</button>
      </section>

      {!current && (
        <nav className="home3d-stations" aria-label={c.stationsLabel}>
          {byLevel.map(({ level, list }) => list.length > 0 && (
            <div key={level} className="home3d-floor">
              <span className="home3d-floor-name">{c.floors[level]}</span>
              <div className="home3d-floor-list">
                {list.map((s) => (
                  <button key={s.id} type="button" className="home3d-station" onClick={() => choose(s.id)}>♻ {s.name}</button>
                ))}
              </div>
            </div>
          ))}
          {live && <p className="home3d-hint">{c.hint}</p>}
        </nav>
      )}

      {current && (
        <aside className="home3d-card" aria-labelledby="station-title">
          <header>
            <div>
              <span className={`home3d-status ${current.status === 'active' ? 'active' : 'proposed'}`}>{current.status === 'active' ? c.active : c.proposed}</span>
              <h2 id="station-title">{current.name}</h2>
              <p className="home3d-floor-name">{current.floor ?? c.floors[current.level]}</p>
            </div>
            <button type="button" className="home3d-close" aria-label={c.close} onClick={() => choose(null)}><X size={20} aria-hidden="true" /></button>
          </header>
          <h3>{c.binsTitle}</h3>
          <ul className="home3d-bins">
            {materials(current).map((m) => (
              <li key={m}><i style={{ background: BIN_COLORS[m] ?? '#6b7280' }} aria-hidden="true" /><b>{c.bins[m] ?? m}</b><span>{c.binHints[m] ?? ''}</span></li>
            ))}
          </ul>
          <div className="home3d-actions">
            <button type="button" className="btn btn-primary" onClick={() => onAsk?.(askAbout(current, lang))}>{c.ask}</button>
            <a className="btn btn-ghost" href={tourUrl(current)} target="_blank" rel="noopener noreferrer">{c.tour}</a>
          </div>
        </aside>
      )}

      <footer className="home3d-foot">{c.demoNote} · {c.footer}</footer>
    </main>
  );
}
