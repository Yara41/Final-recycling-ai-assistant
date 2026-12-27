-- One rule for the stations of a pickup request, for manual and automated requests alike (checked in new_pickup,
-- which every request goes through):
--   NULL            = the whole university: every active sorting station at the time of the request.
--                     Rejected with no_active_stations when the university has none.
--   non-empty array = exactly those stations; each must be a sorting station of the university (invalid_location).
--   empty array     = invalid: rejected with empty_station_list; no request is created.
-- A request now records whether it was made for the whole university (whole_university). A missed request is asked
-- again the same way: NULL for a university-wide one, otherwise its own stations that are still sorting stations;
-- with nothing valid left, the usual hourly rules decide instead.
-- Additive: one nullable column and three replaced functions. Existing rows are not changed; their new column reads
-- NULL ("made before this column existed"). Runs after 20261227120000_audit_fixes.sql.
-- Rollback: supabase/rollback/20261227130000_pickup_station_lists_down.sql

set local search_path = public, extensions;

alter table public.pickup_requests add column if not exists whole_university boolean;
comment on column public.pickup_requests.whole_university is
  'true: requested for the whole university (station_ids lists its active sorting stations at that time); '
  'false: requested for the listed stations only; null: made before this column existed.';

create or replace function public.new_pickup(
  p_university uuid, p_provider public.providers, p_material text, p_stations uuid[],
  p_reason text, p_now timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_stations uuid[];
  v_kg numeric;
  v_id uuid;
begin
  if p_stations is null then
    v_stations := array(select id from public.locations
                         where university_id = p_university and kind = 'bin_station' and status = 'active'
                         order by name);
    if cardinality(v_stations) = 0 then raise exception 'no_active_stations'; end if;
  else
    if cardinality(p_stations) = 0 then raise exception 'empty_station_list'; end if;
    if exists (
      select 1 from unnest(p_stations) s
       where s is null or s not in (select id from public.locations where university_id = p_university and kind = 'bin_station')
    ) then raise exception 'invalid_location'; end if;
    v_stations := p_stations;
  end if;
  select coalesce(sum(a.est_kg), 0) into v_kg
    from public.station_accumulation(p_university) a
   where a.material = p_material and a.location_id = any (v_stations);
  insert into public.pickup_requests (
    university_id, provider_id, station_ids, whole_university, material, est_kg, reason, requested_at,
    ack_due_at, collect_due_at, note
  ) values (
    p_university, p_provider.id, v_stations, p_stations is null, p_material, round(v_kg, 2), p_reason, p_now,
    p_now + make_interval(hours => p_provider.ack_hours),
    p_now + make_interval(hours => p_provider.pickup_hours),
    left(p_note, 500)
  ) returning id into v_id;
  return v_id;
end $$;

-- The station list is checked by new_pickup, the same way as for the hourly requests.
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
  select * into v_provider from public.providers where university_id = v_uni and active order by created_at, id limit 1;
  if v_provider.id is null then raise exception 'no_provider'; end if;
  return public.new_pickup(v_uni, v_provider, p_material, p_station_ids, 'manual', now(), p_note);
end $$;

create or replace function public.operations_tick(p_university uuid, p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uni public.universities;
  v_provider public.providers;
  v_today date := (p_now at time zone 'Asia/Amman')::date;
  v_dow int := extract(isodow from (p_now at time zone 'Asia/Amman'))::int;
  v_created uuid[] := '{}';
  v_reminded uuid[];
  v_escalated uuid[];
  v_missed uuid[];
  v_material text;
  v_stations uuid[];
  v_last timestamptz;
  v_total numeric;
  v_latest public.pickup_requests;
  v_has_stations boolean;
begin
  select * into v_uni from public.universities where id = p_university;
  select * into v_provider from public.providers
   where university_id = p_university and active order by created_at, id limit 1;
  if v_uni.id is null or v_provider.id is null then
    return jsonb_build_object('created', '[]'::jsonb, 'reminded', '[]'::jsonb, 'escalated', '[]'::jsonb, 'missed', '[]'::jsonb);
  end if;
  -- A university-wide request needs at least one active sorting station.
  v_has_stations := exists (select 1 from public.locations
                             where university_id = p_university and kind = 'bin_station' and status = 'active');

  foreach v_material in array array['paper', 'plastic', 'metal'] loop
    continue when public.pickup_open(p_university, v_material);

    -- (0) the latest request for this material was missed: ask again the same way, with the same reason.
    --     University-wide → NULL again. Requests made before whole_university existed count as university-wide
    --     when their reason is routine or threshold, the two rules that always ask for the whole university.
    --     Otherwise → its listed stations that are still sorting stations of this university.
    --     Nothing valid left to ask for → the usual rules (a)-(c) below decide.
    select * into v_latest from public.pickup_requests
     where university_id = p_university and material = v_material and status <> 'cancelled'
     order by requested_at desc, id desc limit 1;
    if v_latest.status = 'missed' then
      if coalesce(v_latest.whole_university, v_latest.reason in ('routine', 'threshold')) then
        if v_has_stations then
          v_created := v_created || public.new_pickup(p_university, v_provider, v_material, null,
                                                      v_latest.reason, p_now, v_latest.note);
          continue;
        end if;
      else
        v_stations := array(select x.s from unnest(v_latest.station_ids) with ordinality as x (s, n)
                             where x.s in (select id from public.locations
                                            where university_id = p_university and kind = 'bin_station')
                             order by x.n);
        if cardinality(v_stations) > 0 then
          v_created := v_created || public.new_pickup(p_university, v_provider, v_material, v_stations,
                                                      v_latest.reason, p_now, v_latest.note);
          continue;
        end if;
      end if;
    end if;

    select max(requested_at) into v_last from public.pickup_requests
     where university_id = p_university and material = v_material and status not in ('cancelled', 'missed');

    -- (a) a "full" report at an active station that sorts this material, filed after the last request
    select array_agg(distinct r.location_id order by r.location_id) into v_stations
      from public.bin_reports r join public.locations l on l.id = r.location_id
     where r.university_id = p_university and r.issue = 'full' and r.status = 'open'
       and l.status = 'active' and l.kind = 'bin_station'
       and (cardinality(l.materials) = 0 or v_material = any (l.materials))
       and r.created_at > coalesce(v_last, '-infinity'::timestamptz) and r.created_at <= p_now;
    if v_stations is not null then
      v_created := v_created || public.new_pickup(p_university, v_provider, v_material, v_stations, 'full_report', p_now);
      continue;
    end if;

    -- (b) the routine weekly pickup day (Amman date), once per day, for the whole university
    if v_has_stations and (v_uni.routine_pickup ->> v_material)::int = v_dow and not exists (
      select 1 from public.pickup_requests
       where university_id = p_university and material = v_material and reason = 'routine'
         and (requested_at at time zone 'Asia/Amman')::date = v_today
    ) then
      v_created := v_created || public.new_pickup(p_university, v_provider, v_material, null, 'routine', p_now);
      continue;
    end if;

    -- (c) estimated kg since the last collection reached the threshold, for the whole university
    select coalesce(sum(a.est_kg), 0) into v_total from public.station_accumulation(p_university) a
     where a.material = v_material;
    if v_has_stations and v_total > 0 and v_total >= coalesce((v_uni.pickup_threshold_kg ->> v_material)::numeric, 15) then
      v_created := v_created || public.new_pickup(p_university, v_provider, v_material, null, 'threshold', p_now);
    end if;
  end loop;

  with r as (
    update public.pickup_requests set reminded_at = p_now
     where university_id = p_university and status = 'requested' and reminded_at is null and p_now > ack_due_at
    returning id
  ) select coalesce(array_agg(id), '{}') into v_reminded from r;

  with r as (
    update public.pickup_requests set escalated_at = p_now
     where university_id = p_university and status = 'requested' and escalated_at is null
       and reminded_at is not null and p_now > reminded_at + interval '24 hours'
    returning id
  ) select coalesce(array_agg(id), '{}') into v_escalated from r;

  with r as (
    update public.pickup_requests set status = 'missed'
     where university_id = p_university and status in ('requested', 'acknowledged') and p_now > collect_due_at
    returning id
  ) select coalesce(array_agg(id), '{}') into v_missed from r;

  return jsonb_build_object('created', to_jsonb(v_created), 'reminded', to_jsonb(v_reminded),
                            'escalated', to_jsonb(v_escalated), 'missed', to_jsonb(v_missed));
end $$;
