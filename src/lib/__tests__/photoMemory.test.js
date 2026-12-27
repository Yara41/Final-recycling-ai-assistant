import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachPhotos, rememberPhoto } from '../photoMemory.js';

function memoryStore(limitChars = Infinity) {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { if (v.length > limitChars) throw new Error('QuotaExceededError'); data.set(k, v); },
    raw: data,
  };
}
const T = Date.parse('2026-12-27T19:00:00Z');
const user = (text, at, photo = false) => ({ role: 'user', text, photo, createdAt: new Date(at).toISOString() });

test('a reopened conversation gets its photos back, matched by text and time', () => {
  const store = memoryStore();
  rememberPhoto({ conversationId: 'c1', text: '', thumb: 'data:image/jpeg;base64,AAA', at: T }, store);
  rememberPhoto({ conversationId: 'c1', text: 'رميتها', thumb: 'data:image/jpeg;base64,BBB', at: T + 60_000 }, store);
  rememberPhoto({ conversationId: 'c2', text: '', thumb: 'data:image/jpeg;base64,CCC', at: T }, store);
  const out = attachPhotos('c1', [
    user('', T + 4000, true),
    { role: 'ai', text: 'غلاف شوكولاتة', createdAt: new Date(T + 4000).toISOString() },
    user('رميتها', T + 64_000),
    user('بدون صورة', T + 120_000),
  ], store);
  assert.deepEqual(out.map((m) => m.image ?? null), ['data:image/jpeg;base64,AAA', null, 'data:image/jpeg;base64,BBB', null]);
});

test('a photo is not given to a message saved long after it, or twice', () => {
  const store = memoryStore();
  rememberPhoto({ conversationId: 'c1', text: '', thumb: 'P1', at: T }, store);
  const out = attachPhotos('c1', [user('', T + 10 * 60_000, true), user('', T + 2000, true), user('', T + 3000, true)], store);
  assert.deepEqual(out.map((m) => m.image ?? null), [null, 'P1', null]);
});

test('storage keeps the newest photos when full, and never throws', () => {
  const store = memoryStore(200);
  for (let i = 0; i < 5; i++) rememberPhoto({ conversationId: 'c1', thumb: `photo-${i}-`.padEnd(40, 'x'), at: T + i }, store);
  const kept = JSON.parse(store.getItem('eco_chat_photos'));
  assert.ok(kept.length >= 1 && kept.length < 5);
  assert.equal(kept.at(-1).t, T + 4, 'the newest photo is kept');
  assert.doesNotThrow(() => rememberPhoto({ conversationId: 'c1', thumb: 'y'.repeat(500) }, store));
  assert.doesNotThrow(() => attachPhotos('c1', [], { getItem: () => '{broken' }));
  assert.doesNotThrow(() => rememberPhoto({ conversationId: 'c1', thumb: 'z' }, null));
});
