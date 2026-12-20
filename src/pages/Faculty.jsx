import React from 'react';
import { ExternalLink, MapPin, QrCode } from 'lucide-react';
import { ensureSession, getProfile } from '../lib/session.js';
import { listStations, tourUrl } from '../lib/stations.js';
import { getAccumulation, listOpenReportsAll } from '../lib/operations.js';
import { facultyText } from './facultyText.js';
import QrSheet from './QrSheet.jsx';
import './faculty.css';

// The demo tenant shown to visitors who have not joined a university yet.
export const ZUJ_DEMO = '00000000-0000-4000-8000-0000000000d1';
const OFFICIALS = ['admin', 'facilities'];

// The real Faculty of Business (Matterport tour) next to its sorting stations. Officials also see the
// estimated amount waiting at each station, open reports, and the printable QR sheet.
export default function Faculty({ lang }) {
  const t = facultyText(lang);
  const [state, setState] = React.useState({ status: 'loading' });
  const [selected, setSelected] = React.useState(null);
  const [sheet, setSheet] = React.useState(false);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await ensureSession();
        const profile = await getProfile().catch(() => null);
        const university = profile?.university_id ?? ZUJ_DEMO;
        const official = OFFICIALS.includes(profile?.role);
        const stations = await listStations(university);
        const [fill, reports] = official
          ? await Promise.all([getAccumulation(university).catch(() => []), listOpenReportsAll().catch(() => [])])
          : [[], []];
        if (alive) setState({ status: 'ready', university, official, stations, fill, reports });
      } catch {
        if (alive) setState({ status: 'error' });
      }
    })();
    return () => { alive = false; };
  }, []);

  if (state.status === 'loading') return <main className="faculty"><p className="faculty-note">{t.loading}</p></main>;
  if (state.status === 'error') return <main className="faculty"><p className="faculty-note" role="alert">{t.error}</p></main>;
  if (sheet) return <QrSheet lang={lang} universityId={state.university} onBack={() => setSheet(false)} />;

  const current = state.stations.find((s) => s.id === selected) ?? null;
  const src = tourUrl(current);
  const fillOf = (id) => state.fill.filter((f) => f.location_id === id && Number(f.est_kg) > 0);
  const reportsAt = (id) => state.reports.filter((r) => r.location_id === id).length;

  return (
    <main className="faculty">
      <header className="faculty-head">
        <span className="kicker">{t.kicker}</span>
        <h1>{t.title}</h1>
        <p>{t.sub}</p>
      </header>
      <div className="faculty-body">
        <div className="faculty-tour-wrap">
          <iframe className="faculty-tour" title={t.tourTitle} src={src} allow="xr-spatial-tracking; fullscreen" allowFullScreen loading="lazy" />
          <a className="faculty-open" href={src} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" /> {t.openTour}</a>
        </div>
        <section className="faculty-stations" aria-label={t.title}>
          {state.official && (
            <button type="button" className="btn btn-ghost faculty-qr" onClick={() => setSheet(true)}>
              <QrCode size={16} aria-hidden="true" /> {t.qrSheet}
            </button>
          )}
          <ul>
            {state.stations.map((s) => (
              <li key={s.id}>
                <button type="button" className={`station-card ${selected === s.id ? 'on' : ''}`} aria-pressed={selected === s.id} onClick={() => setSelected(s.id)}>
                  <span className="station-top">
                    <MapPin size={16} aria-hidden="true" />
                    <strong>{s.name}</strong>
                    <span className={`station-status ${s.status}`}>{s.status === 'active' ? t.active : t.proposed}</span>
                  </span>
                  {s.floor && <span className="station-floor">{s.floor}</span>}
                  <span className="station-bins">{t.bins}</span>
                  {state.official && fillOf(s.id).length > 0 && (
                    <span className="station-fill">
                      {t.fill}: {fillOf(s.id).map((f) => `${t.material[f.material] ?? f.material} ${t.kg(Number(f.est_kg).toFixed(1))}`).join(' · ')}
                    </span>
                  )}
                  {state.official && reportsAt(s.id) > 0 && <span className="station-reports">{t.openReports(reportsAt(s.id))}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
