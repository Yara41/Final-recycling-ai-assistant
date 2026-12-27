import React from 'react';
import qrcode from 'qrcode-generator';
import { ArrowLeft, ArrowRight, Printer } from 'lucide-react';
import { stationLink, stationQrTokens } from '../lib/stations.js';
import { facultyText } from './facultyText.js';
import './faculty.css';

// The QR code of a station's link, as an SVG string (scales cleanly when printed).
function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

// One printable A4 page per station: its QR code, its name and what goes in each bin.
export default function QrSheet({ lang, universityId, onBack }) {
  const t = facultyText(lang);
  const [stations, setStations] = React.useState(null);
  React.useEffect(() => {
    let alive = true;
    stationQrTokens(universityId).then((s) => alive && setStations(s)).catch(() => alive && setStations([]));
    return () => { alive = false; };
  }, [universityId]);
  const Back = lang === 'en' ? ArrowLeft : ArrowRight;

  return (
    <main className="qr-sheet">
      <div className="qr-tools">
        <button type="button" className="btn btn-ghost" onClick={onBack}><Back size={16} aria-hidden="true" /> {t.back}</button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> {t.print}</button>
      </div>
      {!stations && <p className="faculty-note">{t.loading}</p>}
      {(stations ?? []).map((s) => (
        <section key={s.id} className="qr-page">
          <span className="kicker">{t.kicker}</span>
          <h2>{s.name}</h2>
          {s.floor && <p className="qr-floor">{s.floor}</p>}
          {/* qrcode-generator builds the SVG from the URL only; no user HTML goes into it. */}
          <div className="qr-code" dangerouslySetInnerHTML={{ __html: qrSvg(stationLink(s.qr_token)) }} />
          <p className="qr-scan">{t.scanHere}</p>
          <p className="qr-nfc" dir="ltr">{t.nfcLink}: {stationLink(s.qr_token, 'nfc')}</p>
          <ul className="qr-bins">{t.binLines.map((line) => <li key={line}>{line}</li>)}</ul>
          <p className="qr-brand">EcoWasteAI</p>
        </section>
      ))}
    </main>
  );
}
