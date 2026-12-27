import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../../src/pages/game/items.js';
import { freshDb, asUser, asService, member, staffUser, makeAdmin, one, rows } from './helpers.mjs';

const U = '00000000-0000-4000-8000-0000000000b1';
const ST = '00000000-0000-4000-8000-0000000000b2';
const ADMIN = '50000000-0000-4000-8000-0000000000aa';
const uid = (n) => `50000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function setup(db) {
  await db.query(`insert into universities (id, name, country, station_scans_enabled, pilot_faculty, bins)
    values ($1, 'Pilot', 'JO', true, 'business',
    '[{"id":"paper","label_ar":"ورق","label_en":"Paper","color":"#16a34a","accepts":["paper"]},
      {"id":"general","label_ar":"عامة","label_en":"General","color":"#6b7280","accepts":["general"]}]')`, [U]);
  await db.query(`insert into locations (id, university_id, name, kind, status) values ($1, $2, 'Entrance', 'bin_station', 'active')`, [ST, U]);
}

// Answers with a real item from the game's bank: the right bin when `correct`, another bin otherwise.
const binOf = (item) => BANK.find((i) => i.id === item).bin;
const answer = (db, user, item, correct, mode = 'daily') => asUser(db, user, (tx) => one(tx,
  'select record_game_answer($1, null, $2, null, $3) r',
  [item, correct ? binOf(item) : (binOf(item) === 'paper' ? 'general' : 'paper'), mode]));

test('daily answer counts once per Amman day', async () => {
  const db = await freshDb();
  await setup(db);
  await member(db, uid(1), { uni: U, faculty: 'business' });
  assert.equal((await answer(db, uid(1), 'chips', true)).r.counted, true);
  assert.equal((await answer(db, uid(1), 'chips', false)).r.counted, false);
  const n = await asUser(db, uid(1), (tx) => one(tx, 'select count(*)::int n from game_answers'));
  assert.equal(n.n, 1);
});

test('daily challenge uses the Amman date', async () => {
  const db = await freshDb();
  await setup(db);
  await member(db, uid(1), { uni: U, faculty: 'business' });
  const d = await asService(db, (tx) => one(tx, "select amman_date('2026-12-27T22:30:00Z') d"));
  assert.equal(d.d.toISOString().slice(0, 10), '2026-12-28');
});

test('retest is due 14 days after baseline', async () => {
  const db = await freshDb();
  await setup(db);
  await member(db, uid(1), { uni: U, faculty: 'business' });
  for (const [item, ok] of [['bottle', true], ['chips', false], ['can', true], ['pizza', true]]) await answer(db, uid(1), item, ok, 'baseline');
  let p = (await asUser(db, uid(1), (tx) => one(tx, 'select my_game_progress() p'))).p;
  assert.equal(p.retest_due, false);
  assert.equal(Number(p.baseline_pct), 75);
  assert.deepEqual(p.missed_items, ['chips']);
  await db.query("update game_answers set created_at = now() - interval '15 days', play_date = current_date - 15");
  p = (await asUser(db, uid(1), (tx) => one(tx, 'select my_game_progress() p'))).p;
  assert.equal(p.retest_due, true);
  await answer(db, uid(1), 'bottle', true, 'retest');
  p = (await asUser(db, uid(1), (tx) => one(tx, 'select my_game_progress() p'))).p;
  assert.equal(p.retest_due, false);
  assert.equal(Number(p.retest_pct), 100);
});

test('ranking hides faculties with fewer than 5 players', async () => {
  const db = await freshDb();
  await setup(db);
  for (let i = 1; i <= 5; i++) { await member(db, uid(i), { uni: U, faculty: 'business' }); await answer(db, uid(i), 'chips', i <= 4); }
  for (let i = 6; i <= 9; i++) { await member(db, uid(i), { uni: U, faculty: 'law' }); await answer(db, uid(i), 'chips', true); }
  const r = await asUser(db, uid(1), (tx) => rows(tx, 'select * from game_ranking($1)', [U]));
  assert.deepEqual(r.map((x) => [x.faculty, x.players, Number(x.accuracy_pct)]), [['business', 5, 80]]);
});

test('top_mistake picks the most-missed category and returns null on small samples', async () => {
  const db = await freshDb();
  await setup(db);
  await member(db, uid(1), { uni: U, faculty: 'business' });
  const top0 = await asService(db, (tx) => one(tx, "select top_mistake($1, 'business', now() - interval '7 days', now() + interval '1 hour') t", [U]));
  assert.equal(top0.t, null);
  for (let i = 0; i < 8; i++) await answer(db, uid(1), 'chips', false, 'practice');
  for (let i = 0; i < 4; i++) {
    await asService(db, (tx) => tx.query("select log_recycling_event($1,'Sheet','paper','general',1,$2,'photo',$3)", [uid(1), ST, `h${i}`]));
  }
  const top = await asService(db, (tx) => one(tx, "select top_mistake($1, 'business', now() - interval '7 days', now() + interval '1 hour') t", [U]));
  assert.equal(top.t.category, 'general');
  assert.equal(top.t.sample, 12);
  assert.equal(Number(top.t.error_rate), 100);
});

test('students see current_campaign focus but cannot read campaigns', async () => {
  const db = await freshDb();
  await setup(db);
  await member(db, uid(1), { uni: U, faculty: 'business' });
  await staffUser(db, ADMIN, 'a@p.jo');
  await makeAdmin(db, ADMIN, U);
  await asService(db, (tx) => tx.query(
    "select save_campaign($1, 'business', 'general', array['cup','tissue'], 'نص', 'text', 42, '2026-12-21')", [U]));
  const c = await asUser(db, uid(1), (tx) => one(tx, 'select current_campaign() c'));
  assert.deepEqual(c.c, { focus_category: 'general', focus_items: ['cup', 'tissue'] });
  assert.equal((await asUser(db, uid(1), (tx) => rows(tx, 'select * from campaigns'))).length, 0);
  assert.equal((await asUser(db, ADMIN, (tx) => rows(tx, 'select * from campaigns'))).length, 1);
  const id = (await asService(db, (tx) => one(tx, 'select id from campaigns'))).id;
  await asService(db, (tx) => tx.query("select close_campaign($1, 28, 'انخفض الخطأ')", [id]));
  const closed = await asUser(db, ADMIN, (tx) => one(tx, 'select result_error_rate, verdict_ar from campaigns'));
  assert.equal(Number(closed.result_error_rate), 28);
});
