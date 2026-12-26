-- Al-Zaytoonah demo tenant for the meeting and the e2e tests: the same six stations as the real tenant,
-- all active, a demo waste company and five weeks of history (sorting, game answers, two campaigns,
-- five pickups, one of them overdue for the live demo).
-- Safe to re-run: it resets this tenant's data and its demo members (users eeeeeeee-…), and keeps
-- staff and company accounts that were invited to it.

set local search_path = public, extensions;

delete from public.station_scans where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from public.game_answers where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from public.campaigns where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from public.pickup_requests where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from public.bin_reports where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from public.recycling_events where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from public.insights where university_id = '00000000-0000-4000-8000-0000000000d1';
delete from auth.users where id::text like 'eeeeeeee-0000-4000-8000-%';

insert into public.universities (
  id, name, country, default_language, bins, sorting_rules, points_per_item, public_demo,
  invite_codes_allowed, station_scans_enabled, pilot_faculty, faculties, routine_pickup
) values (
  '00000000-0000-4000-8000-0000000000d1',
  'جامعة الزيتونة – نسخة العرض', 'JO', 'ar',
  '[
    {"id":"general","label_ar":"نفايات عامة","label_en":"General waste","color":"#6b7280","accepts":["general","organic"]},
    {"id":"paper","label_ar":"ورق وكرتون","label_en":"Paper & cardboard","color":"#16a34a","accepts":["paper"]},
    {"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]},
    {"id":"metal","label_ar":"معادن","label_en":"Metals","color":"#ca8a04","accepts":["metal"]}
  ]'::jsonb,
  'Plastic: clean bottles only; crisp packets and sweet wrappers are general waste. '
  || 'Paper: clean and dry paper and flattened cardboard; greasy boxes, tissues and paper cups are general waste. '
  || 'Metal: empty drink and food cans. Food scraps are general waste. '
  || 'Sorting stations of the Faculty of Business, each with paper, plastic, metal and general waste bins: '
  || 'outside the building: الساحة أمام المدخل، ممر الأقواس (تحت أقواس الواجهة)، الساحة الخلفية، المدخل الخلفي للكافتيريا (خلف المبنى)؛ inside: '
  || 'المدخل الرئيسي (الطابق الأرضي)؛ الكافتيريا (الطابق الأرضي)؛ ممر القاعات – الطابق الأرضي؛ '
  || 'ممر القاعات – الطابق الأول؛ مختبرات الحاسوب (الطابق الأول)؛ مكتبة الكلية (الطابق الأول).',
  10, true, false, true, 'business',
  array['business','science_it','law','arts','nursing','pharmacy','architecture','engineering','applied_medical'],
  '{}'::jsonb
) on conflict (id) do update set
  name = excluded.name, bins = excluded.bins, sorting_rules = excluded.sorting_rules, public_demo = true,
  invite_codes_allowed = false, station_scans_enabled = true, pilot_faculty = 'business',
  faculties = excluded.faculties, routine_pickup = '{}'::jsonb, active = true;

insert into public.providers (id, university_id, name, contact_email, whatsapp, ack_hours, pickup_hours, active)
values ('00000000-0000-4000-8000-0000000d0201', '00000000-0000-4000-8000-0000000000d1',
        'شركة النظافة (تجريبية)', null, null, 24, 72, true)
on conflict (id) do update set name = excluded.name, ack_hours = 24, pickup_hours = 72, active = true;

insert into public.locations (id, university_id, name, kind, faculty, materials, floor, status, qr_token) values
  ('00000000-0000-4000-8000-0000000d0101', '00000000-0000-4000-8000-0000000000d1', 'المدخل الرئيسي', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأرضي', 'active', 'zujdemo-entrance'),
  ('00000000-0000-4000-8000-0000000d0102', '00000000-0000-4000-8000-0000000000d1', 'الكافتيريا', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأرضي', 'active', 'zujdemo-cafeteria'),
  ('00000000-0000-4000-8000-0000000d0103', '00000000-0000-4000-8000-0000000000d1', 'ممر القاعات – الطابق الأرضي', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأرضي', 'active', 'zujdemo-halls-g'),
  ('00000000-0000-4000-8000-0000000d0104', '00000000-0000-4000-8000-0000000000d1', 'ممر القاعات – الطابق الأول', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأول', 'active', 'zujdemo-halls-1'),
  ('00000000-0000-4000-8000-0000000d0105', '00000000-0000-4000-8000-0000000000d1', 'مختبرات الحاسوب', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأول', 'active', 'zujdemo-labs'),
  ('00000000-0000-4000-8000-0000000d0106', '00000000-0000-4000-8000-0000000000d1', 'مكتبة الكلية', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأول', 'active', 'zujdemo-library'),
  ('00000000-0000-4000-8000-0000000d0107', '00000000-0000-4000-8000-0000000000d1', 'الساحة أمام المدخل', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'active', 'zujdemo-plaza'),
  ('00000000-0000-4000-8000-0000000d0108', '00000000-0000-4000-8000-0000000000d1', 'ممر الأقواس', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'active', 'zujdemo-arcade'),
  ('00000000-0000-4000-8000-0000000d0109', '00000000-0000-4000-8000-0000000000d1', 'الساحة الخلفية', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'active', 'zujdemo-back'),
  ('00000000-0000-4000-8000-0000000d0110', '00000000-0000-4000-8000-0000000000d1', 'المدخل الخلفي للكافتيريا', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'active', 'zujdemo-cafe-back')
on conflict (id) do update set name = excluded.name, materials = excluded.materials, floor = excluded.floor,
  status = 'active', qr_token = excluded.qr_token;

-- 30 demo members: 10 from the Faculty of Business, 5 from each of four other faculties.
insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
select ('eeeeeeee-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'authenticated', 'authenticated', true, now(), now()
  from generate_series(1, 30) n;
insert into public.profiles (user_id, university_id, role, faculty, display_name)
select ('eeeeeeee-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '00000000-0000-4000-8000-0000000000d1', 'student',
       case when n <= 10 then 'business' when n <= 15 then 'science_it' when n <= 20 then 'law'
            when n <= 25 then 'engineering' else 'pharmacy' end,
       'طالب ' || n
  from generate_series(1, 30) n;

-- 35 days x 12 students = 420 sorted items, through the real scoring function and station scans.
-- Story: paper coffee cups thrown into the paper bin; the mistake drops after the campaign two weeks ago.
do $$
declare
  ok_items text[][] := array[
    array['عبوة ماء بلاستيكية', 'plastic', 'plastic'],
    array['علبة مشروب معدنية', 'metal', 'metal'],
    array['أوراق محاضرة', 'paper', 'paper'],
    array['كرتونة نظيفة', 'paper', 'paper'],
    array['كيس شيبس', 'general', 'general'],
    array['قشر موز', 'organic', 'general']
  ];
  st uuid[] := array[
    '00000000-0000-4000-8000-0000000d0101', '00000000-0000-4000-8000-0000000d0102', '00000000-0000-4000-8000-0000000d0103',
    '00000000-0000-4000-8000-0000000d0104', '00000000-0000-4000-8000-0000000d0105', '00000000-0000-4000-8000-0000000d0106'
  ]::uuid[];
  d int; u int; i int;
  v_user uuid; v_loc uuid;
  v_item text; v_cat text; v_bin text;
  r jsonb;
begin
  for d in 0..34 loop
    for u in 1..12 loop
      v_user := ('eeeeeeee-0000-4000-8000-0000000000' || lpad(u::text, 2, '0'))::uuid;
      v_loc := st[((d + u) % 6) + 1];
      if (d * 7 + u * 3) % 10 < (case when d >= 14 then 4 when d >= 7 then 3 else 2 end) then
        v_item := 'كوب قهوة ورقي'; v_cat := 'general'; v_bin := 'paper';
      else
        i := ((d * 3 + u * 5) % 6) + 1;
        v_item := ok_items[i][1]; v_cat := ok_items[i][2]; v_bin := ok_items[i][3];
      end if;
      insert into public.station_scans (user_id, university_id, location_id)
      values (v_user, '00000000-0000-4000-8000-0000000000d1', v_loc);
      r := public.log_recycling_event(v_user, v_item, v_cat, v_bin, 1, null, 'photo', md5('zuj-demo-' || d || '-' || u));
      update public.recycling_events set created_at = now() - make_interval(days => d, hours => (u * 2) % 9)
       where id = (r ->> 'event_id')::uuid;
      update public.station_scans set created_at = now() - make_interval(days => d, hours => (u * 2) % 9)
       where user_id = v_user and created_at > now() - interval '1 minute';
    end loop;
  end loop;
end $$;

-- Game: 7 days of daily challenges for all 30 members, plus a baseline and a re-test for the Business students.
do $$
declare
  items text[][] := array[
    array['bottle', 'plastic'], array['chips', 'general'], array['can', 'metal'], array['pizza', 'general'],
    array['paper', 'paper'], array['tissue', 'general'], array['cardboard', 'paper'], array['banana', 'general']
  ];
  d int; u int; k int; i int;
  v_user uuid; v_fac text; v_ok boolean; v_cut int;
begin
  for u in 1..30 loop
    v_user := ('eeeeeeee-0000-4000-8000-0000000000' || lpad(u::text, 2, '0'))::uuid;
    select faculty into v_fac from public.profiles where user_id = v_user;
    v_cut := case v_fac when 'business' then 2 when 'science_it' then 3 when 'engineering' then 3 else 4 end;
    for d in 0..6 loop
      for k in 0..4 loop
        i := ((d + k) % 8) + 1;
        v_ok := ((u * 7 + d * 3 + k) % 10) >= v_cut;
        insert into public.game_answers (user_id, university_id, faculty, item_id, category, chosen_bin, correct, mode, play_date, created_at)
        values (v_user, '00000000-0000-4000-8000-0000000000d1', v_fac, items[i][1], items[i][2],
                case when v_ok then case when items[i][2] in ('plastic','paper','metal') then items[i][2] else 'general' end else 'paper' end,
                v_ok, 'daily', public.amman_date(now() - make_interval(days => d)), now() - make_interval(days => d));
      end loop;
    end loop;
    if v_fac = 'business' then
      for k in 1..8 loop
        insert into public.game_answers (user_id, university_id, faculty, item_id, category, chosen_bin, correct, mode, play_date, created_at)
        values (v_user, '00000000-0000-4000-8000-0000000000d1', v_fac, items[k][1], items[k][2], 'paper',
                ((u + k) % 5) < 3, 'baseline', public.amman_date(now() - interval '25 days'), now() - interval '25 days'),
               (v_user, '00000000-0000-4000-8000-0000000000d1', v_fac, items[k][1], items[k][2], 'paper',
                ((u + k) % 8) < 7, 'retest', public.amman_date(now() - interval '8 days'), now() - interval '8 days');
      end loop;
    end if;
  end loop;
end $$;

insert into public.campaigns (university_id, faculty, focus_category, focus_items, message_ar, message_en,
                              baseline_error_rate, result_error_rate, verdict_ar, week_start, created_at, closed_at)
values
  ('00000000-0000-4000-8000-0000000000d1', 'business', 'general', array['pizza', 'tissue'],
   'هل تعلم أن أكواب القهوة الورقية لا تُعاد تدويرها مع الورق؟ بطانتها البلاستيكية تجعل مكانها حاوية النفايات العامة. شارك في تحدّي هذا الأسبوع في لعبة الفرز.',
   'Did you know paper coffee cups are not recycled with paper? Their plastic lining means they go in general waste. Join this week''s challenge in the sorting game.',
   42, 28, 'انخفض الخطأ في فرز النفايات العامة من ٤٢٪ إلى ٢٨٪.', current_date - 14, now() - interval '14 days', now() - interval '7 days'),
  ('00000000-0000-4000-8000-0000000000d1', 'business', 'paper', array['cardboard', 'paper'],
   'الكرتون النظيف يُطوى ويوضع في حاوية الورق والكرتون، أما الكرتون الملوّث بالطعام فمكانه النفايات العامة. جرّب تحدّي اليوم.',
   'Flatten clean cardboard and put it in the paper bin; cardboard with food on it goes in general waste. Try today''s challenge.',
   31, null, null, current_date, now() - interval '1 day', null);

insert into public.bin_reports (university_id, location_id, issue, note, contamination_pct, created_at)
values ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000d0102', 'contaminated',
        'أكواب قهوة في حاوية الورق', 35, now() - interval '1 day');

insert into public.pickup_requests (university_id, provider_id, station_ids, material, est_kg, reason, status,
  requested_at, ack_due_at, collect_due_at, ack_at, reminded_at, escalated_at, collected_at, weight_kg, message_ar)
select '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000d0201',
       array(select id from public.locations where university_id = '00000000-0000-4000-8000-0000000000d1' order by id),
       x.material, x.est, x.reason, x.status,
       now() - x.req, now() - x.req + interval '24 hours', now() - x.req + interval '72 hours',
       case when x.ack is null then null else now() - x.ack end,
       case when x.rem is null then null else now() - x.rem end,
       case when x.esc is null then null else now() - x.esc end,
       case when x.col is null then null else now() - x.col end,
       x.kg, x.msg
  from (values
    ('paper', 38.5, 'routine', 'collected', interval '30 days', interval '29 days 20 hours', null::interval, null::interval, interval '28 days', 42.0,
     'طلب استلام دوري لحاوية الورق والكرتون في كلية الأعمال.'),
    ('plastic', 15.2, 'full_report', 'collected', interval '20 days', interval '18 days', interval '18 days 23 hours', null, interval '15 days', 18.0,
     'الحاوية ممتلئة في الكافتيريا. يُرجى الاستلام.'),
    ('metal', 4.1, 'threshold', 'collected', interval '12 days', interval '11 days 18 hours', null, null, interval '10 days', 6.0,
     'بلغت كمية المعادن الحدّ المحدد للاستلام.'),
    ('paper', 22.0, 'routine', 'missed', interval '9 days', null, interval '7 days 23 hours', interval '6 days 23 hours', null, null,
     'طلب استلام دوري لحاوية الورق والكرتون.'),
    ('paper', 19.6, 'full_report', 'requested', interval '30 hours', null, null, null, null, null,
     'حاوية الورق ممتلئة عند المدخل الرئيسي. يُرجى تأكيد الطلب وتحديد موعد الاستلام.')
  ) as x(material, est, reason, status, req, ack, rem, esc, col, kg, msg);
