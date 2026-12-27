import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_STATIONS, ROOMS, askAbout, levelOf, pickStations, placeStations, BUILDING } from '../../model/stationsLayout.js';

const inside = ([x, z]) => Math.abs(x) < BUILDING.width / 2 && Math.abs(z) < BUILDING.depth / 2;

test('the faculty stations get distinct places: indoor ones inside on their floor, outdoor ones by the front', () => {
  const placed = placeStations(FALLBACK_STATIONS);
  assert.equal(placed.length, 10);
  const keys = new Set(placed.map((s) => `${s.level}:${s.pos.join(',')}`));
  assert.equal(keys.size, 10, 'no two stations share a place');
  for (const s of placed) {
    assert.equal(s.level, levelOf(s), `${s.name} is on its own level`);
    if (s.level >= 0) assert.ok(inside(s.pos), `${s.name} is inside`);
    else assert.ok(Math.abs(s.pos[1]) > BUILDING.depth / 2 - 2, `${s.name} is at the front, in the plaza or behind the building`);
  }
  assert.deepEqual(placed.filter((s) => s.level === -1).map((s) => s.name),
    ['الساحة أمام المدخل', 'ممر الأقواس', 'الساحة الخلفية', 'المدخل الخلفي للكافتيريا']);
  assert.ok(placed.filter((s) => s.level === -1 && s.pos[1] < -BUILDING.depth / 2).length === 2, 'two stations in the back yard');
  assert.equal(placed.find((s) => s.name === 'الكافتيريا').level, 0, 'the cafeteria station stays inside');
});

test('indoor stations stand in a room or the corridor of their floor', () => {
  const corridor = (z) => z >= -0.5 && z <= 2.2;
  for (const s of placeStations(FALLBACK_STATIONS).filter((x) => x.level >= 0)) {
    const [x, z] = s.pos;
    const inRoom = ROOMS[s.level].some(({ at: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
    assert.ok(inRoom || corridor(z), `${s.name} is in a room or the corridor`);
  }
});

test('unknown stations take free spots on their level', () => {
  const placed = placeStations([
    { id: 'a', name: 'قاعة الاجتماعات', floor: 'الطابق الأول' },
    { id: 'b', name: 'موقف السيارات', floor: 'خارج المبنى' },
    { id: 'c', name: 'غرفة المدرسين', floor: 'الطابق الأول' },
  ]);
  assert.deepEqual(placed.map((s) => s.level), [1, -1, 1]);
  assert.notDeepEqual(placed[0].pos, placed[2].pos);
});

test('the question to the agent names the station and its floor, in Modern Standard Arabic', () => {
  const q = askAbout(FALLBACK_STATIONS.find((x) => x.id === 'cafeteria'));
  assert.match(q, /الكافتيريا/);
  assert.match(q, /الطابق الأرضي/);
  assert.match(askAbout(FALLBACK_STATIONS[0], 'en'), /^Tell me about/);
});

test("the model uses the visitor's own stations only when they are placed on the faculty floors", () => {
  const demo = [{ id: 'd', name: 'الساحة أمام المدخل', floor: 'خارج المبنى' }];
  assert.equal(pickStations([{ id: 'x', name: 'Engineering bins', floor: null }], demo), demo, 'another university falls back to the faculty demo');
  const real = [{ id: 'r', name: 'الكافتيريا', floor: 'الطابق الأرضي' }];
  assert.equal(pickStations(real, demo), real);
  assert.equal(pickStations([], demo), demo);
});
