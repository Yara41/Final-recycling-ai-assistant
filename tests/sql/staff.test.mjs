import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, asUser, member, addUser, staffUser, makeAdmin, one, rows, DEMO_UNI } from './helpers.mjs';

const ADMIN = '30000000-0000-4000-8000-00000000000a';
const P1 = '30000000-0000-4000-8000-00000000000b';
const X = '30000000-0000-4000-8000-00000000000c';
const S = '30000000-0000-4000-8000-00000000000d';
const ZU = '00000000-0000-4000-8000-0000000000e1';
const PROV = '00000000-0000-4000-8000-0000000000e2';
const PROV2 = '00000000-0000-4000-8000-0000000000e3';

async function zuj(db) {
  await db.query(`insert into universities (id, name, country, invite_codes_allowed, faculties, bins)
    values ($1, 'ZUJ', 'JO', false, array['business','engineering'], '[]')`, [ZU]);
  await db.query(`insert into providers (id, university_id, name) values ($1, $3, 'Clean Co'), ($2, $3, 'Other Co')`, [PROV, PROV2, ZU]);
  await staffUser(db, ADMIN, 'admin@zuj.edu.jo');
  await makeAdmin(db, ADMIN, ZU);
}

test('admin creates provider invite and the matching email redeems it', async () => {
  const db = await freshDb();
  await zuj(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('co@clean.jo','provider',$1)", [PROV]));
  await staffUser(db, P1, 'co@clean.jo');
  await asUser(db, P1, (tx) => tx.query('select redeem_staff_invite()'));
  const prof = await asUser(db, P1, (tx) => one(tx, 'select role, provider_id, university_id from profiles'));
  assert.equal(prof.role, 'provider');
  assert.equal(prof.provider_id, PROV);
  assert.equal(prof.university_id, ZU);
});

test('email-bound invite matches case-insensitively', async () => {
  const db = await freshDb();
  await zuj(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite(' Yara@Gmail.com ','facilities')"));
  await staffUser(db, X, 'yara@gmail.com');
  await asUser(db, X, (tx) => tx.query('select redeem_staff_invite()'));
  const prof = await asUser(db, X, (tx) => one(tx, 'select role from profiles'));
  assert.equal(prof.role, 'facilities');
});

test('anonymous user cannot redeem a staff invite', async () => {
  const db = await freshDb();
  await zuj(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('anon@x.jo','facilities')"));
  await staffUser(db, X, 'anon@x.jo', { anonymous: true });
  await assert.rejects(asUser(db, X, (tx) => tx.query('select redeem_staff_invite()')), /invalid_invite/);
});

test('other email cannot redeem', async () => {
  const db = await freshDb();
  await zuj(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('a@x.jo','facilities')"));
  await staffUser(db, X, 'b@x.jo');
  await assert.rejects(asUser(db, X, (tx) => tx.query('select redeem_staff_invite()')), /invalid_invite/);
});

test('non-admin cannot create invites', async () => {
  const db = await freshDb();
  await zuj(db);
  await member(db, S, { uni: ZU, faculty: 'business' });
  await assert.rejects(asUser(db, S, (tx) => tx.query("select create_staff_invite('z@x.jo','admin')")), /insufficient_privilege/);
});

test('admin cannot invite for a provider of another university or a member role', async () => {
  const db = await freshDb();
  await zuj(db);
  await db.query(`insert into providers (id, university_id, name) values ('00000000-0000-4000-8000-0000000000e9', $1, 'Far Co')`, [DEMO_UNI]);
  await assert.rejects(asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('f@x.jo','provider','00000000-0000-4000-8000-0000000000e9')")), /invalid_provider/);
  await assert.rejects(asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('f@x.jo','student')")), /insufficient_privilege/);
  await assert.rejects(asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('f@x.jo','provider')")), /invalid_provider/);
});

test('invite codes are refused where invite_codes_allowed is false', async () => {
  const db = await freshDb();
  await zuj(db);
  await db.query(`insert into role_invites (university_id, role, code_hash, uses_left)
    values ($1, 'admin', encode(extensions.digest('ZUJ-CODE','sha256'),'hex'), 5)`, [ZU]);
  await addUser(db, X);
  await assert.rejects(asUser(db, X, (tx) => tx.query("select redeem_invite('ZUJ-CODE')")), /invalid_invite/);
});

test('DEMO-ADMIN still works at the old demo university', async () => {
  const db = await freshDb();
  await addUser(db, X);
  await asUser(db, X, (tx) => tx.query("select redeem_invite('DEMO-ADMIN')"));
  const prof = await asUser(db, X, (tx) => one(tx, 'select role, university_id from profiles'));
  assert.equal(prof.role, 'admin');
  assert.equal(prof.university_id, DEMO_UNI);
});

test('create_profile rejects a faculty outside the list', async () => {
  const db = await freshDb();
  await zuj(db);
  await addUser(db, S);
  await assert.rejects(asUser(db, S, (tx) => tx.query("select create_profile($1,'student','Medicine','S')", [ZU])), /invalid_faculty/);
  await asUser(db, S, (tx) => tx.query("select create_profile($1,'student','business','S')", [ZU]));
});

test('provider reads only its own provider row; members read none', async () => {
  const db = await freshDb();
  await zuj(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('co@clean.jo','provider',$1)", [PROV]));
  await staffUser(db, P1, 'co@clean.jo');
  await asUser(db, P1, (tx) => tx.query('select redeem_staff_invite()'));
  const seen = await asUser(db, P1, (tx) => rows(tx, 'select id from providers'));
  assert.deepEqual(seen.map((r) => r.id), [PROV]);
  const admin = await asUser(db, ADMIN, (tx) => rows(tx, 'select id from providers'));
  assert.equal(admin.length, 2);
  await member(db, S, { uni: ZU, faculty: 'business' });
  assert.equal((await asUser(db, S, (tx) => rows(tx, 'select id from providers'))).length, 0);
});

test('admin lists staff and invites of the university', async () => {
  const db = await freshDb();
  await zuj(db);
  await asUser(db, ADMIN, (tx) => tx.query("select create_staff_invite('co@clean.jo','provider',$1)", [PROV]));
  const inv = await asUser(db, ADMIN, (tx) => rows(tx, 'select * from list_invites($1)', [ZU]));
  assert.equal(inv[0].email, 'co@clean.jo');
  assert.equal(inv[0].provider_name, 'Clean Co');
  const staff = await asUser(db, ADMIN, (tx) => rows(tx, 'select * from list_staff($1)', [ZU]));
  assert.equal(staff[0].email, 'admin@zuj.edu.jo');
  await member(db, S, { uni: ZU, faculty: 'business' });
  await assert.rejects(asUser(db, S, (tx) => tx.query('select * from list_staff($1)', [ZU])), /insufficient_privilege/);
});
