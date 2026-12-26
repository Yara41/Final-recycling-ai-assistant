-- Al-Zaytoonah pilot: sorting stations with a QR code, station scans, and station-verified points.
--   * verification = 'station'       : photo + a scan of an active station of the user's university
--                                      in the last 15 minutes -> full points, event placed at that station
--   * verification = 'photo'         : photo without a recent scan -> half points where the university
--                                      has station scans enabled, full points elsewhere (unchanged)
--   * verification = 'self_reported' : no photo -> recorded, 0 points (unchanged)

set local search_path = public, extensions;

alter table public.universities
  add column if not exists station_scans_enabled boolean not null default false;

alter table public.locations
  add column if not exists floor text,
  add column if not exists tour_url text,
  add column if not exists status text not null default 'active' check (status in ('proposed', 'active')),
  add column if not exists qr_token text unique default encode(extensions.gen_random_bytes(12), 'hex'),
  add column if not exists photo text;

alter table public.recycling_events drop constraint if exists recycling_events_verification_check;
alter table public.recycling_events
  add constraint recycling_events_verification_check check (verification in ('station', 'photo', 'self_reported'));

create table if not exists public.station_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  university_id uuid not null references public.universities (id) on delete cascade,
  location_id uuid not null references public.locations (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists station_scans_user_time on public.station_scans (user_id, created_at desc);
alter table public.station_scans enable row level security;
create policy "read own station scans" on public.station_scans
  for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.station_scans from anon, authenticated;

-- Called when a QR link is opened. Records the scan and returns the station.
create function public.record_station_scan(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_uni uuid;
  v_loc public.locations;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select university_id into v_uni from public.profiles where user_id = v_uid;
  if v_uni is null then raise exception 'no_profile'; end if;
  select * into v_loc from public.locations
   where qr_token = trim(coalesce(p_token, '')) and kind = 'bin_station' and university_id = v_uni;
  if not found then raise exception 'invalid_station'; end if;
  insert into public.station_scans (user_id, university_id, location_id) values (v_uid, v_uni, v_loc.id);
  return jsonb_build_object(
    'location_id', v_loc.id, 'name', v_loc.name, 'floor', v_loc.floor,
    'status', v_loc.status, 'university_id', v_uni
  );
end $$;

-- Stations of the caller's own university (or of a public demo university), without QR tokens.
create function public.stations_public(p_university uuid)
returns table (id uuid, name text, floor text, status text, tour_url text, photo text, materials text[])
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_university is distinct from public.my_university()
     and not exists (select 1 from public.universities u where u.id = p_university and u.public_demo) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
    select l.id, l.name, l.floor, l.status, l.tour_url, l.photo, l.materials
      from public.locations l
     where l.university_id = p_university and l.kind = 'bin_station'
     order by l.name;
end $$;

-- QR tokens, for officials printing the QR sheet of their university's stations.
create function public.station_qr_tokens(p_university uuid)
returns table (id uuid, name text, floor text, status text, qr_token text)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_university is distinct from public.my_university() or public.my_role() not in ('admin', 'facilities') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
    select l.id, l.name, l.floor, l.status, l.qr_token from public.locations l
     where l.university_id = p_university and l.kind = 'bin_station' order by l.name;
end $$;

drop function if exists public.log_recycling_event(uuid, text, text, text, int, uuid, public.event_source, text);

create function public.log_recycling_event(
  p_user uuid, p_item text, p_category text, p_bin text, p_quantity int,
  p_location uuid, p_source public.event_source, p_image_hash text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_profile public.profiles;
  v_uni public.universities;
  v_factor public.impact_factors;
  v_bin jsonb;
  v_correct boolean;
  v_recyclable boolean;
  v_photo boolean := coalesce(p_image_hash, '') <> '';
  v_station uuid;
  v_verification text;
  v_location uuid := p_location;
  v_kg numeric;
  v_co2 numeric;
  v_base int;
  v_today int;
  v_points int;
  v_id uuid;
begin
  select * into v_profile from public.profiles where user_id = p_user;
  if not found then raise exception 'no_profile'; end if;
  select * into v_uni from public.universities where id = v_profile.university_id;
  select * into v_factor from public.impact_factors where category = p_category;
  if not found then raise exception 'invalid_category'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 50 then raise exception 'invalid_quantity'; end if;
  if p_location is not null and not exists (
    select 1 from public.locations where id = p_location and university_id = v_uni.id
  ) then
    raise exception 'invalid_location';
  end if;
  select b into v_bin from jsonb_array_elements(v_uni.bins) b where b ->> 'id' = p_bin;
  if v_bin is null then raise exception 'invalid_bin'; end if;
  if v_photo and exists (select 1 from public.recycling_events where image_hash = p_image_hash) then
    raise exception 'duplicate_photo';
  end if;

  if v_photo then
    select s.location_id into v_station
      from public.station_scans s join public.locations l on l.id = s.location_id
     where s.user_id = p_user and s.university_id = v_uni.id and l.status = 'active'
       and s.created_at >= now() - interval '15 minutes'
     order by s.created_at desc limit 1;
  end if;
  v_verification := case when v_station is not null then 'station' when v_photo then 'photo' else 'self_reported' end;
  if v_station is not null and v_location is null then v_location := v_station; end if;

  v_correct := (v_bin -> 'accepts') ? p_category;
  v_recyclable := p_category in ('plastic', 'paper', 'metal', 'glass');
  v_kg := v_factor.avg_item_kg * p_quantity;
  v_co2 := case when v_correct then v_kg * v_factor.co2e_saved_per_kg else 0 end;
  v_base := case when v_correct and v_photo then v_uni.points_per_item * p_quantity else 0 end;
  if v_verification = 'photo' and v_uni.station_scans_enabled then v_base := floor(v_base / 2.0)::int; end if;
  select coalesce(sum(points), 0) into v_today from public.recycling_events
   where user_id = p_user and created_at >= date_trunc('day', now());
  v_points := least(v_base, greatest(v_uni.daily_points_cap - v_today, 0));

  insert into public.recycling_events (
    user_id, university_id, location_id, faculty, item, category, bin, correct_bin,
    recyclable, quantity, est_kg, est_co2e_kg, points, source, verification, image_hash
  ) values (
    p_user, v_uni.id, v_location, v_profile.faculty, left(p_item, 120), p_category, p_bin, v_correct,
    v_recyclable, p_quantity, v_kg, v_co2, v_points, p_source, v_verification, nullif(p_image_hash, '')
  ) returning id into v_id;

  return jsonb_build_object(
    'event_id', v_id, 'correct_bin', v_correct, 'points', v_points,
    'verification', v_verification, 'location_id', v_location,
    'capped', v_points < v_base,
    'est_kg', v_kg, 'est_co2e_kg', v_co2,
    'correct_bins', (select coalesce(jsonb_agg(b ->> 'id'), '[]'::jsonb)
                       from jsonb_array_elements(v_uni.bins) b where (b -> 'accepts') ? p_category)
  );
end $$;

revoke execute on function public.log_recycling_event(uuid, text, text, text, int, uuid, public.event_source, text)
  from public, anon, authenticated;
grant execute on function public.log_recycling_event(uuid, text, text, text, int, uuid, public.event_source, text)
  to service_role;

revoke execute on function public.record_station_scan(text), public.stations_public(uuid), public.station_qr_tokens(uuid) from public, anon;
grant execute on function public.record_station_scan(text), public.stations_public(uuid), public.station_qr_tokens(uuid) to authenticated, service_role;

-- Station-verified items count as verified in "My impact".
create or replace view public.my_impact with (security_invoker = true) as
with mine as (
  select * from public.recycling_events where user_id = auth.uid()
), days as (
  select distinct (created_at at time zone 'utc')::date d from mine
), streak as (
  select count(*) n from (
    select d, (current_date - d) - (row_number() over (order by d desc) - 1) grp from days
  ) x where grp = (select case when exists (select 1 from days where d = current_date) then 0 else 1 end)
)
select
  coalesce(sum(quantity), 0)::bigint as items,
  coalesce(sum(est_kg), 0) as est_kg,
  coalesce(sum(est_co2e_kg), 0) as est_co2e_kg,
  coalesce(sum(points), 0)::bigint as points,
  coalesce(round(100.0 * avg(case when correct_bin then 1 else 0 end)), 0)::int as correct_pct,
  (select n from streak)::int as streak_days,
  coalesce(sum(quantity) filter (where verification in ('photo', 'station')), 0)::bigint as verified_items
from mine;
