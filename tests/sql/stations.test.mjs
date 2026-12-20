import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asUser, asService, member, addUser, addUniversity, one, rows } from './helpers.mjs';

const A = '20000000-0000-4000-8000-00000000000a';
const B = '20000000-0000-4000-8000-00000000000b';
const PILOT = '00000000-0000-4000-8000-0000000000f1';
const ST_ACTIVE = '00000000-0000-4000-8000-0000000000f2';
const ST_PROPOSED = '00000000-0000-4000-8000-0000000000f3';

// A pilot university with station scans enabled, one active and one proposed station.
async function pilot(db) {
  await db.query(
    `insert into universities (id, name, country, station_scans_enabled, bins) values ($1, 'Pilot', 'JO', true,
      '[{"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]}]')`,
    [PILOT],
  );
  await db.query(`insert into locations (id, university_id, name, kind, status, qr_token) values
    ($1, $3, 'Entrance', 'bin_station', 'active', 'tok-active'),
    ($2, $3, 'Cafeteria', 'bin_station', 'proposed', 'tok-proposed')`, [ST_ACTIVE, ST_PROPOSED, PILOT]);
}

const logPhoto = (db, user, hash, loc = null) => asService(db, (tx) => one(tx,
  "select log_recycling_event($1,'Bottle','plastic','plastic',1,$2,'photo',$3) r", [user, loc, hash]));

test('scan of active station then photo log gives station verification and full points', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A, { uni: PILOT });
  const scan = await asUser(db, A, (tx) => one(tx, "select record_station_scan('tok-active') s"));
  assert.equal(scan.s.location_id, ST_ACTIVE);
  const { r } = await logPhoto(db, A, 'h1');
  assert.equal(r.verification, 'station');
  assert.equal(r.points, 10);
  const ev = await asService(db, (tx) => one(tx, 'select location_id from recycling_events where id = $1', [r.event_id]));
  assert.equal(ev.location_id, ST_ACTIVE);
});

test('photo without scan gives half points where station scans are enabled', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A, { uni: PILOT });
  const { r } = await logPhoto(db, A, 'h2');
  assert.equal(r.verification, 'photo');
  assert.equal(r.points, 5);
});

test('photo without scan keeps full points at the old demo university', async () => {
  const db = await freshDb();
  await member(db, A);
  const { r } = await logPhoto(db, A, 'h3');
  assert.equal(r.verification, 'photo');
  assert.equal(r.points, 10);
});

test('scan older than 15 minutes does not count', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A, { uni: PILOT });
  await asUser(db, A, (tx) => tx.query("select record_station_scan('tok-active')"));
  await db.query("update station_scans set created_at = now() - interval '16 minutes'");
  const { r } = await logPhoto(db, A, 'h4');
  assert.equal(r.verification, 'photo');
  assert.equal(r.points, 5);
});

test('scan of a proposed station records but does not verify', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A, { uni: PILOT });
  const scan = await asUser(db, A, (tx) => one(tx, "select record_station_scan('tok-proposed') s"));
  assert.equal(scan.s.status, 'proposed');
  const { r } = await logPhoto(db, A, 'h5');
  assert.equal(r.verification, 'photo');
});

test('token of another university raises invalid_station', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A); // old demo university
  await assert.rejects(asUser(db, A, (tx) => tx.query("select record_station_scan('tok-active')")), /invalid_station/);
  await assert.rejects(asUser(db, A, (tx) => tx.query("select record_station_scan('nope')")), /invalid_station/);
});

test('member cannot read others station_scans', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A, { uni: PILOT });
  await member(db, B, { uni: PILOT });
  await asUser(db, A, (tx) => tx.query("select record_station_scan('tok-active')"));
  const seen = await asUser(db, B, (tx) => rows(tx, 'select * from station_scans'));
  assert.equal(seen.length, 0);
});

test('stations_public lists only my university stations, without the QR token', async () => {
  const db = await freshDb();
  await pilot(db);
  const other = await addUniversity(db);
  await member(db, A, { uni: PILOT });
  const list = await asUser(db, A, (tx) => rows(tx, 'select * from stations_public($1)', [PILOT]));
  assert.deepEqual(list.map((s) => s.name).sort(), ['Cafeteria', 'Entrance']);
  assert.ok(!('qr_token' in list[0]));
  await assert.rejects(asUser(db, A, (tx) => tx.query('select * from stations_public($1)', [other.id])), /insufficient_privilege/);
});

test('stations of the public demo university are visible to anyone signed in, without tokens', async () => {
  const db = await freshDb();
  await pilot(db);
  await db.query('update universities set public_demo = true where id = $1', [PILOT]);
  await member(db, B); // member of the old demo university
  const list = await asUser(db, B, (tx) => rows(tx, 'select * from stations_public($1)', [PILOT]));
  assert.equal(list.length, 2);
});

test('only officials of the university get the QR tokens', async () => {
  const db = await freshDb();
  await pilot(db);
  await member(db, A, { uni: PILOT });
  await assert.rejects(asUser(db, A, (tx) => tx.query('select * from station_qr_tokens($1)', [PILOT])), /insufficient_privilege/);
  const ADM = '20000000-0000-4000-8000-0000000000ad';
  await addUser(db, ADM);
  await db.query("insert into profiles (user_id, university_id, role) values ($1, $2, 'facilities')", [ADM, PILOT]);
  const t = await asUser(db, ADM, (tx) => rows(tx, 'select name, qr_token from station_qr_tokens($1) order by name', [PILOT]));
  assert.deepEqual(t.map((r) => r.qr_token), ['tok-proposed', 'tok-active']);
});
