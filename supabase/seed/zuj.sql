-- Al-Zaytoonah University of Jordan: the real pilot tenant (Faculty of Business).
-- Set up but not live: its six stations are "proposed" until the university places bins, and it has no
-- waste company yet, so the operations agent skips it. Safe to re-run: it never deletes data.
-- Staff join only by email invite (shared invite codes are refused here).

set local search_path = public, extensions;

insert into public.universities (
  id, name, country, default_language, bins, sorting_rules, points_per_item, public_demo,
  invite_codes_allowed, station_scans_enabled, pilot_faculty, faculties
) values (
  '00000000-0000-4000-8000-0000000000a1',
  'جامعة الزيتونة الأردنية', 'JO', 'ar',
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
  || 'ممر القاعات – الطابق الأول؛ مختبرات الحاسوب (الطابق الأول)؛ مكتبة الكلية (الطابق الأول).'
  || ' These are proposed spots; the bins are not in place yet.',
  10, false, false, false, 'business',
  array['business','science_it','law','arts','nursing','pharmacy','architecture','engineering','applied_medical']
) on conflict (id) do nothing;

insert into public.locations (id, university_id, name, kind, faculty, materials, floor, status) values
  ('00000000-0000-4000-8000-0000000a0101', '00000000-0000-4000-8000-0000000000a1', 'المدخل الرئيسي', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأرضي', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0102', '00000000-0000-4000-8000-0000000000a1', 'الكافتيريا', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأرضي', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0103', '00000000-0000-4000-8000-0000000000a1', 'ممر القاعات – الطابق الأرضي', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأرضي', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0104', '00000000-0000-4000-8000-0000000000a1', 'ممر القاعات – الطابق الأول', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأول', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0105', '00000000-0000-4000-8000-0000000000a1', 'مختبرات الحاسوب', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأول', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0106', '00000000-0000-4000-8000-0000000000a1', 'مكتبة الكلية', 'bin_station', 'business', array['paper','plastic','metal'], 'الطابق الأول', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0107', '00000000-0000-4000-8000-0000000000a1', 'الساحة أمام المدخل', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0108', '00000000-0000-4000-8000-0000000000a1', 'ممر الأقواس', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0109', '00000000-0000-4000-8000-0000000000a1', 'الساحة الخلفية', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'proposed'),
  ('00000000-0000-4000-8000-0000000a0110', '00000000-0000-4000-8000-0000000000a1', 'المدخل الخلفي للكافتيريا', 'bin_station', 'business', array['paper','plastic','metal'], 'خارج المبنى', 'proposed')
on conflict (id) do nothing;
