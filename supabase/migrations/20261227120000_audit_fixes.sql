-- Fixes from the technical audit (December 2026). Two function bodies are replaced; no data, grants or policies change.
-- Rollback: supabase/rollback/20261227120000_audit_fixes_down.sql
--   1. The daily points cap follows the Amman day (it used to reset at midnight UTC, which is 03:00 in Amman).
--   2. One photo earns points for at most 10 items (the agent also refuses more; this is the database's guard).
--   3. A manual pickup request accepts only this university's sorting stations (no null ids, no other kinds of place).

set local search_path = public, extensions;

create or replace function public.log_recycling_event(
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
  -- One photo backs at most 10 items: more items still count as recycled, but earn no extra points.
  v_base := case when v_correct and v_photo then v_uni.points_per_item * least(p_quantity, 10) else 0 end;
  if v_verification = 'photo' and v_uni.station_scans_enabled then v_base := floor(v_base / 2.0)::int; end if;
  select coalesce(sum(points), 0) into v_today from public.recycling_events
   where user_id = p_user and created_at >= (public.amman_date(now())::timestamp at time zone 'Asia/Amman');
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

create or replace function public.request_pickup(p_material text, p_station_ids uuid[], p_note text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uni uuid := public.my_university();
  v_provider public.providers;
begin
  if not public.is_official_of(v_uni) or auth.uid() is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if p_material not in ('paper', 'plastic', 'metal') then raise exception 'invalid_material'; end if;
  if public.pickup_open(v_uni, p_material) then raise exception 'pickup_already_open'; end if;
  if p_station_ids is not null and exists (
    select 1 from unnest(p_station_ids) s
     where s is null or s not in (select id from public.locations where university_id = v_uni and kind = 'bin_station')
  ) then raise exception 'invalid_location'; end if;
  select * into v_provider from public.providers where university_id = v_uni and active order by created_at, id limit 1;
  if v_provider.id is null then raise exception 'no_provider'; end if;
  return public.new_pickup(v_uni, v_provider, p_material, p_station_ids, 'manual', now(), p_note);
end $$;
