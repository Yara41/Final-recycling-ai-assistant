import React from 'react';
import AgentCampus from './AgentCampus.jsx';
import { effectsForCards } from '../campus/effects.js';
import { text } from '../campus/text.js';
import { detectDevice, shouldUse3D } from '../campus/gate.js';
import { useFacultyStations } from '../model/useFacultyStations.js';

const FacultyModel = React.lazy(() => import('../model/FacultyModel.jsx'));
const BADGE_MS = 2700;
const viewOfLevel = (level) => (level < 0 ? 'out' : level);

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

class Boundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

// The Faculty of Business behind the agent chat, on the station the visitor scanned (or the plaza station).
// Each new batch of action cards shows once over that station: +N after a logged item, a notice after a report.
// The weekly replay keeps its own campus scene.
export default function AgentFaculty({ universityId, lang, actions, replay, onReplayEnd, station }) {
  const t = text(lang);
  const stations = useFacultyStations();
  const [live] = React.useState(want3D);
  const [badge, setBadge] = React.useState(null);
  const [wide, setWide] = React.useState(() => window.innerWidth >= 900);
  const played = React.useRef(new Set());
  // The badge's timer lives in a ref: a new batch of cards must not cancel it (it would stay stuck).
  const timer = React.useRef(0);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  React.useEffect(() => {
    const on = () => setWide(window.innerWidth >= 900);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const focus = stations.find((s) => s.id === station?.id || s.name === station?.name)
    ?? stations.find((s) => s.level < 0) ?? stations[0] ?? null;

  React.useEffect(() => {
    if (!actions?.id || played.current.has(actions.id)) return;
    played.current.add(actions.id);
    const fx = effectsForCards(actions.cards, { plazaBins: [{ id: 'general' }, { id: 'paper' }, { id: 'plastic' }, { id: 'metal' }] });
    const last = fx.filter((e) => e.type !== 'resolved').at(-1);
    if (!last) return;
    setBadge(last.type === 'flight'
      ? { key: `${actions.id}-plus`, text: `+${last.points}`, tone: 'plus' }
      : { key: `${actions.id}-warn`, text: t.reportSent, tone: 'warn' });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setBadge(null), BADGE_MS);
  }, [actions, t.reportSent]);

  if (replay || !live) {
    return <AgentCampus universityId={universityId} lang={lang} actions={actions} replay={replay} onReplayEnd={onReplayEnd} />;
  }
  return (
    <div className="campus-agent agent-faculty">
      <Boundary>
        <React.Suspense fallback={null}>
          <FacultyModel
            calm stations={stations} selected={focus?.id ?? null} view={focus ? viewOfLevel(focus.level) : 'out'}
            onSelect={() => {}} lang={lang} badge={badge}
            // The chat sheet is on the right on wide screens: centre the station in the free part.
            shift={wide ? [220, 0] : [0, 0]}
          />
        </React.Suspense>
      </Boundary>
    </div>
  );
}
