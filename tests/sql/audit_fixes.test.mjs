// Fixes from the technical audit (migration 20261227120000_audit_fixes.sql).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asUser, asService, member, staffUser, makeAdmin, one, addUniversity, LOC_ENG, DEMO_UNI } from './helpers.mjs';

const U1 = '70000000-0000-4000-8000-000000000001';
const log = (db, user, qty, hash) => asService(db, (tx) => one(tx,
  "select log_recycling_event($1,'Bottle','plastic','plastic',$2,$3,'photo',$4) r", [user, qty, LOC_ENG, hash])).then((x) => x.r);

test('one photo earns points for at most 10 items', async () => {
  const db = await freshDb();
  await member(db, U1);
  const r = await log(db, U1, 30, 'h-many');
  assert.equal(r.points, 100, '10 items x 10 points, not 30 x 10');
  const ev = await one(db, 'select quantity from recycling_events where id = $1', [r.event_id]);
  assert.equal(ev.quantity, 30, 'the items are still recorded');
});

test('the daily points cap follows the Amman day, not UTC', async () => {
  const db = await freshDb();
  await member(db, U1);
  const insert = (points, at) => db.query(`insert into recycling_events (user_id, university_id, item, category, bin, correct_bin,
      recyclable, quantity, est_kg, est_co2e_kg, points, source, verification, created_at)
    values ($1, $2, 'Earlier', 'plastic', 'plastic', true, true, 1, 0.02, 0.02, $3, 'photo', 'photo', ${at})`, [U1, DEMO_UNI, points]);
  const midnight = "(public.amman_date(now())::timestamp at time zone 'Asia/Amman')";
  // Yesterday in Amman (just before its midnight) does not count against today.
  await insert(190, `${midnight} - interval '5 minutes'`);
  assert.equal((await log(db, U1, 2, 'h-1')).points, 20);
  // Just after midnight in Amman is today, even while it is still yesterday in UTC.
  await insert(170, `least(now(), ${midnight} + interval '1 minute')`);
  const r = await log(db, U1, 2, 'h-2');
  assert.equal(r.points, 10, '200 - (20 + 170) = 10 points left today');
  assert.equal(r.capped, true);
});

test('a manual pickup request accepts only sorting stations of the university', async () => {
  const db = await freshDb();
  const ADMIN = '70000000-0000-4000-8000-00000000000a';
  await staffUser(db, ADMIN, 'admin@demo.jo');
  await makeAdmin(db, ADMIN, DEMO_UNI);
  await db.query("insert into providers (university_id, name) values ($1, 'Clean Co')", [DEMO_UNI]);
  const building = await one(db, "select id from locations where university_id = $1 and kind <> 'bin_station' limit 1", [DEMO_UNI]);
  assert.ok(building, 'the demo seed has a non-station location');
  for (const ids of [[LOC_ENG, null], [building.id]]) {
    await assert.rejects(
      asUser(db, ADMIN, (tx) => tx.query("select request_pickup('plastic', $1::uuid[], null)", [ids])),
      /invalid_location/,
    );
  }
  const ok = await asUser(db, ADMIN, (tx) => one(tx, "select request_pickup('plastic', $1::uuid[], null) id", [[LOC_ENG]]));
  assert.ok(ok.id);
});

test('request_pickup: what each kind of station list does', async () => {
  const ADMIN = '70000000-0000-4000-8000-0000000000aa';
  const fresh = async () => {
    const db = await freshDb();
    await staffUser(db, ADMIN, 'admin2@demo.jo');
    await makeAdmin(db, ADMIN, DEMO_UNI);
    await db.query("insert into providers (university_id, name) values ($1, 'Clean Co')", [DEMO_UNI]);
    const { loc: other } = await addUniversity(db);
    const { id: dropOff } = await one(db, "select id from locations where university_id = $1 and kind = 'drop_off' limit 1", [DEMO_UNI]);
    return { db, other, dropOff };
  };
  const ask = (db, ids) => asUser(db, ADMIN, (tx) => one(tx, "select request_pickup('plastic', $1::uuid[], null) id", [ids]));
  const count = async (db) => (await one(db, 'select count(*)::int n from pickup_requests')).n;

  // NULL: the whole university, every active sorting station.
  let { db } = await fresh();
  const all = await ask(db, null);
  const stored = await one(db, `select cardinality(station_ids) n, (select count(*)::int from locations
    where university_id = $2 and kind = 'bin_station' and status = 'active') active from pickup_requests where id = $1`, [all.id, DEMO_UNI]);
  assert.equal(stored.n, stored.active);

  // An empty array is accepted as it is (no stations named); unchanged by this migration.
  ({ db } = await fresh());
  const empty = await ask(db, []);
  assert.equal((await one(db, 'select cardinality(station_ids) n from pickup_requests where id = $1', [empty.id])).n, 0);

  // A NULL element, an unknown id, another university's station, a drop-off point: rejected, nothing written.
  for (const pick of [() => [LOC_ENG, null], () => ['70000000-0000-4000-8000-0000000000ff'], (x) => [x.other], (x) => [x.dropOff]]) {
    const ctx = await fresh();
    await assert.rejects(ask(ctx.db, pick(ctx)), /invalid_location/);
    assert.equal(await count(ctx.db), 0);
  }
});
