// One rule for a pickup request's stations, manual and automated (20261227130000_pickup_station_lists.sql):
//   NULL = every active sorting station · a non-empty list = exactly those, validated · an empty list = rejected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asService, asUser, freshDb, makeAdmin, member, one, rows, staffUser } from './helpers.mjs';

const U = '00000000-0000-4000-8000-0000000000e1';
const OTHER_U = '00000000-0000-4000-8000-0000000000e9';
const ST_A = '00000000-0000-4000-8000-0000000000e2'; // 'A entrance', active
const ST_B = '00000000-0000-4000-8000-0000000000e3'; // 'B cafeteria', active
const ST_P = '00000000-0000-4000-8000-0000000000e4'; // 'C library', proposed (no bins yet)
const DROP = '00000000-0000-4000-8000-0000000000e5'; // a drop-off point, not a sorting station
const ST_X = '00000000-0000-4000-8000-0000000000ea'; // another university's station
const PROV = '00000000-0000-4000-8000-0000000000e6';
const ADMIN = '50000000-0000-4000-8000-00000000000a';
const STUDENT = '50000000-0000-4000-8000-00000000000b';
const T0 = '2026-12-21T08:00:00Z'; // Monday 11:00 in Amman
const hours = (h) => new Date(Date.parse(T0) + h * 3600e3).toISOString();
// Manual requests are stamped with the real time, so their deadlines are counted from now.
const fromNow = (h) => new Date(Date.now() + h * 3600e3).toISOString();

async function setup({ stations = true } = {}) {
  const db = await freshDb();
  for (const [id, name] of [[U, 'Pilot'], [OTHER_U, 'Other']]) {
    await db.query(`insert into universities (id, name, country, bins) values ($1, $2, 'JO',
      '[{"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]}]')`, [id, name]);
  }
  await db.query(`insert into locations (id, university_id, name, kind, status, materials) values
    ($1, $5, 'A entrance', 'bin_station', $6, array['paper','plastic']),
    ($2, $5, 'B cafeteria', 'bin_station', $6, array['plastic']),
    ($3, $5, 'C library', 'bin_station', 'proposed', array['paper']),
    ($4, $5, 'D drop-off', 'drop_off', 'active', '{}'),
    ($7, $8, 'Elsewhere', 'bin_station', 'active', array['plastic'])`,
  [ST_A, ST_B, ST_P, DROP, U, stations ? 'active' : 'proposed', ST_X, OTHER_U]);
  await db.query(`insert into providers (id, university_id, name, ack_hours, pickup_hours) values ($1, $2, 'Clean Co', 24, 72)`, [PROV, U]);
  await staffUser(db, ADMIN, 'admin@pilot.jo');
  await makeAdmin(db, ADMIN, U);
  return db;
}

const manual = (db, ids, material = 'plastic') =>
  asUser(db, ADMIN, (tx) => one(tx, 'select request_pickup($1, $2::uuid[], null) id', [material, ids])).then((x) => x.id);
const tick = (db, at) => asService(db, (tx) => one(tx, 'select operations_tick($1, $2) r', [U, at])).then((x) => x.r);
const request = (db, id) => one(db, 'select station_ids, whole_university, reason, status from pickup_requests where id = $1', [id]);
const count = async (db) => (await one(db, 'select count(*)::int n from pickup_requests')).n;
// A request made before the whole_university column existed (the column reads NULL).
const legacy = (db, material, reason, stations, at = T0) => db.query(
  `insert into pickup_requests (university_id, provider_id, station_ids, material, est_kg, reason, requested_at, ack_due_at, collect_due_at, status)
   values ($1, $2, $3, $4, 0, $5, $6, $6::timestamptz + interval '24 hours', $6::timestamptz + interval '72 hours', 'missed')`,
  [U, PROV, stations, material, reason, at]);

// ---- Manual requests (request_pickup) ----

test('manual, NULL: every active sorting station, marked university-wide', async () => {
  const db = await setup();
  const r = await request(db, await manual(db, null));
  assert.deepEqual(r.station_ids, [ST_A, ST_B], 'proposed stations and drop-off points are not included');
  assert.equal(r.whole_university, true);
});

test('manual, a non-empty list: exactly the listed stations', async () => {
  const db = await setup();
  const r = await request(db, await manual(db, [ST_B]));
  assert.deepEqual(r.station_ids, [ST_B]);
  assert.equal(r.whole_university, false);
});

test('manual, an empty list: rejected, nothing written', async () => {
  const db = await setup();
  await assert.rejects(manual(db, []), /empty_station_list/);
  assert.equal(await count(db), 0);
});

test('manual, invalid entries: rejected, nothing written', async () => {
  for (const ids of [[ST_A, null], ['00000000-0000-4000-8000-0000000000ff'], [ST_X], [DROP]]) {
    const db = await setup();
    await assert.rejects(manual(db, ids), /invalid_location/, JSON.stringify(ids));
    assert.equal(await count(db), 0);
  }
});

test('manual, NULL with no active sorting station: rejected, nothing written', async () => {
  const db = await setup({ stations: false });
  await assert.rejects(manual(db, null), /no_active_stations/);
  assert.equal(await count(db), 0);
});

// ---- Automated requests (operations_tick) ----

test('automated: a routine request is university-wide; a full report names its stations', async () => {
  const db = await setup();
  await db.query(`update universities set routine_pickup = '{"paper": 1}' where id = $1`, [U]);
  await db.query("insert into bin_reports (university_id, location_id, issue, created_at) values ($1, $2, 'full', $3)", [U, ST_B, hours(-1)]);
  const created = (await tick(db, T0)).created;
  const got = await rows(db, 'select material, reason, station_ids, whole_university from pickup_requests where id = any($1) order by material', [created]);
  assert.deepEqual(got, [
    { material: 'paper', reason: 'routine', station_ids: [ST_A, ST_B], whole_university: true },
    { material: 'plastic', reason: 'full_report', station_ids: [ST_B], whole_university: false },
  ]);
});

test('automated: a threshold request is university-wide', async () => {
  const db = await setup();
  await db.query(`update universities set pickup_threshold_kg = '{"plastic": 0.01}' where id = $1`, [U]);
  await member(db, STUDENT, { uni: U, faculty: null });
  await asService(db, (tx) => tx.query("select log_recycling_event($1,'Bottle','plastic','plastic',3,$2,'photo','t1')", [STUDENT, ST_A]));
  const created = (await tick(db, new Date().toISOString())).created;
  assert.equal(created.length, 1);
  assert.deepEqual(await request(db, created[0]), { station_ids: [ST_A, ST_B], whole_university: true, reason: 'threshold', status: 'requested' });
});

test('automated: a missed university-wide request is asked again with NULL, so newly active stations join it', async () => {
  const db = await setup();
  const first = await manual(db, null, 'paper');
  await tick(db, fromNow(73)); // past collect_due_at: missed
  assert.equal((await request(db, first)).status, 'missed');
  await db.query("update locations set status = 'active' where id = $1", [ST_P]);
  const again = await tick(db, fromNow(74));
  assert.equal(again.created.length, 1);
  const r = await request(db, again.created[0]);
  assert.deepEqual(r, { station_ids: [ST_A, ST_B, ST_P], whole_university: true, reason: 'manual', status: 'requested' });
});

test('automated: a missed station request is asked again for its stations that are still sorting stations', async () => {
  const db = await setup();
  const first = await manual(db, [ST_A, ST_B], 'plastic');
  await tick(db, fromNow(73));
  assert.equal((await request(db, first)).status, 'missed');
  await db.query("update locations set kind = 'drop_off' where id = $1", [ST_A]);
  const again = await tick(db, fromNow(74));
  assert.equal(again.created.length, 1);
  assert.deepEqual(await request(db, again.created[0]), { station_ids: [ST_B], whole_university: false, reason: 'manual', status: 'requested' });
});

test('automated: older requests (no flag) count as university-wide only for routine and threshold', async () => {
  const db = await setup();
  await legacy(db, 'paper', 'routine', [ST_A]);
  await legacy(db, 'plastic', 'full_report', [ST_B]);
  const again = await tick(db, hours(1));
  const got = await rows(db, 'select material, reason, station_ids, whole_university from pickup_requests where id = any($1) order by material', [again.created]);
  assert.deepEqual(got, [
    { material: 'paper', reason: 'routine', station_ids: [ST_A, ST_B], whole_university: true },
    { material: 'plastic', reason: 'full_report', station_ids: [ST_B], whole_university: false },
  ]);
});

test('automated: an empty list is never read as the whole university', async () => {
  const db = await setup();
  await legacy(db, 'plastic', 'manual', []);
  const r = await tick(db, hours(1));
  assert.deepEqual(r.created, [], 'nothing valid to ask again for, and no other rule applies');
  // The usual rules still work for that material afterwards.
  await db.query("insert into bin_reports (university_id, location_id, issue, created_at) values ($1, $2, 'full', $3)", [U, ST_B, hours(2)]);
  const next = await tick(db, hours(3));
  assert.equal(next.created.length, 1);
  assert.deepEqual(await request(db, next.created[0]), { station_ids: [ST_B], whole_university: false, reason: 'full_report', status: 'requested' });
});

test('automated: no active sorting station means no university-wide request, and the run does not fail', async () => {
  const db = await setup({ stations: false });
  await db.query(`update universities set routine_pickup = '{"paper": 1, "plastic": 1, "metal": 1}' where id = $1`, [U]);
  await legacy(db, 'metal', 'threshold', [ST_A]);
  const r = await tick(db, T0);
  assert.deepEqual(r.created, []);
  assert.equal(await count(db), 1, 'only the older missed request');
});
