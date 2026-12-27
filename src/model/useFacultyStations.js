// The Faculty of Business stations shown on the 3D model (home page and agent page).
import React from 'react';
import { ensureSession, getProfile } from '../lib/session.js';
import { listStations } from '../lib/stations.js';
import { DEMO_FACULTY_UNI, FALLBACK_STATIONS, pickStations, placeStations } from './stationsLayout.js';

// Shows the built-in list at once (works offline), then the database's list when it arrives.
export function useFacultyStations() {
  const [stations, setStations] = React.useState(() => placeStations(FALLBACK_STATIONS));
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await ensureSession();
        const profile = await getProfile().catch(() => null);
        const own = profile?.university_id && profile.university_id !== DEMO_FACULTY_UNI
          ? await listStations(profile.university_id).catch(() => [])
          : [];
        const usable = own.some((s) => s.floor);
        const list = pickStations(own, usable ? null : await listStations(DEMO_FACULTY_UNI));
        if (alive && list.length) setStations(placeStations(list));
      } catch { /* keep the built-in list */ }
    })();
    return () => { alive = false; };
  }, []);
  return stations;
}
