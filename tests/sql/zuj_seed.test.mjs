import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asService, asUser, staffUser, runSeed, one, rows, ZUJ, ZUJ_DEMO, ZUJ_SEED, ZUJ_DEMO_SEED } from './helpers.mjs';

test('zuj seed loads with 10 proposed stations, its faculties and no provider', async () => {
  const db = await freshDb();
  await runSeed(db, ZUJ_SEED);
  await runSeed(db, ZUJ_SEED); // re-runnable
  const u = await one(db, 'select invite_codes_allowed, station_scans_enabled, pilot_faculty, faculties, public_demo from universities where id = $1', [ZUJ]);
  assert.equal(u.invite_codes_allowed, false);
  assert.equal(u.station_scans_enabled, false, 'half points only once a station is active');
  assert.equal(u.pilot_faculty, 'business');
  assert.equal(u.faculties.length, 9);
  assert.equal(u.public_demo, false);
  const st = await rows(db, "select status from locations where university_id = $1 and kind = 'bin_station'", [ZUJ]);
  assert.equal(st.length, 10);
  assert.ok(st.every((s) => s.status === 'proposed'));
  assert.equal((await rows(db, 'select id from providers where university_id = $1', [ZUJ])).length, 0);
});

test('operations_tick skips the real tenant', async () => {
  const db = await freshDb();
  await runSeed(db, ZUJ_SEED);
  const { r } = await asService(db, (tx) => one(tx, 'select operations_tick($1) r', [ZUJ]));
  assert.deepEqual(r, { created: [], reminded: [], escalated: [], missed: [] });
});

test('zuj demo seed loads, is re-runnable, keeps staff, and the report has numbers', async () => {
  const db = await freshDb();
  await runSeed(db, ZUJ_DEMO_SEED);
  const A = '60000000-0000-4000-8000-00000000000a';
  await staffUser(db, A, 'owner@x.jo');
  await db.query("insert into profiles (user_id, university_id, role) values ($1, $2, 'admin')", [A, ZUJ_DEMO]);
  await runSeed(db, ZUJ_DEMO_SEED);
  const prof = await one(db, 'select role from profiles where user_id = $1', [A]);
  assert.equal(prof.role, 'admin', 'staff profile survives a reset');
  const counts = await one(db, `select
      (select count(*) from recycling_events where university_id = $1)::int ev,
      (select count(*) from game_answers where university_id = $1)::int ga,
      (select count(*) from campaigns where university_id = $1)::int ca,
      (select count(*) from pickup_requests where university_id = $1)::int pk,
      (select count(*) from locations where university_id = $1 and status = 'active')::int st`, [ZUJ_DEMO]);
  assert.ok(counts.ev >= 300, `events ${counts.ev}`);
  assert.ok(counts.ga >= 500, `game answers ${counts.ga}`);
  assert.equal(counts.ca, 2);
  assert.equal(counts.pk, 5);
  assert.equal(counts.st, 10);
  const rep = await asUser(db, A, (tx) => one(tx, "select provider_report($1, now() - interval '60 days', now()) r", [ZUJ_DEMO]));
  assert.ok(rep.r.sent >= 5);
  assert.equal(rep.r.missed, 1);
  assert.ok(Number(rep.r.kg_by_material.paper) > 0);
  const rank = await asUser(db, A, (tx) => rows(tx, 'select * from game_ranking($1)', [ZUJ_DEMO]));
  assert.ok(rank.length >= 4, `ranked faculties ${rank.length}`);
  const open = await one(db, "select count(*)::int n from pickup_requests where university_id = $1 and status = 'requested' and ack_due_at < now()", [ZUJ_DEMO]);
  assert.equal(open.n, 1, 'one overdue request for the live demo');
});

test('both ZUJ tenants tell the agent where the stations are, inside and outside, with their floors', async () => {
  const db = await freshDb();
  await runSeed(db, ZUJ_SEED);
  await runSeed(db, ZUJ_DEMO_SEED);
  for (const id of [ZUJ, ZUJ_DEMO]) {
    const { rows: [u] } = await db.query('select sorting_rules from universities where id = $1', [id]);
    assert.match(u.sorting_rules, /الكافتيريا \(الطابق الأرضي\)/);
    assert.match(u.sorting_rules, /مكتبة الكلية \(الطابق الأول\)/);
    assert.match(u.sorting_rules, /outside the building: الساحة أمام المدخل/);
    assert.match(u.sorting_rules, /الساحة الخلفية/);
  }
  const { rows: [r] } = await db.query('select sorting_rules from universities where id = $1', [ZUJ]);
  assert.match(r.sorting_rules, /proposed spots/);
});
