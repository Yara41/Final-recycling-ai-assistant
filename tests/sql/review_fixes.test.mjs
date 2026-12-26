// Fixes from the final review of the Al-Zaytoonah pilot (migration 20261221120700_review_fixes.sql).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../../src/pages/game/items.js';
import { freshDb, asUser, asService, member, staffUser, makeAdmin, one, rows } from './helpers.mjs';

const U = '00000000-0000-4000-8000-0000000000e1';
const ST1 = '00000000-0000-4000-8000-0000000000e2';
const ST2 = '00000000-0000-4000-8000-0000000000e3';
const PROV = '00000000-0000-4000-8000-0000000000e4';
const ADMIN = '60000000-0000-4000-8000-00000000000a';
const CO = '60000000-0000-4000-8000-00000000000b';
const S = '60000000-0000-4000-8000-00000000000c';
const T0 = '2026-12-21T08:00:00Z';

async function setup(db) {
  await db.query(`insert into universities (id, name, country, station_scans_enabled, invite_codes_allowed, bins)
    values ($1, 'Pilot', 'JO', true, false,
    '[{"id":"paper","label_ar":"ورق","label_en":"Paper","color":"#16a34a","accepts":["paper"]},
      {"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]}]')`, [U]);
  await db.query(`insert into locations (id, university_id, name, kind, status, materials, qr_token) values
    ($1, $3, 'Entrance', 'bin_station', 'active', array['paper','plastic'], 'secret-a'),
    ($2, $3, 'Cafeteria', 'bin_station', 'active', array['plastic'], 'secret-b')`, [ST1, ST2, U]);
  await db.query(`insert into providers (id, university_id, name, ack_hours, pickup_hours) values ($1, $2, 'Clean Co', 24, 72)`, [PROV, U]);
  await staffUser(db, ADMIN, 'admin@p.jo');
  await makeAdmin(db, ADMIN, U);
  await staffUser(db, CO, 'co@clean.jo');
  await db.query("insert into profiles (user_id, university_id, role, provider_id) values ($1, $2, 'provider', $3)", [CO, U, PROV]);
  await member(db, S, { uni: U, faculty: 'business' });
}

const tick = (db, at) => asService(db, (tx) => one(tx, 'select operations_tick($1, $2) r', [U, at])).then((x) => x.r);
const hours = (h) => new Date(new Date(T0).getTime() + h * 3600e3).toISOString();

test('members cannot read station QR tokens from the table, but still read the stations', async () => {
  const db = await freshDb();
  await setup(db);
  await assert.rejects(asUser(db, S, (tx) => tx.query('select qr_token from locations')), /permission denied/);
  const names = await asUser(db, S, (tx) => rows(tx, 'select id, name, status from locations where university_id = $1 order by name', [U]));
  assert.deepEqual(names.map((n) => n.name), ['Cafeteria', 'Entrance']);
  const tokens = await asUser(db, ADMIN, (tx) => rows(tx, 'select * from station_qr_tokens($1)', [U]));
  assert.equal(tokens.length, 2);
});

test('a company account sees only the stations of its own requests and no community data', async () => {
  const db = await freshDb();
  await setup(db);
  const none = await asUser(db, CO, (tx) => rows(tx, 'select id from locations'));
  assert.equal(none.length, 0);
  await assert.rejects(asUser(db, CO, (tx) => tx.query('select campus_snapshot($1)', [U])), /insufficient_privilege/);
  await assert.rejects(asUser(db, CO, (tx) => tx.query('select * from game_ranking($1)', [U])), /insufficient_privilege/);
  await db.query("insert into bin_reports (university_id, location_id, issue, created_at) values ($1, $2, 'full', $3)", [U, ST2, hours(-1)]);
  await tick(db, T0);
  const mine = await asUser(db, CO, (tx) => rows(tx, 'select id from locations'));
  assert.deepEqual(mine.map((m) => m.id), [ST2]);
  const reqs = await asUser(db, CO, (tx) => rows(tx, 'select id from pickup_requests'));
  assert.equal(reqs.length, 1);
});

test('a missed pickup is requested again on the next run with the same reason and stations', async () => {
  const db = await freshDb();
  await setup(db);
  await db.query("insert into bin_reports (university_id, location_id, issue, created_at) values ($1, $2, 'full', $3)", [U, ST2, hours(-1)]);
  const first = await tick(db, T0);
  assert.equal(first.created.length, 1);
  const missed = await tick(db, hours(73));
  assert.deepEqual(missed.missed, first.created);
  const again = await tick(db, hours(74));
  assert.equal(again.created.length, 1);
  const q = await asService(db, (tx) => one(tx, 'select reason, station_ids, status from pickup_requests where id = $1', [again.created[0]]));
  assert.equal(q.reason, 'full_report');
  assert.deepEqual(q.station_ids, [ST2]);
  assert.equal(q.status, 'requested');
  const twice = await tick(db, hours(75));
  assert.equal(twice.created.length, 0);
});

test('escalation and missed notes reach officials only; the company keeps its request message', async () => {
  const db = await freshDb();
  await setup(db);
  await db.query("insert into bin_reports (university_id, location_id, issue, created_at) values ($1, $2, 'full', $3)", [U, ST2, hours(-1)]);
  const { created: [id] } = await tick(db, T0);
  await asService(db, (tx) => tx.query("select set_pickup_message($1, 'رسالة إلى الشركة', 'created')", [id]));
  await asService(db, (tx) => tx.query("select set_pickup_message($1, 'إلى فريق المرافق: لم تؤكد الشركة', 'escalated')", [id]));
  const co = await asUser(db, CO, (tx) => one(tx, 'select message_ar from pickup_requests where id = $1', [id]));
  assert.equal(co.message_ar, 'رسالة إلى الشركة');
  assert.equal((await asUser(db, CO, (tx) => rows(tx, 'select * from pickup_notes'))).length, 0);
  const notes = await asUser(db, ADMIN, (tx) => rows(tx, 'select kind, message_ar from pickup_notes'));
  assert.deepEqual(notes.map((n) => n.kind), ['escalated']);
  await assert.rejects(asUser(db, ADMIN, (tx) => tx.query("select set_pickup_message($1, 'x', 'created')", [id])), /permission denied/);
});

test('game answers: known items only, correctness decided by the server, five daily answers a day', async () => {
  const db = await freshDb();
  await setup(db);
  const ans = (item, chosen, correct, mode = 'daily') => asUser(db, S, (tx) => one(tx,
    'select record_game_answer($1, $2, $3, $4, $5) r', [item, 'paper', chosen, correct, mode])).then((x) => x.r);
  await assert.rejects(ans('made-up', 'paper', true), /invalid_item/);
  assert.equal((await ans('chips', 'paper', true)).counted, true);
  const row = await asUser(db, S, (tx) => one(tx, "select correct, category from game_answers where item_id = 'chips'"));
  assert.equal(row.correct, false);
  assert.equal(row.category, 'general');
  for (const id of ['bottle', 'can', 'pizza', 'paper']) assert.equal((await ans(id, 'general', false)).counted, true);
  assert.equal((await ans('tissue', 'general', true)).counted, false);
  const n = await asUser(db, S, (tx) => one(tx, "select count(*)::int n from game_answers where mode = 'daily'"));
  assert.equal(n.n, 5);
});

test('the level test counts only the first answer to each item', async () => {
  const db = await freshDb();
  await setup(db);
  const ans = (item, chosen) => asUser(db, S, (tx) => one(tx,
    "select record_game_answer($1, null, $2, true, 'baseline') r", [item, chosen])).then((x) => x.r);
  assert.equal((await ans('bottle', 'paper')).counted, true);
  assert.equal((await ans('can', 'metal')).counted, true);
  assert.equal((await ans('bottle', 'plastic')).counted, false);
  const p = (await asUser(db, S, (tx) => one(tx, 'select my_game_progress() p'))).p;
  assert.equal(Number(p.baseline_pct), 50);
});

test('the server item bank matches the game', async () => {
  const db = await freshDb();
  const items = await asService(db, (tx) => rows(tx, 'select id, bin, category from game_items order by id'));
  const bank = BANK.map(({ id, bin, category }) => ({ id, bin, category })).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(items, bank);
});

test('a staff invite is not taken by an unconfirmed email', async () => {
  const db = await freshDb();
  await setup(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('new@p.jo','facilities')"));
  const X = '60000000-0000-4000-8000-0000000000ff';
  await staffUser(db, X, 'new@p.jo', { confirmed: false });
  await assert.rejects(asUser(db, X, (tx) => tx.query('select redeem_staff_invite()')), /invalid_invite/);
});
