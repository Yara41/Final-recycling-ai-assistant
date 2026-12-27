-- Al-Zaytoonah pilot: pickup requests to the waste company and the operations rules.
-- The rules are deterministic and live here, so they are testable; the `operations` Edge Function
-- runs operations_tick every hour and only writes the messages.

set local search_path = public, extensions;

alter table public.universities
  add column if not exists pickup_threshold_kg jsonb not null default '{"paper": 15, "plastic": 15, "metal": 15}'::jsonb,
  add column if not exists routine_pickup jsonb not null default '{}'::jsonb;

create table if not exists public.pickup_requests (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete cascade,
  provider_id uuid not null references public.providers (id) on delete cascade,
  station_ids uuid[] not null default '{}',
  material text not null check (material in ('paper', 'plastic', 'metal')),
  est_kg numeric not null default 0,
  reason text not null check (reason in ('full_report', 'routine', 'threshold', 'manual')),
  status text not null default 'requested' check (status in ('requested', 'acknowledged', 'collected', 'missed', 'cancelled')),
  requested_at timestamptz not null default now(),
  ack_due_at timestamptz not null,
  collect_due_at timestamptz not null,
  ack_at timestamptz,
  reminded_at timestamptz,
  escalated_at timestamptz,
  collected_at timestamptz,
  weight_kg numeric check (weight_kg > 0 and weight_kg <= 5000),
  message_ar text,
  note text
);
create unique index if not exists pickup_one_open_per_material on public.pickup_requests (university_id, material)
  where status in ('requested', 'acknowledged');
create index if not exists pickup_requests_uni_time on public.pickup_requests (university_id, requested_at desc);

alter table public.pickup_requests enable row level security;
create policy "pickups: officials of the university, or the company it was sent to" on public.pickup_requests
  for select to authenticated using (
    (university_id = public.my_university() and public.my_role() in ('admin', 'facilities'))
    or provider_id = public.my_provider()
  );
revoke insert, update, delete on public.pickup_requests from anon, authenticated;

-- Stations a company may see: those its own requests point to.
create policy "locations of my company's requests" on public.locations
  for select to authenticated using (
    public.my_role() = 'provider' and id in (
      select unnest(station_ids) from public.pickup_requests where provider_id = public.my_provider()
    )
  );

create function public.is_official_of(p_university uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(auth.role(), '') = 'service_role'
      or (p_university = public.my_university() and public.my_role() in ('admin', 'facilities'))
$$;

-- Estimated kg of correctly sorted items per station and material since that material's last collection
-- that included the station.
create function public.station_accumulation(p_university uuid)
returns table (location_id uuid, material text, est_kg numeric)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.is_official_of(p_university) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
    select l.id, m.material, coalesce((
      select sum(e.est_kg) from public.recycling_events e
       where e.location_id = l.id and e.category = m.material and e.correct_bin
         and e.created_at > coalesce((
           select max(p.collected_at) from public.pickup_requests p
            where p.university_id = p_university and p.material = m.material
              and p.status = 'collected' and l.id = any (p.station_ids)
         ), '-infinity'::timestamptz)
    ), 0)::numeric
      from public.locations l
     cross join (values ('paper'), ('plastic'), ('metal')) m (material)
     where l.university_id = p_university and l.kind = 'bin_station' and l.status = 'active';
end $$;

create function public.pickup_open(p_university uuid, p_material text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.pickup_requests
                  where university_id = p_university and material = p_material
                    and status in ('requested', 'acknowledged'))
$$;

create function public.new_pickup(
  p_university uuid, p_provider public.providers, p_material text, p_stations uuid[],
  p_reason text, p_now timestamptz, p_note text default null
) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_kg numeric;
  v_id uuid;
begin
  select coalesce(sum(a.est_kg), 0) into v_kg
    from public.station_accumulation(p_university) a
   where a.material = p_material and (p_stations is null or a.location_id = any (p_stations));
  insert into public.pickup_requests (
    university_id, provider_id, station_ids, material, est_kg, reason, requested_at, ack_due_at, collect_due_at, note
  ) values (
    p_university, p_provider.id,
    coalesce(p_stations, array(select id from public.locations
                                where university_id = p_university and kind = 'bin_station' and status = 'active'
                                order by name)),
    p_material, round(v_kg, 2), p_reason, p_now,
    p_now + make_interval(hours => p_provider.ack_hours),
    p_now + make_interval(hours => p_provider.pickup_hours),
    left(p_note, 500)
  ) returning id into v_id;
  return v_id;
end $$;

-- One hourly pass of the operations rules for one university. Idempotent for a given p_now.
create function public.operations_tick(p_university uuid, p_now timestamptz default now()) returns jsonb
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
begin
  select * into v_uni from public.universities where id = p_university;
  select * into v_provider from public.providers
   where university_id = p_university and active order by created_at, id limit 1;
  if v_uni.id is null or v_provider.id is null then
    return jsonb_build_object('created', '[]'::jsonb, 'reminded', '[]'::jsonb, 'escalated', '[]'::jsonb, 'missed', '[]'::jsonb);
  end if;

  foreach v_material in array array['paper', 'plastic', 'metal'] loop
    continue when public.pickup_open(p_university, v_material);
    select max(requested_at) into v_last from public.pickup_requests
     where university_id = p_university and material = v_material and status <> 'cancelled';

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

    -- (b) the routine weekly pickup day (Amman date), once per day
    if (v_uni.routine_pickup ->> v_material)::int = v_dow and not exists (
      select 1 from public.pickup_requests
       where university_id = p_university and material = v_material and reason = 'routine'
         and (requested_at at time zone 'Asia/Amman')::date = v_today
    ) then
      v_created := v_created || public.new_pickup(p_university, v_provider, v_material, null, 'routine', p_now);
      continue;
    end if;

    -- (c) estimated kg since the last collection reached the threshold
    select coalesce(sum(a.est_kg), 0) into v_total from public.station_accumulation(p_university) a
     where a.material = v_material;
    if v_total > 0 and v_total >= coalesce((v_uni.pickup_threshold_kg ->> v_material)::numeric, 15) then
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

-- Officials ask for a pickup by hand.
create function public.request_pickup(p_material text, p_station_ids uuid[], p_note text) returns uuid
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
    select 1 from unnest(p_station_ids) s where s not in (select id from public.locations where university_id = v_uni)
  ) then raise exception 'invalid_location'; end if;
  select * into v_provider from public.providers where university_id = v_uni and active order by created_at, id limit 1;
  if v_provider.id is null then raise exception 'no_provider'; end if;
  return public.new_pickup(v_uni, v_provider, p_material, p_station_ids, 'manual', now(), p_note);
end $$;

create function public.provider_acknowledge(p_request uuid) returns public.pickup_requests
language plpgsql security definer set search_path = public, extensions as $$
declare v_row public.pickup_requests;
begin
  select * into v_row from public.pickup_requests where id = p_request for update;
  if v_row.id is null or v_row.provider_id is distinct from public.my_provider() or public.my_provider() is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_row.status <> 'requested' then raise exception 'invalid_state'; end if;
  update public.pickup_requests set status = 'acknowledged', ack_at = now() where id = p_request returning * into v_row;
  return v_row;
end $$;

create function public.provider_collect(p_request uuid, p_weight_kg numeric) returns public.pickup_requests
language plpgsql security definer set search_path = public, extensions as $$
declare v_row public.pickup_requests;
begin
  select * into v_row from public.pickup_requests where id = p_request for update;
  if v_row.id is null or v_row.provider_id is distinct from public.my_provider() or public.my_provider() is null then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  if v_row.status not in ('requested', 'acknowledged') then raise exception 'invalid_state'; end if;
  if p_weight_kg is null or p_weight_kg <= 0 or p_weight_kg > 5000 then raise exception 'invalid_weight'; end if;
  update public.pickup_requests
     set status = 'collected', collected_at = now(), ack_at = coalesce(ack_at, now()), weight_kg = round(p_weight_kg, 1)
   where id = p_request returning * into v_row;
  -- The bins were emptied: close the open "full" reports at those stations.
  update public.bin_reports
     set status = 'resolved', resolved_at = now(), resolved_note = 'collected by the company'
   where university_id = v_row.university_id and issue = 'full' and status = 'open'
     and location_id = any (v_row.station_ids);
  return v_row;
end $$;

create function public.set_pickup_message(p_request uuid, p_message text) returns void
language sql security definer set search_path = public, extensions as $$
  update public.pickup_requests set message_ar = left(p_message, 2000) where id = p_request
$$;

-- The company's performance over a period (requests by requested_at).
create function public.provider_report(p_university uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare v jsonb;
begin
  if not public.is_official_of(p_university) then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  with r as (
    select * from public.pickup_requests
     where university_id = p_university and status <> 'cancelled'
       and requested_at >= p_from and requested_at < p_to
  ), done as (
    select count(*) filter (where status = 'collected' and collected_at <= collect_due_at) on_time,
           count(*) filter (where status in ('collected', 'missed')) closed
      from r
  ), ev as (
    select count(*) n, count(*) filter (where correct_bin) ok from public.recycling_events
     where university_id = p_university and created_at >= p_from and created_at < p_to
  )
  select jsonb_build_object(
    'sent', (select count(*) from r),
    'acknowledged', (select count(*) from r where ack_at is not null),
    'median_ack_hours', (select round((percentile_cont(0.5) within group (
                           order by extract(epoch from (ack_at - requested_at)) / 3600))::numeric, 1)
                           from r where ack_at is not null),
    'on_time_pct', (select case when closed = 0 then null else round(100.0 * on_time / closed) end from done),
    'missed', (select count(*) from r where status = 'missed'),
    'open', (select count(*) from r where status in ('requested', 'acknowledged')),
    'escalated', (select count(*) from r where escalated_at is not null),
    'kg_by_material', jsonb_build_object(
      'paper', (select coalesce(sum(weight_kg), 0) from r where material = 'paper' and status = 'collected'),
      'plastic', (select coalesce(sum(weight_kg), 0) from r where material = 'plastic' and status = 'collected'),
      'metal', (select coalesce(sum(weight_kg), 0) from r where material = 'metal' and status = 'collected')),
    'sorting_accuracy_pct', (select case when n = 0 then null else round(100.0 * ok / n) end from ev)
  ) into v;
  return v;
end $$;

revoke execute on function
  public.is_official_of(uuid), public.station_accumulation(uuid), public.pickup_open(uuid, text),
  public.new_pickup(uuid, public.providers, text, uuid[], text, timestamptz, text),
  public.operations_tick(uuid, timestamptz), public.request_pickup(text, uuid[], text),
  public.provider_acknowledge(uuid), public.provider_collect(uuid, numeric),
  public.set_pickup_message(uuid, text), public.provider_report(uuid, timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function
  public.pickup_open(uuid, text), public.new_pickup(uuid, public.providers, text, uuid[], text, timestamptz, text),
  public.operations_tick(uuid, timestamptz), public.set_pickup_message(uuid, text)
to service_role;
grant execute on function
  public.is_official_of(uuid), public.station_accumulation(uuid), public.request_pickup(text, uuid[], text),
  public.provider_acknowledge(uuid), public.provider_collect(uuid, numeric),
  public.provider_report(uuid, timestamptz, timestamptz)
to authenticated, service_role;
