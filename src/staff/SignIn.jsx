import React from 'react';
import { sendCode, signInWithPassword, verifyCode } from '../lib/staff.js';
import { staffText } from './staffText.js';

// Email and password (the default: no email is sent), or email and the code sent to it
// (or one already received, which stays valid for an hour).
export default function SignIn({ lang, onSignedIn }) {
  const t = staffText(lang);
  const [email, setEmail] = React.useState('');
  const [code, setCode] = React.useState('');
  const [mode, setMode] = React.useState('password');
  const [password, setPassword] = React.useState('');
  const [sent, setSent] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');

  const run = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) {
      setError(e?.code === 'bad_password' ? t.badPassword : e?.code === 'bad_code' ? t.badCode : e?.code === 'rate_limited' ? t.rateLimited : t.genericError);
    } finally { setBusy(false); }
  };

  return (
    <div className="staff-card staff-signin">
      <h1>{t.signInTitle}</h1>
      <p className="staff-sub">{t.signInSub}</p>
      <div className="staff-modes" role="group" aria-label={t.modeLabel}>
        {['password', 'code'].map((m) => (
          <button key={m} type="button" className={`btn ${mode === m ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={mode === m}
            onClick={() => { setMode(m); setError(''); setSent(false); setCode(''); }}>
            {m === 'password' ? t.modePassword : t.modeCode}
          </button>
        ))}
      </div>
      {mode === 'password' ? (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await signInWithPassword(email, password); onSignedIn(); }); }}>
          <label className="staff-field">
            <span>{t.email}</span>
            <input type="email" required autoComplete="username" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="staff-field">
            <span>{t.password}</span>
            <input type="password" required autoComplete="current-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>{t.signIn}</button>
        </form>
      ) : !sent ? (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await sendCode(email); setSent(true); }); }}>
          <label className="staff-field">
            <span>{t.email}</span>
            <input type="email" required autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>{t.sendCode}</button>
          {/* A code already received stays valid for an hour: enter it without asking for a new email. */}
          <button type="button" className="btn btn-ghost" disabled={busy}
            onClick={(e) => { if (e.currentTarget.form.reportValidity()) { setError(''); setSent(true); } }}>{t.haveCode}</button>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await verifyCode(email, code); onSignedIn(); }); }}>
          <p className="staff-sub">{t.codeSent(email.trim().toLowerCase())}</p>
          <label className="staff-field">
            <span>{t.code}</span>
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10} required dir="ltr"
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>{t.verify}</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setSent(false); setCode(''); }}>{t.otherEmail}</button>
        </form>
      )}
      {error && <p role="alert" className="staff-error">{error}</p>}
    </div>
  );
}
