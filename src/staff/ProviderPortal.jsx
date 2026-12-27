import React from 'react';
import { acknowledge, collect, listPickups } from '../lib/operations.js';
import { staffText } from './staffText.js';

const OPEN = ['requested', 'acknowledged'];
const when = (iso, lang) => (iso ? new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-JO', { dateStyle: 'medium', timeStyle: 'short' }) : '');

// The contracted company's view: only its own pickup requests, with two big actions.
export default function ProviderPortal({ lang }) {
  const t = staffText(lang);
  const [rows, setRows] = React.useState(null);
  const [kg, setKg] = React.useState({});
  const [error, setError] = React.useState('');
  const load = React.useCallback(() => listPickups().then(setRows).catch(() => setError(t.genericError)), [t.genericError]);
  React.useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    setError('');
    try { await fn(); await load(); } catch { setError(t.genericError); }
  };
  const doCollect = (id) => {
    const n = Number(kg[id]);
    if (!(n > 0 && n <= 5000)) { setError(t.badWeight); return; }
    act(() => collect(id, n));
  };

  const open = (rows ?? []).filter((r) => OPEN.includes(r.status));
  const done = (rows ?? []).filter((r) => !OPEN.includes(r.status));
  return (
    <section className="staff-section">
      <h1>{t.portalTitle}</h1>
      {error && <p role="alert" className="staff-error">{error}</p>}
      {!rows && <p className="staff-note">{t.loading}</p>}
      {rows && rows.length === 0 && <p className="staff-note">{t.noRequests}</p>}
      {open.length > 0 && <h2>{t.open}</h2>}
      {open.map((r) => (
        <article key={r.id} className="ops-request" data-request={r.id}>
          <header>
            <strong>{t.material[r.material]}</strong>
            <span className={`ops-chip ${r.status}`}>{t.status[r.status]}</span>
          </header>
          {r.message_ar && <p>{r.message_ar}</p>}
          <p className="ops-meta">{t.estimate(Number(r.est_kg).toFixed(1))} · {t.collectDue}: {when(r.collect_due_at, lang)}</p>
          <div className="ops-actions">
            {r.status === 'requested' && <button type="button" className="btn btn-primary ack" onClick={() => act(() => acknowledge(r.id))}>{t.ack}</button>}
            <label className="staff-field inline">
              <span>{t.weight}</span>
              <input type="number" inputMode="decimal" min="0.1" max="5000" step="0.1" dir="ltr" value={kg[r.id] ?? ''}
                onChange={(e) => setKg((m) => ({ ...m, [r.id]: e.target.value }))} />
            </label>
            <button type="button" className="btn btn-primary" onClick={() => doCollect(r.id)}>{t.collect}</button>
          </div>
        </article>
      ))}
      {done.length > 0 && <h2>{t.done}</h2>}
      {done.map((r) => (
        <article key={r.id} className="ops-request done" data-request={r.id}>
          <header>
            <strong>{t.material[r.material]}</strong>
            <span className={`ops-chip ${r.status}`}>{t.status[r.status]}</span>
          </header>
          {r.weight_kg ? <p className="ops-meta">{t.collectedKg(Number(r.weight_kg))} · {when(r.collected_at, lang)}</p> : null}
        </article>
      ))}
    </section>
  );
}
