import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../game/items.js';
import { ITEMS, answer, initialState, isOver, ammanDate, dailyItems, practiceItems, baselineItems } from '../game/rules.js';

test('the bank starts with the eight approved items and their bins', () => {
  assert.deepEqual(BANK.slice(0, 8).map((i) => [i.id, i.bin]), [
    ['bottle', 'plastic'], ['chips', 'general'], ['can', 'metal'], ['pizza', 'general'],
    ['paper', 'paper'], ['tissue', 'general'], ['cardboard', 'paper'], ['banana', 'general'],
  ]);
  for (const i of BANK) {
    assert.equal(i.image, `/items/${i.id}.webp`);
    assert.ok(i.name.ar && i.name.en && i.rule.ar && i.rule.en && i.category);
  }
  assert.equal(ITEMS, BANK);
});

test('a right answer adds ten and moves on', () => {
  const r = answer(initialState(), 'plastic');
  assert.equal(r.correct, true);
  assert.equal(r.points, 10);
  assert.equal(r.state.score, 10);
  assert.equal(r.state.round, 1);
});

test('a wrong answer adds nothing and names the right bin', () => {
  const r = answer(initialState(), 'metal');
  assert.equal(r.correct, false);
  assert.equal(r.points, 0);
  assert.equal(r.rightBin, 'plastic');
  assert.equal(r.item.id, 'bottle');
  assert.equal(r.state.round, 1);
});

test('a round ends after its own items and ignores more answers', () => {
  const items = BANK.slice(0, 3);
  let s = initialState(items);
  for (const item of items) s = answer(s, item.bin).state;
  assert.equal(isOver(s), true);
  assert.equal(s.score, 30);
  assert.equal(answer(s, 'general').state, s);
});

test('dailyItems uses the Amman date', () => {
  assert.equal(ammanDate(new Date('2026-12-27T22:30:00Z')), '2026-12-28');
  assert.equal(ammanDate(new Date('2026-12-27T20:59:00Z')), '2026-12-27');
});

test('dailyItems is the same for the same Amman date and changes the next day', () => {
  const a = dailyItems('2026-12-28', BANK).map((i) => i.id);
  assert.equal(a.length, 5);
  assert.equal(new Set(a).size, 5);
  assert.deepEqual(dailyItems('2026-12-28', BANK).map((i) => i.id), a);
  const days = ['2026-12-29', '2026-12-30', '2026-12-31'].map((d) => dailyItems(d, BANK).map((i) => i.id).join());
  assert.ok(days.some((d) => d !== a.join()), 'the set changes over the next days');
});

test('dailyItems includes focus items', () => {
  for (const d of ['2026-12-28', '2026-12-29', '2027-01-02']) {
    const ids = dailyItems(d, BANK, ['tissue', 'pizza']).map((i) => i.id);
    assert.ok(ids.includes('tissue') && ids.includes('pizza'), `${d}: ${ids}`);
    assert.equal(ids.length, 5);
  }
});

test('practiceItems puts missed items first', () => {
  let n = 0;
  const rnd = () => ((n = (n * 7 + 3) % 11) / 11);
  const ids = practiceItems(BANK, ['banana', 'can'], rnd).map((i) => i.id);
  assert.deepEqual(ids.slice(0, 2), ['banana', 'can']);
  assert.equal(ids.length, Math.min(10, BANK.length));
  assert.equal(new Set(ids).size, ids.length);
});

test('baselineItems is stable', () => {
  assert.deepEqual(baselineItems(BANK).map((i) => i.id), BANK.slice(0, 10).map((i) => i.id));
});
