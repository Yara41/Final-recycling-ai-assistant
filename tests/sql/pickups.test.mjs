import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asUser, asService, member, staffUser, makeAdmin, one, rows } from './helpers.mjs';

const U = '00000000-0000-4000-8000-0000000000c1';
const ST1 = '00000000-0000-4000-8000-0000000000c2';
const ST2 = '00000000-0000-4000-8000-0000000000c3';
const PROV = '00000000-0000-4000-8000-0000000000c4';
const PROV2 = '00000000-0000-4000-8000-0000000000c5';
const ADMIN = '40000000-0000-4000-8000-00000000000a';
const CO = '40000000-0000-4000-8000-00000000000b';
const CO2 = '40000000-0000-4000-8000-00000000000c';
const S = '40000000-0000-4000-8000-00000000000d';
const T0 = '2026-12-21T08:00:00Z'; // Monday 11:00 in Amman

async function setup(db, { provider = true } = {}) {
  await db.query(`insert into universities (id, name, country, station_scans_enabled, invite_codes_allowed, bins)
    values ($1, 'Pilot', 'JO', true, false,
    '[{"id":"paper","label_ar":"ورق","label_en":"Paper","color":"#16a34a","accepts":["paper"]},
      {"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]}]')`, [U]);
  await db.query(`insert into locations (id, university_id, name, kind, status, materials) values
    ($1, $3, 'Entrance', 'bin_station', 'active', array['paper','plastic']),
    ($2, $3, 'Cafeteria', 'bin_station', 'active', array['plastic'])`, [ST1, ST2, U]);
  if (provider) {
    await db.query(`insert into providers (id, university_id, name, ack_hours, pickup_hours) values
      ($1, $3, 'Clean Co', 24, 72), ($2, $3, 'Other Co', 24, 72)`, [PROV, PROV2, U]);
    await db.query('update providers set active = false where id = $1', [PROV2]);
  }
  await staffUser(db, ADMIN, 'admin@p.jo');
  await makeAdmin(db, ADMIN, U);
}

async function companyUser(db, id, email, prov) {
  await staffUser(db, id, email);
  await db.query("insert into profiles (user_id, university_id, role, provider_id) values ($1, $2, 'provider', $3)", [id, U, prov]);
}

const tick = (db, at) => asService(db, (tx) => one(tx, 'select operations_tick($1, $2) r', [U, at])).then((x) => x.r);
const reqs = (db) => asService(db, (tx) => rows(tx, 'select * from pickup_requests order by requested_at, material'));
const fullReport = (db, loc, at = T0) => db.query(
  "insert into bin_reports (university_id, location_id, issue, created_at) values ($1, $2, 'full', $3)", [U, loc, at]);

test('full report at an active station creates one request per station material', async () => {
  const db = await freshDb();
  await setup(db);
  await fullReport(db, ST2, '2026-12-21T07:00:00Z');
  const r = await tick(db, T0);
  assert.equal(r.created.length, 1);
  const [q] = await reqs(db);
  assert.equal(q.material, 'plastic');
  assert.equal(q.reason, 'full_report');
  assert.equal(q.provider_id, PROV);
  assert.deepEqual(q.station_ids, [ST2]);
  assert.equal(new Date(q.ack_due_at).toISOString(), '2026-12-22T08:00:00.000Z');
  assert.equal(new Date(q.collect_due_at).toISOString(), '2026-12-24T08:00:00.000Z');
});

test('routine day creates one request per Amman date', async () => {
  const db = await freshDb();
  await setup(db);
  await db.query(`update universities set routine_pickup = '{"paper": 1}' where id = $1`, [U]);
  // 2026-12-27 22:30Z is already Monday 28th in Amman; 05:00Z the same Amman day.
  assert.equal((await tick(db, '2026-12-27T22:30:00Z')).created.length, 1);
  await db.query("update pickup_requests set status = 'collected', collected_at = '2026-12-28T02:00:00Z', weight_kg = 10");
  assert.equal((await tick(db, '2026-12-28T05:00:00Z')).created.length, 0);
  assert.equal((await tick(db, '2026-12-27T20:00:00Z')).created.length, 0, 'Sunday in Amman: no routine pickup');
});

test('threshold creates a request', async () => {
  const db = await freshDb();
  await setup(db);
  await db.query(`update universities set pickup_threshold_kg = '{"paper": 0.1, "plastic": 99, "metal": 99}' where id = $1`, [U]);
  await member(db, S, { uni: U, faculty: null });
  await asService(db, (tx) => tx.query("select log_recycling_event($1,'Paper','paper','paper',3,$2,'photo','p1')", [S, ST1]));
  const r = await tick(db, new Date().toISOString());
  assert.equal(r.created.length, 1);
  const [q] = await reqs(db);
  assert.equal(q.reason, 'threshold');
  assert.equal(Number(q.est_kg), 0.15);
});

test('operations_tick is idempotent', async () => {
  const db = await freshDb();
  await setup(db);
  await fullReport(db, ST1, '2026-12-21T07:00:00Z');
  const first = await tick(db, T0);
  assert.equal(first.created.length, 2);
  const again = await tick(db, T0);
  assert.deepEqual(again, { created: [], reminded: [], escalated: [], missed: [] });
  const later = '2026-12-22T09:00:00Z';
  assert.equal((await tick(db, later)).reminded.length, 2);
  assert.equal((await tick(db, later)).reminded.length, 0);
  assert.equal((await reqs(db)).length, 2);
});

test('reminder after ack_due_at, escalation 24h after reminder, missed after collect_due_at', async () => {
  const db = await freshDb();
  await setup(db);
  await fullReport(db, ST2, '2026-12-21T07:00:00Z');
  await tick(db, T0);
  assert.equal((await tick(db, '2026-12-22T07:59:00Z')).reminded.length, 0);
  assert.equal((await tick(db, '2026-12-22T08:01:00Z')).reminded.length, 1);
  assert.equal((await tick(db, '2026-12-23T08:00:00Z')).escalated.length, 0);
  assert.equal((await tick(db, '2026-12-23T08:02:00Z')).escalated.length, 1);
  const r = await tick(db, '2026-12-24T08:01:00Z');
  assert.equal(r.missed.length, 1);
  const [q] = await reqs(db);
  assert.equal(q.status, 'missed');
});

test('no active provider means no requests', async () => {
  const db = await freshDb();
  await setup(db, { provider: false });
  await fullReport(db, ST2, '2026-12-21T07:00:00Z');
  assert.deepEqual(await tick(db, T0), { created: [], reminded: [], escalated: [], missed: [] });
});

test('provider acknowledges and collects with weight; collection resolves the full report', async () => {
  const db = await freshDb();
  await setup(db);
  await companyUser(db, CO, 'co@clean.jo', PROV);
  await fullReport(db, ST2, '2026-12-21T07:00:00Z');
  const { created: [id] } = await tick(db, T0);
  const ack = await asUser(db, CO, (tx) => one(tx, 'select (provider_acknowledge($1)).status s', [id]));
  assert.equal(ack.s, 'acknowledged');
  const col = await asUser(db, CO, (tx) => one(tx, 'select row_to_json(provider_collect($1, 35)) r', [id]));
  assert.equal(col.r.status, 'collected');
  assert.equal(Number(col.r.weight_kg), 35);
  const rep = await asService(db, (tx) => one(tx, 'select status from bin_reports where location_id = $1', [ST2]));
  assert.equal(rep.status, 'resolved');
});

test('provider cannot touch other requests or collect twice', async () => {
  const db = await freshDb();
  await setup(db);
  await companyUser(db, CO, 'co@clean.jo', PROV);
  await companyUser(db, CO2, 'co2@other.jo', PROV2);
  await fullReport(db, ST2, '2026-12-21T07:00:00Z');
  const { created: [id] } = await tick(db, T0);
  await assert.rejects(asUser(db, CO2, (tx) => tx.query('select provider_acknowledge($1)', [id])), /insufficient_privilege/);
  assert.equal((await asUser(db, CO2, (tx) => rows(tx, 'select id from pickup_requests'))).length, 0);
  await assert.rejects(asUser(db, CO, (tx) => tx.query('select provider_collect($1, 0)', [id])), /invalid_weight/);
  await asUser(db, CO, (tx) => tx.query('select provider_collect($1, 20)', [id]));
  await assert.rejects(asUser(db, CO, (tx) => tx.query('select provider_collect($1, 50)', [id])), /invalid_state/);
  const [q] = await reqs(db);
  assert.equal(Number(q.weight_kg), 20);
});

test('student cannot read pickup_requests, accumulation or the report', async () => {
  const db = await freshDb();
  await setup(db);
  await member(db, S, { uni: U, faculty: null });
  await fullReport(db, ST2, '2026-12-21T07:00:00Z');
  await tick(db, T0);
  assert.equal((await asUser(db, S, (tx) => rows(tx, 'select * from pickup_requests'))).length, 0);
  await assert.rejects(asUser(db, S, (tx) => tx.query('select * from station_accumulation($1)', [U])), /insufficient_privilege/);
  await assert.rejects(asUser(db, S, (tx) => tx.query("select provider_report($1, now() - interval '30 days', now())", [U])), /insufficient_privilege/);
  await assert.rejects(asUser(db, S, (tx) => tx.query("select request_pickup('paper', null, 'x')")), /insufficient_privilege/);
});

test('officials request a pickup manually and read all requests', async () => {
  const db = await freshDb();
  await setup(db);
  const id = await asUser(db, ADMIN, (tx) => one(tx, "select request_pickup('metal', $1, 'after the fair') id", [[ST1]]));
  const seen = await asUser(db, ADMIN, (tx) => rows(tx, 'select id, reason, note from pickup_requests'));
  assert.equal(seen[0].id, id.id);
  assert.equal(seen[0].reason, 'manual');
});

test('provider_report numbers', async () => {
  const db = await freshDb();
  await setup(db);
  await db.query(`insert into pickup_requests (university_id, provider_id, station_ids, material, est_kg, reason, status,
      requested_at, ack_due_at, collect_due_at, ack_at, collected_at, weight_kg) values
    ($1, $2, array[$3::uuid], 'paper', 10, 'routine', 'collected', '2026-12-01T08:00Z', '2026-12-02T08:00Z', '2026-12-04T08:00Z', '2026-12-01T12:00Z', '2026-12-03T08:00Z', 42),
    ($1, $2, array[$3::uuid], 'plastic', 10, 'routine', 'missed', '2026-12-08T08:00Z', '2026-12-09T08:00Z', '2026-12-11T08:00Z', null, null, null)`,
  [U, PROV, ST1]);
  const { r } = await asUser(db, ADMIN, (tx) => one(tx, "select provider_report($1, '2026-12-01', '2026-12-31') r", [U]));
  assert.equal(r.sent, 2);
  assert.equal(r.acknowledged, 1);
  assert.equal(Number(r.median_ack_hours), 4);
  assert.equal(Number(r.on_time_pct), 50);
  assert.equal(r.missed, 1);
  assert.equal(Number(r.kg_by_material.paper), 42);
  assert.equal(Number(r.kg_by_material.plastic), 0);
});
