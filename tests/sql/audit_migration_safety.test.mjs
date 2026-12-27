// Safety checks for the two unapplied migrations, run before they go to the live project:
//   20261227120000_audit_fixes.sql      (log_recycling_event, request_pickup)
//   20261227130000_pickup_station_lists.sql (new_pickup, request_pickup, operations_tick + one nullable column)
// Each starts from the functions exactly as they are live (md5 of the body), changes no data, grant, policy or other
// function, keeps the signatures, and its rollback restores the previous functions byte for byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIT, AUDIT_DOWN, PICKUP_RULE, PICKUP_RULE_DOWN, DEMO_UNI, LOC_ENG, ZUJ_DEMO_SEED, ZUJ_SEED, asService, asUser, freshDb, makeAdmin, member, one, rows, runSeed, staffUser } from './helpers.mjs';

// md5(prosrc) of the two functions in the live project, read on 27 December 2026.
const LIVE = { log_recycling_event: 'd3d86de5c1e8c895d702d47c1c389249', request_pickup: '4ac9301fa00bb842b1a6378a8729e194' };
const TWO = "('log_recycling_event', 'request_pickup')";
const THREE = "('new_pickup', 'request_pickup', 'operations_tick')";
// Before 20261227130000: new_pickup and operations_tick as live, request_pickup as the audit migration leaves it.
const BEFORE_PICKUP_RULE = { new_pickup: '82c97d242c8d237fb8535ef2487a349b', operations_tick: '24544ac946a02844de0ff965c8b8bcb9',
  request_pickup: '9f7cc8bfda6609e194f1c4947d188708' };

const functions = (db, names = TWO) => rows(db, `select p.proname as name, md5(p.prosrc) as body, p.prosecdef as definer, p.proconfig as config,
    p.proacl::text as acl, pg_get_userbyid(p.proowner) as owner, pg_get_function_identity_arguments(p.oid) as args,
    pg_get_function_result(p.oid) as result
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ${names} order by 1`);

// Everything else the migration must leave alone: other functions, tables and their grants, columns, policies.
async function catalog(db, names = TWO) {
  return {
    otherFunctions: await rows(db, `select p.proname, pg_get_function_identity_arguments(p.oid) as args, md5(p.prosrc) as body,
        p.prosecdef, p.proconfig, p.proacl::text as acl from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('public', 'auth') and p.proname not in ${names} order by 1, 2`),
    tables: await rows(db, `select c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relacl::text as acl
       from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' order by 1`),
    columns: await rows(db, `select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns
       where table_schema = 'public' order by 1, 2`),
    columnGrants: await rows(db, `select c.relname, a.attname, a.attacl::text as acl from pg_attribute a join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and a.attacl is not null order by 1, 2`),
    policies: await rows(db, `select tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies order by 1, 2`),
    triggers: await rows(db, `select tgname, tgrelid::regclass::text as rel, md5(pg_get_triggerdef(oid)) as def from pg_trigger where not tgisinternal order by 1, 2`),
  };
}

// The content of every table in the public schema.
// `ignore` leaves out a column a migration adds, so the rows can be compared with the ones before it.
async function data(db, ignore = '') {
  const out = {};
  for (const { tablename } of await rows(db, "select tablename from pg_tables where schemaname = 'public' order by 1")) {
    out[tablename] = await one(db, `select count(*)::int as n,
      md5(coalesce(string_agg((to_jsonb(t) - $1::text)::text, '|' order by (to_jsonb(t) - $1::text)::text), '')) as h from public.${tablename} t`, [ignore]);
  }
  return out;
}

// A database as the live project is before the migration, with the seeds and some activity in it.
async function liveLikeDb() {
  const db = await freshDb({ skip: [AUDIT, PICKUP_RULE] });
  await runSeed(db, ZUJ_SEED);
  await runSeed(db, ZUJ_DEMO_SEED);
  const s1 = await member(db, '71000000-0000-4000-8000-000000000001');
  await asService(db, (tx) => tx.query("select log_recycling_event($1,'Bottle','plastic','plastic',3,$2,'photo','h-a')", [s1, LOC_ENG]));
  await asService(db, (tx) => tx.query("select log_recycling_event($1,'Paper','paper','paper',1,null,'chat',null)", [s1]));
  const admin = '71000000-0000-4000-8000-00000000000a';
  await staffUser(db, admin, 'admin@demo.jo');
  await makeAdmin(db, admin, DEMO_UNI);
  await db.query("insert into providers (university_id, name) values ($1, 'Clean Co')", [DEMO_UNI]);
  await asUser(db, admin, (tx) => tx.query("select request_pickup('plastic', $1::uuid[], 'first')", [[LOC_ENG]]));
  return { db, s1, admin };
}

test('the test database starts from the two functions exactly as they are live', async () => {
  const { db } = await liveLikeDb();
  const fns = await functions(db);
  assert.deepEqual(Object.fromEntries(fns.map((f) => [f.name, f.body])), LIVE);
});

test('the migration changes no data, grant, policy, table or other function', async () => {
  const { db } = await liveLikeDb();
  const [dataBefore, catalogBefore, fnsBefore] = [await data(db), await catalog(db), await functions(db)];
  assert.ok(Object.values(dataBefore).some((t) => t.n > 0), 'there is data to compare');
  await runSeed(db, AUDIT);
  assert.deepEqual(await data(db), dataBefore, 'every table holds the same rows');
  assert.deepEqual(await catalog(db), catalogBefore, 'everything but the two function bodies is unchanged');
  const fnsAfter = await functions(db);
  for (const [i, f] of fnsAfter.entries()) {
    const { body, ...rest } = f;
    const { body: oldBody, ...oldRest } = fnsBefore.at(i);
    assert.notEqual(body, oldBody, `${f.name}: the body is replaced`);
    assert.deepEqual(rest, oldRest, `${f.name}: same arguments, result type, owner, grants, SECURITY DEFINER and search_path`);
  }
});

test('callers get the same reply shape after the migration', async () => {
  const before = await liveLikeDb();
  const after = await liveLikeDb();
  await runSeed(after.db, AUDIT);
  const call = (db, user) => asService(db, (tx) => one(tx, "select log_recycling_event($1,'Can','metal','metal',1,$2,'photo','h-shape') r", [user, LOC_ENG])).then((x) => x.r);
  assert.deepEqual(Object.keys(await call(after.db, after.s1)).sort(), Object.keys(await call(before.db, before.s1)).sort());
});

test('the rollback restores both live functions byte for byte, with the same grants', async () => {
  const { db } = await liveLikeDb();
  const fnsBefore = await functions(db);
  const dataBefore = await data(db);
  await runSeed(db, AUDIT);
  await runSeed(db, AUDIT_DOWN);
  const fnsBack = await functions(db);
  assert.deepEqual(Object.fromEntries(fnsBack.map((f) => [f.name, f.body])), LIVE);
  assert.deepEqual(fnsBack, fnsBefore);
  assert.deepEqual(await data(db), dataBefore);
});

// A database as it will be right before 20261227130000: the live project plus the audit migration, with activity,
// including a missed request and a collected one.
async function beforePickupRuleDb() {
  const { db, admin } = await liveLikeDb();
  await runSeed(db, AUDIT);
  await db.query("update pickup_requests set status = 'missed'");
  await asUser(db, admin, (tx) => tx.query("select request_pickup('paper', null, 'second')"));
  return db;
}

test('pickup station rule: starts from the live new_pickup and operations_tick', async () => {
  const db = await beforePickupRuleDb();
  const fns = await functions(db, THREE);
  assert.deepEqual(Object.fromEntries(fns.map((f) => [f.name, f.body])), BEFORE_PICKUP_RULE);
});

test('pickup station rule: adds one nullable column and changes no data, grant, policy or other function', async () => {
  const db = await beforePickupRuleDb();
  const [dataBefore, catalogBefore, fnsBefore] = [await data(db), await catalog(db, THREE), await functions(db, THREE)];
  await runSeed(db, PICKUP_RULE);
  assert.deepEqual(await data(db, 'whole_university'), dataBefore, 'every row is the same apart from the new column');
  const flags = await rows(db, 'select distinct whole_university from pickup_requests');
  assert.deepEqual(flags, [{ whole_university: null }], 'existing requests read NULL: made before the column existed');
  const after = await catalog(db, THREE);
  const added = after.columns.filter((c) => !catalogBefore.columns.some((b) => b.table_name === c.table_name && b.column_name === c.column_name));
  assert.deepEqual(added.map((c) => [c.table_name, c.column_name, c.data_type, c.is_nullable, c.column_default]),
    [['pickup_requests', 'whole_university', 'boolean', 'YES', null]]);
  assert.deepEqual({ ...after, columns: after.columns.filter((c) => !added.includes(c)) }, catalogBefore);
  const fnsAfter = await functions(db, THREE);
  for (const [i, f] of fnsAfter.entries()) {
    const { body, ...rest } = f;
    const { body: oldBody, ...oldRest } = fnsBefore.at(i);
    assert.notEqual(body, oldBody, `${f.name}: the body is replaced`);
    assert.deepEqual(rest, oldRest, `${f.name}: same arguments, result type, owner, grants, SECURITY DEFINER and search_path`);
  }
});

test('pickup station rule: the rollback restores the three functions byte for byte and keeps the data', async () => {
  const db = await beforePickupRuleDb();
  const [dataBefore, fnsBefore] = [await data(db), await functions(db, THREE)];
  await runSeed(db, PICKUP_RULE);
  await runSeed(db, PICKUP_RULE_DOWN);
  assert.deepEqual(await functions(db, THREE), fnsBefore);
  assert.deepEqual(Object.fromEntries((await functions(db, THREE)).map((f) => [f.name, f.body])), BEFORE_PICKUP_RULE);
  assert.deepEqual(await data(db, 'whole_university'), dataBefore);
});
