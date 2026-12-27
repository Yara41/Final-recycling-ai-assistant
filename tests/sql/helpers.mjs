// Test harness: a throwaway in-memory Postgres (PGlite) that imitates the parts of
// Supabase the migration relies on (auth schema, auth.uid(), roles, default grants,
// extensions schema), then applies the real migration and seed files.
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const root = new URL('../../', import.meta.url);
const read = (p) => readFile(new URL(p, root), 'utf8');

export const MIGRATION = 'supabase/migrations/20261031120000_campus_agent.sql';
export const VERIFIED = 'supabase/migrations/20261101120000_verified_points.sql';
export const SNAPSHOT = 'supabase/migrations/20261102120000_campus_snapshot.sql';
export const RESOLVE_LOC = 'supabase/migrations/20261102130000_resolve_returns_location.sql';
export const SNAPSHOT_BINS = 'supabase/migrations/20261103120000_snapshot_bins.sql';
export const STATIONS = 'supabase/migrations/20261221120000_stations.sql';
// Migrations added for the Al-Zaytoonah pilot, applied in order after the earlier ones.
export const PROVIDER_ROLE = 'supabase/migrations/20261221120100_provider_role.sql';
export const STAFF = 'supabase/migrations/20261221120200_staff_accounts.sql';
export const PICKUPS = 'supabase/migrations/20261221120300_pickups.sql';
export const GAME = 'supabase/migrations/20261221120400_game_campaigns.sql';
export const PILOT = [STATIONS, PROVIDER_ROLE, STAFF, PICKUPS, GAME, 'supabase/migrations/20261221120600_amman_date_search_path.sql',
  'supabase/migrations/20261221120700_review_fixes.sql',
  'supabase/migrations/20261227120000_audit_fixes.sql',
  'supabase/migrations/20261227130000_pickup_station_lists.sql'];
export const AUDIT = 'supabase/migrations/20261227120000_audit_fixes.sql';
export const AUDIT_DOWN = 'supabase/rollback/20261227120000_audit_fixes_down.sql';
export const PICKUP_RULE = 'supabase/migrations/20261227130000_pickup_station_lists.sql';
export const PICKUP_RULE_DOWN = 'supabase/rollback/20261227130000_pickup_station_lists_down.sql';
export const SEED = 'supabase/seed/demo_university.sql';
export const ZUJ_SEED = 'supabase/seed/zuj.sql';
export const ZUJ_DEMO_SEED = 'supabase/seed/zuj_demo.sql';
export const ZUJ = '00000000-0000-4000-8000-0000000000a1';
export const ZUJ_DEMO = '00000000-0000-4000-8000-0000000000d1';

// Applies one seed file (for tests that need the Al-Zaytoonah tenants); also used for a migration or its rollback.
export async function runSeed(db, path) {
  await db.exec(await read(path));
}
export const DEMO_UNI = '00000000-0000-4000-8000-000000000001';

const SUPABASE_STUB = `
create schema auth;
create schema extensions;
create extension pgcrypto schema extensions;
create extension vector schema extensions;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table auth.users (
  id uuid primary key, instance_id uuid, aud text, role text, email text,
  encrypted_password text, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
  is_anonymous boolean default false, email_confirmed_at timestamptz,
  created_at timestamptz, updated_at timestamptz
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table public.documents (id bigserial primary key, content text, metadata jsonb, embedding extensions.vector(3));
`;

// `skip` leaves migrations out, to build the database as it was before them.
export async function freshDb({ seed = true, skip = [] } = {}) {
  const db = await PGlite.create({ extensions: { vector, pgcrypto } });
  await db.exec(SUPABASE_STUB);
  await db.exec(await read(MIGRATION));
  await db.exec(await read(VERIFIED));
  await db.exec(await read(SNAPSHOT));
  await db.exec(await read(RESOLVE_LOC));
  await db.exec(await read(SNAPSHOT_BINS));
  for (const m of PILOT) if (!skip.includes(m)) await db.exec(await read(m));
  if (seed) await db.exec(await read(SEED));
  return db;
}

export async function addUser(db, id) {
  await db.query('insert into auth.users (id, aud, role) values ($1, $2, $3)', [id, 'authenticated', 'authenticated']);
  return id;
}

async function as(db, role, sub, fn) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}`);
    await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)", [sub ?? '', role]);
    return fn(tx);
  });
}

export const asUser = (db, id, fn) => as(db, 'authenticated', id, fn);
export const asService = (db, fn) => as(db, 'service_role', null, fn);
export const asAnon = (db, fn) => as(db, 'anon', null, fn);

export async function rows(tx, sql, params = []) {
  return (await tx.query(sql, params)).rows;
}

export async function one(tx, sql, params = []) {
  return (await tx.query(sql, params)).rows[0];
}

export const LOC_ENG = '00000000-0000-4000-8000-000000000101';

// A signed-up (non-anonymous) user with an email address, as Supabase Auth creates after an email code.
export async function staffUser(db, id, email, { anonymous = false, confirmed = true } = {}) {
  await db.query('insert into auth.users (id, aud, role, email, is_anonymous, email_confirmed_at) values ($1, $2, $3, $4, $5, $6)',
    [id, 'authenticated', 'authenticated', email, anonymous, confirmed ? new Date().toISOString() : null]);
  return id;
}

// Makes a user an admin of a university directly (test setup only).
export async function makeAdmin(db, id, uni) {
  await db.query("insert into profiles (user_id, university_id, role) values ($1, $2, 'admin')", [id, uni]);
  return id;
}

// Creates a second university with one location, for cross-tenant tests.
export async function addUniversity(db, id = '00000000-0000-4000-8000-000000000002') {
  await db.query(
    `insert into universities (id, name, country, bins) values ($1, 'Other University', 'JO',
      '[{"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]}]')`,
    [id],
  );
  const loc = '00000000-0000-4000-8000-000000000201';
  await db.query(`insert into locations (id, university_id, name, kind) values ($1, $2, 'Other station', 'bin_station')`, [loc, id]);
  return { id, loc };
}

// Signs a fresh user up as a member of a university through the public function.
export async function member(db, id, { uni = DEMO_UNI, role = 'student', faculty = 'Engineering' } = {}) {
  await addUser(db, id);
  await asUser(db, id, (tx) => tx.query('select create_profile($1, $2, $3, $4)', [uni, role, faculty, 'Test']));
  return id;
}
