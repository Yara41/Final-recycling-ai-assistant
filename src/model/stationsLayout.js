// Where each sorting station stands in the 3D model of the Faculty of Business, and the rooms of each floor.
// Pure data and functions. The building is 34 m wide (x, west to east as seen from the plaza) and 16 m deep
// (z, +8 is the front facade, the plaza is beyond it). Level -1 is outside, 0 the ground floor, 1 the first floor.

export const BUILDING = { width: 34, depth: 16, floorHeight: 4.2 };
export const LEVELS = [-1, 0, 1];

// The demo copy of the faculty, shown to visitors who have not joined a university with stations.
export const DEMO_FACULTY_UNI = '00000000-0000-4000-8000-0000000000d1';

// The faculty's stations, used when the database cannot be reached (same names as the seeds).
const BINS = ['paper', 'plastic', 'metal'];
export const FALLBACK_STATIONS = [
  { id: 'plaza', name: 'الساحة أمام المدخل', floor: 'خارج المبنى', status: 'active', materials: BINS },
  { id: 'arcade', name: 'ممر الأقواس', floor: 'خارج المبنى', status: 'active', materials: BINS },
  { id: 'back', name: 'الساحة الخلفية', floor: 'خارج المبنى', status: 'active', materials: BINS },
  { id: 'cafe-back', name: 'المدخل الخلفي للكافتيريا', floor: 'خارج المبنى', status: 'active', materials: BINS },
  { id: 'entrance', name: 'المدخل الرئيسي', floor: 'الطابق الأرضي', status: 'active', materials: BINS },
  { id: 'cafeteria', name: 'الكافتيريا', floor: 'الطابق الأرضي', status: 'active', materials: BINS },
  { id: 'halls-g', name: 'ممر القاعات – الطابق الأرضي', floor: 'الطابق الأرضي', status: 'active', materials: BINS },
  { id: 'halls-1', name: 'ممر القاعات – الطابق الأول', floor: 'الطابق الأول', status: 'active', materials: BINS },
  { id: 'labs', name: 'مختبرات الحاسوب', floor: 'الطابق الأول', status: 'active', materials: BINS },
  { id: 'library', name: 'مكتبة الكلية', floor: 'الطابق الأول', status: 'active', materials: BINS },
];

// The rooms drawn on each floor (x0, z0, x1, z1) and named on the model. A plausible plan of the faculty:
// a corridor along the building, rooms behind it, offices in front, the entrance hall in the middle.
export const ROOMS = {
  0: [
    { id: 'cafeteria', name: { ar: 'الكافتيريا', en: 'Cafeteria' }, at: [-16.5, -7.5, -6, -0.5], kind: 'cafe' },
    { id: 'admin', name: { ar: 'مكاتب الإدارة', en: 'Administration' }, at: [-6, -7.5, 6, -0.5], kind: 'office' },
    { id: 'halls', name: { ar: 'قاعات المحاضرات', en: 'Lecture halls' }, at: [6, -7.5, 16.5, -0.5], kind: 'hall' },
    { id: 'west', name: { ar: 'قاعات صغيرة', en: 'Classrooms' }, at: [-16.5, 2.2, -3.2, 5.4], kind: 'class' },
    { id: 'hall', name: { ar: 'بهو المدخل', en: 'Entrance hall' }, at: [-3.2, 2.2, 3.2, 5.4], kind: 'lobby' },
    { id: 'east', name: { ar: 'قاعات صغيرة', en: 'Classrooms' }, at: [3.2, 2.2, 16.5, 5.4], kind: 'class' },
  ],
  1: [
    { id: 'halls1', name: { ar: 'قاعات المحاضرات', en: 'Lecture halls' }, at: [-16.5, -7.5, -6, -0.5], kind: 'hall' },
    { id: 'library', name: { ar: 'مكتبة الكلية', en: 'Faculty library' }, at: [-6, -7.5, 6, -0.5], kind: 'library' },
    { id: 'labs', name: { ar: 'مختبرات الحاسوب', en: 'Computer labs' }, at: [6, -7.5, 16.5, -0.5], kind: 'lab' },
    { id: 'staffW', name: { ar: 'مكاتب أعضاء الهيئة التدريسية', en: 'Faculty offices' }, at: [-16.5, 2.2, -3.2, 7.6], kind: 'office' },
    { id: 'atrium', name: { ar: 'الواجهة الزجاجية', en: 'Glass front' }, at: [-3.2, 2.2, 3.2, 6.4], kind: 'lobby' },
    { id: 'staffE', name: { ar: 'مكاتب أعضاء الهيئة التدريسية', en: 'Faculty offices' }, at: [3.2, 2.2, 16.5, 7.6], kind: 'office' },
  ],
};

// Known places, matched by words in the station name: [level, x, z].
const SPOTS = [
  { test: /ساحة أمام|ساحة الأمامية|plaza/i, at: [-1, 6, 13] },
  { test: /أقواس|arcade/i, at: [-1, -10, 6.8] },
  { test: /ساحة الخلفية|back yard|courtyard/i, at: [-1, 7, -15] },
  { test: /(مدخل|باب).*خلفي.*كافتيريا|كافتيريا.*خلفي|cafeteria.*back/i, at: [-1, -12, -11] },
  { test: /مدخل|entrance/i, at: [0, 0, 3.8] },
  { test: /^(?!.*خلفي)(?!.*back).*(كافتيريا|كافيتيريا|cafeteria)/i, at: [0, -11, -2.2] },
  { test: /قاعات.*أرضي|halls.*ground/i, at: [0, 10, 0.8] },
  { test: /قاعات.*أول|halls.*first/i, at: [1, -10, 0.8] },
  { test: /مختبر|lab/i, at: [1, 11, -2.2] },
  { test: /مكتبة|library/i, at: [1, 0, -2.2] },
];

// Free spots for stations with other names, per level.
const SPARE = {
  '-1': [[-6, 12], [14, 11], [-20, 4], [20, 4]],
  0: [[-4, 0.8], [4, 0.8], [-14, 0.8], [14, 0.8]],
  1: [[-4, 0.8], [4, 0.8], [-14, 0.8], [14, 0.8]],
};

export function levelOf(station) {
  const f = String(station?.floor ?? '');
  if (/خارج|outside|outdoor/i.test(f)) return -1;
  return /أول|first|1/i.test(f) ? 1 : 0;
}

// Adds level and [x, z] to each station. Known names get their place; others take the next free spot on
// their level, so two stations never share a place.
export function placeStations(stations) {
  const used = new Set();
  const spare = { '-1': 0, 0: 0, 1: 0 };
  return (stations ?? []).map((s) => {
    const i = SPOTS.findIndex((p, k) => !used.has(k) && p.test.test(String(s.name ?? '')));
    if (i >= 0) {
      used.add(i);
      return { ...s, level: SPOTS[i].at[0], pos: [SPOTS[i].at[1], SPOTS[i].at[2]] };
    }
    const level = levelOf(s);
    const list = SPARE[level];
    const pos = list[spare[level] % list.length];
    spare[level] += 1;
    return { ...s, level, pos };
  });
}

// The visitor's own university when its stations are placed on the faculty's floors (the real ZUJ tenant),
// else the demo faculty. Other universities' stations (no floors, other buildings) never go on this model.
export function pickStations(own, demo) {
  if (own?.length && own.some((s) => s.floor)) return own;
  return demo ?? [];
}

// The question sent to the agent from a station's card.
export function askAbout(station, lang = 'ar') {
  return lang === 'en'
    ? `Tell me about the sorting station "${station.name}" (${station.floor ?? ''}) in the Faculty of Business: where exactly is it and what goes in each of its bins?`
    : `حدّثني عن محطة الفرز «${station.name}» (${station.floor ?? ''}) في كلية الأعمال: أين تقع بالضبط، وماذا أضع في كل حاوية فيها؟`;
}
