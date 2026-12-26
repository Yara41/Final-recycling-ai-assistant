// Where each sorting station stands inside the 3D model of the Faculty of Business. Pure functions.
// The model is 34 m wide (x, west to east as seen from the plaza) and 16 m deep (z, +8 is the front facade).
// Level 0 is the ground floor, level 1 the first floor.

export const BUILDING = { width: 34, depth: 16, floorHeight: 4.2 };

// The demo copy of the faculty, shown to visitors who have not joined a university with stations.
export const DEMO_FACULTY_UNI = '00000000-0000-4000-8000-0000000000d1';

// The six stations of the faculty, used when the database cannot be reached (same names as the seeds).
export const FALLBACK_STATIONS = [
  { id: 'entrance', name: 'المدخل الرئيسي', floor: 'الطابق الأرضي', status: 'active', materials: ['paper', 'plastic', 'metal'] },
  { id: 'cafeteria', name: 'الكافتيريا', floor: 'الطابق الأرضي', status: 'active', materials: ['paper', 'plastic', 'metal'] },
  { id: 'halls-g', name: 'ممر القاعات – الطابق الأرضي', floor: 'الطابق الأرضي', status: 'active', materials: ['paper', 'plastic', 'metal'] },
  { id: 'halls-1', name: 'ممر القاعات – الطابق الأول', floor: 'الطابق الأول', status: 'active', materials: ['paper', 'plastic', 'metal'] },
  { id: 'labs', name: 'مختبرات الحاسوب', floor: 'الطابق الأول', status: 'active', materials: ['paper', 'plastic', 'metal'] },
  { id: 'library', name: 'مكتبة الكلية', floor: 'الطابق الأول', status: 'active', materials: ['paper', 'plastic', 'metal'] },
];

// Known places, matched by words in the station name: [level, x, z].
const SPOTS = [
  { test: /مدخل|entrance/i, at: [0, 0, 5] },
  { test: /كافتيريا|كافيتيريا|cafeteria/i, at: [0, -11, -3] },
  { test: /قاعات.*أرضي|halls.*ground/i, at: [0, 10, 0] },
  { test: /قاعات.*أول|halls.*first/i, at: [1, -9, 2] },
  { test: /مختبر|lab/i, at: [1, 10, -3] },
  { test: /مكتبة|library/i, at: [1, 0, -4] },
];

// Free spots for stations with other names, per level.
const SPARE = [[[-5, -5], [5, -5], [-14, 4], [14, 4]], [[-4, 4], [5, 3], [-14, -4], [14, 4]]];

export function levelOf(station) {
  const f = String(station?.floor ?? '');
  return /أول|first|1/i.test(f) ? 1 : 0;
}

// Adds level and [x, z] to each station. Known names get their place; others take the next free spot on
// their floor, so two stations never share a place.
export function placeStations(stations) {
  const used = new Set();
  const spare = [0, 0];
  return (stations ?? []).map((s) => {
    const spot = SPOTS.find((p, i) => !used.has(i) && p.test.test(String(s.name ?? '')));
    if (spot) {
      used.add(SPOTS.indexOf(spot));
      return { ...s, level: spot.at[0], pos: [spot.at[1], spot.at[2]] };
    }
    const level = levelOf(s);
    const list = SPARE[level];
    const pos = list[spare[level] % list.length];
    spare[level] += 1;
    return { ...s, level, pos };
  });
}

// The question sent to the agent from a station's card.
export function askAbout(station, lang = 'ar') {
  return lang === 'en'
    ? `Tell me about the sorting station "${station.name}" (${station.floor ?? ''}) in the Faculty of Business: where exactly is it and what goes in each of its bins?`
    : `حدّثني عن محطة الفرز «${station.name}» (${station.floor ?? ''}) في كلية الأعمال: أين تقع بالضبط، وماذا أضع في كل حاوية فيها؟`;
}
