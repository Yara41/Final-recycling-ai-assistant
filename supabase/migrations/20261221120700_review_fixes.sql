-- Al-Zaytoonah pilot: fixes from the final review.
--   1. Station QR tokens are no longer readable from the locations table (column grants).
--   2. A company (provider) account is not a member of the university's community: my_university() is null
--      for it, so community data (stations, snapshot, rankings) stays hidden; it keeps its own requests.
--   3. A missed pickup is requested again on the next run, with the same reason and stations.
--   4. Game answers are checked on the server: known items only, correctness from the item's bin, at most
--      five counted daily answers per Amman day.
--   5. The level test and its re-test count only the first answer to each item.
--   6. Escalation and missed notes go to officials only; the company keeps its own request message.
--   7. A staff invite is taken only by a confirmed email address.

set local search_path = public, extensions;

-- 1. Tokens only through station_qr_tokens (officials) and record_station_scan.
revoke select on public.locations from anon, authenticated;
grant select (id, university_id, name, kind, faculty, materials, lat, lng, floor, tour_url, status, photo)
  on public.locations to authenticated;

-- 2. The company sees its own requests, not the campus.
create or replace function public.my_university() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select university_id from public.profiles where user_id = auth.uid() and role <> 'provider'
$$;

-- 3. "Last request" for full reports ignores missed ones, and a missed request is requested again.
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
begin
  select * into v_uni from public.universities where id = p_university;
  select * into v_provider from public.providers
   where university_id = p_university and active order by created_at, id limit 1;
  if v_uni.id is null or v_provider.id is null then
    return jsonb_build_object('created', '[]'::jsonb, 'reminded', '[]'::jsonb, 'escalated', '[]'::jsonb, 'missed', '[]'::jsonb);
  end if;

  foreach v_material in array array['paper', 'plastic', 'metal'] loop
    continue when public.pickup_open(p_university, v_material);

    -- (0) the latest request for this material was missed: ask again, same reason and stations
    select * into v_latest from public.pickup_requests
     where university_id = p_university and material = v_material and status <> 'cancelled'
     order by requested_at desc, id desc limit 1;
    if v_latest.status = 'missed' then
      v_created := v_created || public.new_pickup(p_university, v_provider, v_material,
                                                  nullif(v_latest.station_ids, '{}'), v_latest.reason, p_now, v_latest.note);
      continue;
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

-- 4. The game's item bank on the server (kept equal to src/pages/game/items.js by a test).
create table if not exists public.game_items (
  id text primary key,
  bin text not null,
  category text not null
);
insert into public.game_items (id, bin, category) values
  ('bottle', 'plastic', 'plastic'), ('chips', 'general', 'general'), ('can', 'metal', 'metal'),
  ('pizza', 'general', 'general'), ('paper', 'paper', 'paper'), ('tissue', 'general', 'general'),
  ('cardboard', 'paper', 'paper'), ('banana', 'general', 'general')
on conflict (id) do update set bin = excluded.bin, category = excluded.category;
alter table public.game_items enable row level security;
create policy "game items are public" on public.game_items for select using (true);
revoke insert, update, delete on public.game_items from anon, authenticated;

-- 5. One counted answer per item in the level test and in its re-test.
create unique index if not exists game_level_once on public.game_answers (user_id, mode, item_id)
  where mode in ('baseline', 'retest');

-- p_category and p_correct are kept for older clients and ignored: the server decides both.
create or replace function public.record_game_answer(
  p_item text, p_category text, p_chosen_bin text, p_correct boolean, p_mode text
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_profile public.profiles;
  v_item public.game_items;
  v_today date := public.amman_date(now());
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_profile from public.profiles where user_id = auth.uid() and role <> 'provider';
  if not found then raise exception 'no_profile'; end if;
  if p_mode not in ('daily', 'practice', 'baseline', 'retest') then raise exception 'invalid_mode'; end if;
  select * into v_item from public.game_items where id = p_item;
  if not found then raise exception 'invalid_item'; end if;
  if p_mode = 'daily' and (select count(*) from public.game_answers
                            where user_id = auth.uid() and mode = 'daily' and play_date = v_today) >= 5 then
    return jsonb_build_object('counted', false);
  end if;
  insert into public.game_answers (user_id, university_id, faculty, item_id, category, chosen_bin, correct, mode, play_date)
  values (auth.uid(), v_profile.university_id, v_profile.faculty, v_item.id, v_item.category,
          left(coalesce(p_chosen_bin, ''), 30), coalesce(p_chosen_bin, '') = v_item.bin, p_mode, v_today)
  on conflict do nothing
  returning id into v_id;
  return jsonb_build_object('counted', v_id is not null);
end $$;

-- 6. Notes for officials, kept apart from the message the company reads.
create table if not exists public.pickup_notes (
  id uuid primary key default gen_random_uuid(),
  pickup_id uuid not null references public.pickup_requests (id) on delete cascade,
  kind text not null check (kind in ('escalated', 'missed')),
  message_ar text not null,
  created_at timestamptz not null default now()
);
create index if not exists pickup_notes_pickup on public.pickup_notes (pickup_id, created_at desc);
alter table public.pickup_notes enable row level security;
create policy "pickup notes: officials of the university" on public.pickup_notes
  for select to authenticated using (exists (
    select 1 from public.pickup_requests p
     where p.id = pickup_id and p.university_id = public.my_university() and public.my_role() in ('admin', 'facilities')
  ));
revoke insert, update, delete on public.pickup_notes from anon, authenticated;

drop function if exists public.set_pickup_message(uuid, text);
create function public.set_pickup_message(p_request uuid, p_message text, p_kind text default 'created') returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_kind in ('escalated', 'missed') then
    insert into public.pickup_notes (pickup_id, kind, message_ar) values (p_request, p_kind, left(p_message, 2000));
  else
    update public.pickup_requests set message_ar = left(p_message, 2000) where id = p_request;
  end if;
end $$;
revoke execute on function public.set_pickup_message(uuid, text, text) from public, anon, authenticated;
grant execute on function public.set_pickup_message(uuid, text, text) to service_role;

-- 7. Only a confirmed email takes a staff invite.
create or replace function public.redeem_staff_invite() returns public.profiles
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users;
  v_invite public.role_invites;
  v_result public.profiles;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_user from auth.users where id = v_uid;
  if coalesce(v_user.is_anonymous, false) or coalesce(v_user.email, '') = '' or v_user.email_confirmed_at is null then
    raise exception 'invalid_invite';
  end if;
  select * into v_invite from public.role_invites
   where email = lower(trim(v_user.email)) and redeemed_at is null and uses_left > 0
     and (expires_at is null or expires_at > now())
   order by created_at desc limit 1
   for update;
  if not found then raise exception 'invalid_invite'; end if;
  update public.role_invites set uses_left = 0, redeemed_at = now() where id = v_invite.id;
  insert into public.profiles (user_id, university_id, role, provider_id)
  values (v_uid, v_invite.university_id, v_invite.role, v_invite.provider_id)
  on conflict (user_id) do update
    set university_id = excluded.university_id, role = excluded.role, provider_id = excluded.provider_id
  returning * into v_result;
  return v_result;
end $$;
