-- Al-Zaytoonah pilot: sorting-game answers (daily challenge, practice, baseline and re-test),
-- the faculty ranking, and the awareness agent's weekly campaigns.

set local search_path = public, extensions;

create function public.amman_date(p_at timestamptz default now()) returns date
language sql stable as $$ select (p_at at time zone 'Asia/Amman')::date $$;

create table if not exists public.game_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  university_id uuid not null references public.universities (id) on delete cascade,
  faculty text,
  item_id text not null,
  category text not null,
  chosen_bin text not null,
  correct boolean not null,
  mode text not null check (mode in ('daily', 'practice', 'baseline', 'retest')),
  play_date date not null,
  created_at timestamptz not null default now()
);
create unique index if not exists game_daily_once on public.game_answers (user_id, play_date, item_id) where mode = 'daily';
create index if not exists game_answers_uni_date on public.game_answers (university_id, play_date);
alter table public.game_answers enable row level security;
create policy "read own game answers" on public.game_answers for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.game_answers from anon, authenticated;

create function public.record_game_answer(
  p_item text, p_category text, p_chosen_bin text, p_correct boolean, p_mode text
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_profile public.profiles;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_profile from public.profiles where user_id = auth.uid();
  if not found then raise exception 'no_profile'; end if;
  if p_mode not in ('daily', 'practice', 'baseline', 'retest') then raise exception 'invalid_mode'; end if;
  if coalesce(p_item, '') = '' or coalesce(p_category, '') = '' then raise exception 'invalid_item'; end if;
  insert into public.game_answers (user_id, university_id, faculty, item_id, category, chosen_bin, correct, mode, play_date)
  values (auth.uid(), v_profile.university_id, v_profile.faculty, left(p_item, 60), left(p_category, 30),
          left(coalesce(p_chosen_bin, ''), 30), coalesce(p_correct, false), p_mode, public.amman_date(now()))
  on conflict (user_id, play_date, item_id) where mode = 'daily' do nothing
  returning id into v_id;
  return jsonb_build_object('counted', v_id is not null);
end $$;

create function public.my_game_progress() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  with mine as (select * from public.game_answers where user_id = auth.uid()),
  b as (select min(created_at) at_, round(100.0 * avg(case when correct then 1 else 0 end)) pct from mine where mode = 'baseline'),
  r as (select count(*) n, round(100.0 * avg(case when correct then 1 else 0 end)) pct from mine where mode = 'retest'),
  latest as (select distinct on (item_id) item_id, correct from mine order by item_id, created_at desc)
  select jsonb_build_object(
    'baseline_at', b.at_,
    'baseline_pct', b.pct,
    'retest_due', b.at_ is not null and b.at_ <= now() - interval '14 days' and r.n = 0,
    'retest_pct', case when r.n > 0 then r.pct end,
    'missed_items', coalesce((select jsonb_agg(item_id order by item_id) from latest where not correct), '[]'::jsonb)
  ) from b, r
$$;

create function public.game_ranking(p_university uuid)
returns table (faculty text, players int, accuracy_pct numeric)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_university is distinct from public.my_university() and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
    select g.faculty, count(distinct g.user_id)::int, round(100.0 * avg(case when g.correct then 1 else 0 end))
      from public.game_answers g
     where g.university_id = p_university and g.mode = 'daily' and g.faculty is not null
       and g.play_date >= public.amman_date(now()) - 6
     group by g.faculty
    having count(distinct g.user_id) >= 5
     order by 3 desc, 2 desc;
end $$;

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete cascade,
  faculty text,
  focus_category text not null,
  focus_items text[] not null default '{}',
  message_ar text not null,
  message_en text not null,
  baseline_error_rate numeric,
  result_error_rate numeric,
  verdict_ar text,
  week_start date not null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists campaigns_uni_time on public.campaigns (university_id, created_at desc);
alter table public.campaigns enable row level security;
create policy "officials read campaigns" on public.campaigns
  for select to authenticated using (university_id = public.my_university() and public.my_role() in ('admin', 'facilities'));
revoke insert, update, delete on public.campaigns from anon, authenticated;

-- The focus of the latest campaign, for the game's "challenge of the week".
create function public.current_campaign() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('focus_category', focus_category, 'focus_items', to_jsonb(focus_items))
    from public.campaigns where university_id = public.my_university()
   order by created_at desc limit 1
$$;

-- The faculty's most common sorting mistake in a period: wrong items at the university's active stations
-- plus wrong game answers by students of that faculty. Null when there are fewer than 10 attempts.
create function public.top_mistake(p_university uuid, p_faculty text, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  with attempts as (
    select e.category, e.correct_bin as correct from public.recycling_events e
      join public.locations l on l.id = e.location_id
     where e.university_id = p_university and l.kind = 'bin_station' and l.status = 'active'
       and e.created_at >= p_from and e.created_at < p_to
    union all
    select g.category, g.correct from public.game_answers g
     where g.university_id = p_university and g.faculty = p_faculty
       and g.created_at >= p_from and g.created_at < p_to
  ), total as (select count(*) n from attempts),
  per as (
    select category, count(*) filter (where not correct) wrong, count(*) n from attempts group by category
  )
  select case when (select n from total) < 10 then null else (
    select jsonb_build_object('category', category, 'error_rate', round(100.0 * wrong / n), 'wrong', wrong,
                              'sample', (select n from total))
      from per where wrong > 0 order by wrong desc, category limit 1
  ) end
$$;

create function public.category_error_rate(p_university uuid, p_faculty text, p_category text, p_from timestamptz, p_to timestamptz)
returns numeric
language sql stable security definer set search_path = public, extensions as $$
  with attempts as (
    select e.correct_bin as correct from public.recycling_events e
      join public.locations l on l.id = e.location_id
     where e.university_id = p_university and l.kind = 'bin_station' and l.status = 'active' and e.category = p_category
       and e.created_at >= p_from and e.created_at < p_to
    union all
    select g.correct from public.game_answers g
     where g.university_id = p_university and g.faculty = p_faculty and g.category = p_category
       and g.created_at >= p_from and g.created_at < p_to
  )
  select case when count(*) = 0 then null else round(100.0 * count(*) filter (where not correct) / count(*)) end from attempts
$$;

create function public.save_campaign(
  p_university uuid, p_faculty text, p_category text, p_items text[], p_message_ar text, p_message_en text,
  p_baseline numeric, p_week_start date
) returns uuid
language sql security definer set search_path = public, extensions as $$
  insert into public.campaigns (university_id, faculty, focus_category, focus_items, message_ar, message_en,
                                baseline_error_rate, week_start)
  values (p_university, p_faculty, p_category, coalesce(p_items, '{}'), left(p_message_ar, 1500), left(p_message_en, 1500),
          p_baseline, p_week_start)
  returning id
$$;

create function public.close_campaign(p_campaign uuid, p_result_error_rate numeric, p_verdict_ar text) returns void
language sql security definer set search_path = public, extensions as $$
  update public.campaigns
     set result_error_rate = p_result_error_rate, verdict_ar = left(p_verdict_ar, 500), closed_at = now()
   where id = p_campaign
$$;

revoke execute on function
  public.record_game_answer(text, text, text, boolean, text), public.my_game_progress(), public.game_ranking(uuid),
  public.current_campaign(), public.top_mistake(uuid, text, timestamptz, timestamptz),
  public.category_error_rate(uuid, text, text, timestamptz, timestamptz),
  public.save_campaign(uuid, text, text, text[], text, text, numeric, date), public.close_campaign(uuid, numeric, text)
from public, anon, authenticated;
grant execute on function
  public.record_game_answer(text, text, text, boolean, text), public.my_game_progress(), public.game_ranking(uuid),
  public.current_campaign()
to authenticated, service_role;
grant execute on function
  public.top_mistake(uuid, text, timestamptz, timestamptz),
  public.category_error_rate(uuid, text, text, timestamptz, timestamptz),
  public.save_campaign(uuid, text, text, text[], text, text, numeric, date), public.close_campaign(uuid, numeric, text)
to service_role;
