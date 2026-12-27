import React from 'react';
import { LogOut } from 'lucide-react';
import { getSupabase } from '../lib/supabase.js';
import { signOut } from '../lib/session.js';
import { getStaffProfile, redeemStaffInvite } from '../lib/staff.js';
import SignIn from './SignIn.jsx';
import Operations from './Operations.jsx';
import ProviderPortal from './ProviderPortal.jsx';
import { staffText } from './staffText.js';
import './staff.css';

const OFFICIALS = ['admin', 'facilities'];

// Who is signed in decides the view: officials get the operations area, the company its portal,
// anyone else signs in with an email code (and takes the invite made for that email).
async function resolve() {
  const { data } = await getSupabase().auth.getSession();
  const user = data?.session?.user;
  if (!user || user.is_anonymous || !user.email) return { view: 'signin' };
  let profile = await getStaffProfile().catch(() => null);
  if (!profile || ![...OFFICIALS, 'provider'].includes(profile.role)) {
    try {
      await redeemStaffInvite();
      profile = await getStaffProfile();
    } catch (e) {
      return { view: e?.code === 'invalid_invite' ? 'noinvite' : 'error', email: user.email };
    }
  }
  return { view: profile.role === 'provider' ? 'portal' : 'ops', profile, email: user.email };
}

export default function StaffApp({ lang }) {
  const t = staffText(lang);
  const [state, setState] = React.useState({ view: 'loading' });
  const refresh = React.useCallback(() => {
    setState({ view: 'loading' });
    resolve().then(setState).catch(() => setState({ view: 'error' }));
  }, []);
  React.useEffect(() => { refresh(); }, [refresh]);
  const out = async () => { await signOut().catch(() => {}); setState({ view: 'signin' }); };

  return (
    <main className="staff">
      {state.view === 'loading' && <p className="staff-note">{t.loading}</p>}
      {state.view === 'signin' && <SignIn lang={lang} onSignedIn={refresh} />}
      {(state.view === 'noinvite' || state.view === 'error') && (
        <div className="staff-card">
          <p role="alert" className="staff-error">{state.view === 'noinvite' ? t.noInvite : t.genericError}</p>
          <button type="button" className="btn btn-ghost" onClick={out}><LogOut size={16} aria-hidden="true" /> {t.signOut}</button>
        </div>
      )}
      {(state.view === 'ops' || state.view === 'portal') && (
        <>
          <div className="staff-who">
            <span>{state.profile.providers?.name ?? state.profile.universities?.name} · {state.email}</span>
            <button type="button" className="btn btn-ghost" onClick={out}><LogOut size={16} aria-hidden="true" /> {t.signOut}</button>
          </div>
          {state.profile.universities?.public_demo && <p className="staff-demo" role="note">{t.demoData}</p>}
          {state.view === 'ops' ? <Operations lang={lang} profile={state.profile} /> : <ProviderPortal lang={lang} />}
        </>
      )}
    </main>
  );
}
