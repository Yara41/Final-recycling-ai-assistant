import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_DEMO, orderUniversities } from '../../agent/universities.js';

const REAL = { id: 'a1', name: 'جامعة الزيتونة الأردنية', public_demo: false };
const DEMO = { id: 'd1', name: 'جامعة الزيتونة – نسخة العرض', public_demo: true };
const OLD = { id: LEGACY_DEMO, name: 'EcoWaste Demo University', public_demo: true };

test('the real university comes first, the demo copy after it, and the old demo is not offered', () => {
  assert.deepEqual(orderUniversities([OLD, DEMO, REAL]).map((u) => u.id), ['a1', 'd1']);
});

test('the old demo is still offered when it is the only university', () => {
  assert.deepEqual(orderUniversities([OLD]).map((u) => u.id), [LEGACY_DEMO]);
  assert.deepEqual(orderUniversities(null), []);
});
