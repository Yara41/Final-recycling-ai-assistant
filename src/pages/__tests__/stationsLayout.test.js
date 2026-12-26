import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_STATIONS, askAbout, levelOf, placeStations, BUILDING } from '../../model/stationsLayout.js';

test('the six faculty stations get distinct places on the right floor, inside the building', () => {
  const placed = placeStations(FALLBACK_STATIONS);
  assert.equal(placed.length, 6);
  const keys = new Set(placed.map((s) => `${s.level}:${s.pos.join(',')}`));
  assert.equal(keys.size, 6, 'no two stations share a place');
  for (const s of placed) {
    assert.equal(s.level, levelOf(s), `${s.name} is on its own floor`);
    assert.ok(Math.abs(s.pos[0]) < BUILDING.width / 2 && Math.abs(s.pos[1]) < BUILDING.depth / 2, `${s.name} is inside`);
  }
  assert.deepEqual(placed.find((s) => s.name === 'المدخل الرئيسي').pos, [0, 5]);
});

test('unknown stations take free spots on their floor', () => {
  const placed = placeStations([
    { id: 'a', name: 'قاعة الاجتماعات', floor: 'الطابق الأول' },
    { id: 'b', name: 'الساحة الخلفية', floor: 'الطابق الأرضي' },
    { id: 'c', name: 'غرفة المدرسين', floor: 'الطابق الأول' },
  ]);
  assert.deepEqual(placed.map((s) => s.level), [1, 0, 1]);
  assert.notDeepEqual(placed[0].pos, placed[2].pos);
});

test('the question to the agent names the station and its floor, in Modern Standard Arabic', () => {
  const q = askAbout(FALLBACK_STATIONS[1]);
  assert.match(q, /الكافتيريا/);
  assert.match(q, /الطابق الأرضي/);
  assert.match(askAbout(FALLBACK_STATIONS[1], 'en'), /^Tell me about/);
});
