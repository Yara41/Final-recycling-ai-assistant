import React from 'react';
import { Bot, Copy, MessageCircle, Printer, QrCode, Send } from 'lucide-react';
import { getAccumulation, getProviderReport, getReportSummary, listOpenReportsAll, listPickups, requestPickup, runOperationsNow, whatsappLink } from '../lib/operations.js';
import { listStations } from '../lib/stations.js';
import { listCampaigns } from '../lib/game.js';
import { addProvider, createStaffInvite, listInvites, listProviders, listStaff } from '../lib/staff.js';
import QrSheet from '../pages/QrSheet.jsx';
import { staffText } from './staffText.js';

const OPEN = ['requested', 'acknowledged'];
const MATERIALS = ['paper', 'plastic', 'metal'];
const when = (iso, lang) => (iso ? new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-JO', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const day = (d) => d.toISOString().slice(0, 10);
// The agent's latest note to officials about a request (escalation or missed pickup), if any.
const latestNote = (r) => [...(r.pickup_notes ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;

function Requests({ t, lang }) {
  const [rows, setRows] = React.useState(null);
  const [note, setNote] = React.useState('');
  const [material, setMaterial] = React.useState('paper');
  const [msg, setMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(() => listPickups(undefined, { notes: true }).then(setRows).catch(() => setRows([])), []);
  React.useEffect(() => { load(); }, [load]);
  const now = Date.now();
  const sorted = [...(rows ?? [])].sort((a, b) => (OPEN.includes(b.status) - OPEN.includes(a.status)) || (b.requested_at > a.requested_at ? 1 : -1));
  const run = async (fn) => {
    setBusy(true); setMsg('');
    try { setMsg(await fn()); await load(); } catch { setMsg(t.genericError); } finally { setBusy(false); }
  };

  return (
    <div className="ops-panel">
      <div className="ops-tools">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(async () => t.ran(await runOperationsNow()))}>
          <Bot size={16} aria-hidden="true" /> {t.runNow}
        </button>
      </div>
      {msg && <p className="staff-ok" role="status">{msg}</p>}
      {rows && sorted.length === 0 && <p className="staff-note">{t.noRequests}</p>}
      {sorted.map((r) => {
        const overdue = r.status === 'requested' && new Date(r.ack_due_at).getTime() < now;
        return (
          <article key={r.id} className={`ops-request ${OPEN.includes(r.status) ? '' : 'done'}`} data-request={r.id}>
            <header>
              <strong>{t.material[r.material]}</strong>
              <span className={`ops-chip ${r.status}`}>{t.status[r.status]}</span>
              {overdue && <span className="ops-chip late">{t.overdue}</span>}
              {r.escalated_at && <span className="ops-chip late">{t.escalated}</span>}
            </header>
            <p className="ops-meta">{t.reason[r.reason]} · {t.requestedAt}: {when(r.requested_at, lang)}</p>
            {r.message_ar && <p>{r.message_ar}</p>}
            {latestNote(r) && <p className="ops-note" data-note={latestNote(r).kind}>{latestNote(r).message_ar}</p>}
            <p className="ops-meta">
              {r.status === 'collected' ? t.collectedKg(Number(r.weight_kg)) : t.estimate(Number(r.est_kg).toFixed(1))}
              {OPEN.includes(r.status) && ` · ${t.ackDue}: ${when(r.ack_due_at, lang)} · ${t.collectDue}: ${when(r.collect_due_at, lang)}`}
            </p>
            {OPEN.includes(r.status) && r.message_ar && (
              <a className="btn btn-ghost" href={whatsappLink(r.providers?.whatsapp, r.message_ar)} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={16} aria-hidden="true" /> {t.whatsapp}
              </a>
            )}
          </article>
        );
      })}
      <form className="staff-card ops-form" onSubmit={(e) => { e.preventDefault(); run(async () => { await requestPickup({ material, note: note || null }); setNote(''); return t.requestSent; }); }}>
        <h2>{t.newRequest}</h2>
        <label className="staff-field"><span>{t.materialLabel}</span>
          <select aria-label={t.materialLabel} value={material} onChange={(e) => setMaterial(e.target.value)}>
            {MATERIALS.map((m) => <option key={m} value={m}>{t.material[m]}</option>)}
          </select>
        </label>
        <label className="staff-field"><span>{t.note}</span><input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
        <button type="submit" className="btn btn-primary" disabled={busy}><Send size={16} aria-hidden="true" /> {t.send}</button>
      </form>
    </div>
  );
}

function Stations({ t, lang, universityId }) {
  const [data, setData] = React.useState(null);
  const [sheet, setSheet] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    Promise.all([listStations(universityId), getAccumulation(universityId), listOpenReportsAll()])
      .then(([stations, fill, reports]) => alive && setData({ stations, fill, reports }))
      .catch(() => alive && setData({ stations: [], fill: [], reports: [] }));
    return () => { alive = false; };
  }, [universityId]);
  if (sheet) return <QrSheet lang={lang} universityId={universityId} onBack={() => setSheet(false)} />;
  if (!data) return <p className="staff-note">{t.loading}</p>;
  return (
    <div className="ops-panel">
      <div className="ops-tools">
        <button type="button" className="btn btn-ghost" onClick={() => setSheet(true)}><QrCode size={16} aria-hidden="true" /> {t.qrSheet}</button>
      </div>
      <h2>{t.fillTitle}</h2>
      <div className="ops-table" role="table">
        {data.stations.map((s) => (
          <div key={s.id} className="ops-row" role="row">
            <strong role="cell">{s.name}</strong>
            <span role="cell">
              {MATERIALS.map((m) => `${t.material[m]}: ${t.collectedKg(Number(data.fill.find((f) => f.location_id === s.id && f.material === m)?.est_kg ?? 0).toFixed(1))}`).join(' · ')}
            </span>
            <span role="cell">{t.openReports}: {data.reports.filter((r) => r.location_id === s.id).length}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Report({ t, universityId }) {
  const [from, setFrom] = React.useState(() => { const d = new Date(); d.setDate(1); return day(d); });
  const [to, setTo] = React.useState(() => day(new Date(Date.now() + 86400000)));
  const [data, setData] = React.useState(null);
  const [summary, setSummary] = React.useState('');
  React.useEffect(() => {
    let alive = true;
    setData(null); setSummary('');
    const f = new Date(from).toISOString(), e = new Date(to).toISOString();
    getProviderReport(universityId, f, e).then((r) => alive && setData(r)).catch(() => alive && setData({}));
    getReportSummary(f, e).then((s) => alive && setSummary(s)).catch(() => {});
    return () => { alive = false; };
  }, [universityId, from, to]);
  const kg = data?.kg_by_material ?? {};
  const tile = (label, value) => <div className="ops-tile"><span>{label}</span><strong>{value ?? '–'}</strong></div>;
  return (
    <div className="ops-panel ops-report">
      <div className="ops-tools">
        <label className="staff-field inline"><span>{t.from}</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="staff-field inline"><span>{t.to}</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button type="button" className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> {t.print}</button>
      </div>
      {!data ? <p className="staff-note">{t.loading}</p> : (
        <>
          <div className="ops-tiles">
            {tile(t.sent, data.sent)}
            {tile(t.acknowledged, data.acknowledged)}
            {tile(t.medianAck, data.median_ack_hours === null || data.median_ack_hours === undefined ? null : t.hours(Number(data.median_ack_hours)))}
            {tile(t.onTime, data.on_time_pct === null || data.on_time_pct === undefined ? null : `${data.on_time_pct}٪`)}
            {tile(t.missed, data.missed)}
          </div>
          {summary && <div className="staff-card"><h2>{t.agentSummary}</h2><p>{summary}</p></div>}
          <div className="staff-card">
            <h2>{t.greenmetric}</h2>
            <p>{t.collected}: {MATERIALS.map((m) => `${t.material[m]} ${t.collectedKg(Number(kg[m] ?? 0))}`).join(' · ')}</p>
            <p>{t.accuracy}: {data.sorting_accuracy_pct === null || data.sorting_accuracy_pct === undefined ? '–' : `${data.sorting_accuracy_pct}٪`}</p>
          </div>
        </>
      )}
    </div>
  );
}

function Campaigns({ t, lang }) {
  const [rows, setRows] = React.useState(null);
  const [copied, setCopied] = React.useState(null);
  React.useEffect(() => { listCampaigns().then(setRows).catch(() => setRows([])); }, []);
  const CAT = { general: 'النفايات العامة', paper: 'الورق والكرتون', plastic: 'البلاستيك', metal: 'المعادن', organic: 'بقايا الطعام' };
  if (!rows) return <p className="staff-note">{t.loading}</p>;
  if (!rows.length) return <p className="staff-note">{t.noCampaigns}</p>;
  return (
    <div className="ops-panel">
      {rows.map((c) => {
        const post = lang === 'en' ? c.message_en : c.message_ar;
        return (
          <article key={c.id} className="ops-request">
            <header><strong>{t.focus}: {lang === 'en' ? c.focus_category : CAT[c.focus_category] ?? c.focus_category}</strong><span className="ops-meta">{c.week_start}</span></header>
            <p>{post}</p>
            <p className="ops-meta">{t.before}: {c.baseline_error_rate ?? '–'}٪{c.result_error_rate !== null && c.result_error_rate !== undefined ? ` · ${t.after}: ${c.result_error_rate}٪` : ''}</p>
            {c.verdict_ar && lang !== 'en' && <p className="staff-ok">{c.verdict_ar}</p>}
            <button type="button" className="btn btn-ghost" onClick={() => { navigator.clipboard?.writeText(post).catch(() => {}); setCopied(c.id); }}>
              <Copy size={16} aria-hidden="true" /> {copied === c.id ? t.copied : t.copyPost}
            </button>
          </article>
        );
      })}
    </div>
  );
}

function Team({ t, universityId }) {
  const [data, setData] = React.useState({ staff: [], invites: [], providers: [] });
  const [form, setForm] = React.useState({ email: '', role: 'facilities', providerId: '' });
  const [prov, setProv] = React.useState({ name: '', email: '', whatsapp: '' });
  const [msg, setMsg] = React.useState('');
  const load = React.useCallback(() => Promise.all([listStaff(universityId), listInvites(universityId), listProviders()])
    .then(([staff, invites, providers]) => setData({ staff, invites, providers })).catch(() => {}), [universityId]);
  React.useEffect(() => { load(); }, [load]);
  const run = async (fn, ok) => { setMsg(''); try { await fn(); setMsg(ok); await load(); } catch { setMsg(t.genericError); } };
  return (
    <div className="ops-panel">
      <form className="staff-card ops-form" onSubmit={(e) => { e.preventDefault(); run(() => createStaffInvite({ email: form.email, role: form.role, providerId: form.role === 'provider' ? form.providerId || null : null }), t.invited); }}>
        <h2>{t.inviteTitle}</h2>
        <label className="staff-field"><span>{t.inviteEmail}</span><input type="email" required dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label className="staff-field"><span>{t.role}</span>
          <select aria-label={t.role} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {['facilities', 'admin', 'provider'].map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}
          </select>
        </label>
        {form.role === 'provider' && (
          <label className="staff-field"><span>{t.provider}</span>
            <select aria-label={t.provider} required value={form.providerId} onChange={(e) => setForm({ ...form, providerId: e.target.value })}>
              <option value="" />
              {data.providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <button type="submit" className="btn btn-primary">{t.sendInvite}</button>
        <p className="ops-meta">{t.inviteHint}</p>
      </form>
      {msg && <p className="staff-ok" role="status">{msg}</p>}
      <div className="staff-card">
        <h2>{t.staffList}</h2>
        <ul className="ops-list">{data.staff.map((s) => <li key={s.user_id}><span dir="ltr">{s.email}</span> · {t.roles[s.role]}{s.provider_name ? ` (${s.provider_name})` : ''}</li>)}</ul>
        <h2>{t.invites}</h2>
        <ul className="ops-list">{data.invites.map((i) => <li key={i.id}><span dir="ltr">{i.email}</span> · {t.roles[i.role]} · {i.redeemed_at ? t.redeemed : t.pending}</li>)}</ul>
      </div>
      <form className="staff-card ops-form" onSubmit={(e) => { e.preventDefault(); run(() => addProvider(prov), t.providerAdded); }}>
        <h2>{t.addProvider}</h2>
        <label className="staff-field"><span>{t.providerName}</span><input required value={prov.name} onChange={(e) => setProv({ ...prov, name: e.target.value })} /></label>
        <label className="staff-field"><span>{t.providerEmail}</span><input type="email" dir="ltr" value={prov.email} onChange={(e) => setProv({ ...prov, email: e.target.value })} /></label>
        <label className="staff-field"><span>{t.providerWhatsapp}</span><input inputMode="tel" dir="ltr" value={prov.whatsapp} onChange={(e) => setProv({ ...prov, whatsapp: e.target.value })} /></label>
        <button type="submit" className="btn btn-ghost">{t.add}</button>
      </form>
    </div>
  );
}

// The officials' area: requests to the company, stations, the company's performance, campaigns and the team.
export default function Operations({ lang, profile }) {
  const t = staffText(lang);
  const tabs = ['requests', 'stations', 'report', 'campaigns', ...(profile.role === 'admin' ? ['team'] : [])];
  const [tab, setTab] = React.useState('requests');
  const uni = profile.university_id;
  return (
    <section className="staff-section">
      <h1>{t.opsTitle}</h1>
      <nav className="seg ops-tabs" role="tablist" aria-label={t.opsTitle}>
        {tabs.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{t.tabs[id]}</button>
        ))}
      </nav>
      {tab === 'requests' && <Requests t={t} lang={lang} />}
      {tab === 'stations' && <Stations t={t} lang={lang} universityId={uni} />}
      {tab === 'report' && <Report t={t} universityId={uni} />}
      {tab === 'campaigns' && <Campaigns t={t} lang={lang} />}
      {tab === 'team' && <Team t={t} universityId={uni} />}
    </section>
  );
}
