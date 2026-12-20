# دليل تشغيل إيجنت EcoWasteAI — مجاناً

هذا الدليل يشرح كيف تشغّلين النسخة الجديدة (الإيجنت) على مشروع Supabase الحالي
`uwxksbwlzjrjlccbdjtk` بدون دفع أي شيء. نفّذي الخطوات بالترتيب.

> ⚠️ الخطوات 2–4 تغيّر قاعدة البيانات الحقيقية. الموقع الحالي (الشات القديم) يبقى يعمل،
> لأن الجداول الجديدة لا تلمس جدول `documents` إلا بإضافة عمود اختياري واحد.

---

## 0) ما الذي يحتاجه الإيجنت؟

| الخدمة | الاستخدام | التكلفة |
|---|---|---|
| Supabase Free | قاعدة البيانات، الدخول، Edge Functions، pg_cron | مجاني |
| Gemini API (Google AI Studio) | الإيجنت، تصنيف الصور، التحليل الأسبوعي | الخطة المجانية |
| Netlify Free | استضافة الموقع | مجاني (نشر يدوي فقط عند الحاجة) |

---

## 1) فعّلي الدخول المجهول (Anonymous sign-ins)

Supabase Dashboard ← **Authentication** ← **Sign In / Providers** ← فعّلي **Allow anonymous sign-ins** ← Save.

هذا يسمح للطلاب والموظفين بالبدء فوراً بدون حساب.

---

## 2) تأكدي من شكل جدول المعرفة `documents`

في **SQL Editor** شغّلي:

```sql
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'documents';
```

يجب أن ترَي عمودين باسم `content` و `embedding`. إذا كانت الأسماء مختلفة، توقفي وأخبريني قبل الخطوة 3.

---

## 3) طبّقي قاعدة البيانات الجديدة + الجامعة التجريبية

في **SQL Editor**:

شغّلي هذه الملفات **بالترتيب**، كل ملف: انسخي كل محتواه، الصقيه، ثم **Run**:

1. `supabase/migrations/20261031120000_campus_agent.sql` (قاعدة البيانات الأساسية)
2. `supabase/migrations/20261101120000_verified_points.sql` (النقاط فقط للأغراض الموثّقة بصورة)
3. `supabase/migrations/20261102120000_campus_snapshot.sql` (بيانات الحرم الحيّ ثلاثي الأبعاد + إصلاح أمني)
4. `supabase/migrations/20261102130000_resolve_returns_location.sql` (إغلاق البلاغ يزيل علامته من الحرم)
5. `supabase/migrations/20261103120000_snapshot_bins.sql` (حاويات الجامعة وألوانها في ساحة الحرم)
6. `supabase/seed/demo_university.sql` (الجامعة التجريبية، وتُعرض على الصفحة الرئيسية)
7. `supabase/migrations/20261221120000_stations.sql` (محطات الفرز ورموز QR والنقاط الموثّقة عند المحطة)
8. `supabase/migrations/20261221120100_provider_role.sql` (دور الشركة المتعاقدة)
9. `supabase/migrations/20261221120200_staff_accounts.sql` (حسابات الفريق والشركة بدعوة على البريد)
10. `supabase/migrations/20261221120300_pickups.sql` (طلبات الاستلام وقواعد المتابعة وتقرير أداء الشركة)
11. `supabase/migrations/20261221120400_game_campaigns.sql` (إجابات اللعبة وترتيب الكليات والحملات الأسبوعية)
12. `supabase/migrations/20261221120500_operations_cron.sql` (تشغيل وكيل العمليات كل ساعة؛ بعد نشر دالة `operations`)
13. `supabase/migrations/20261221120600_amman_date_search_path.sql` (إصلاح أمني صغير)
14. `supabase/seed/zuj.sql` (جامعة الزيتونة الحقيقية: ست محطات مقترحة، غير مفعّلة بعد)
15. `supabase/seed/zuj_demo.sql` (نسخة العرض من جامعة الزيتونة، ببيانات خمسة أسابيع)

> مشروع EcoWasteAI الحالي طُبّقت عليه كل هذه الملفات مسبقاً؛ هذه الخطوات لمشروع جديد فقط.

الآن عندك جامعة تجريبية اسمها **EcoWaste Demo University** فيها بيانات 3 أسابيع (126 عملية تدوير)
وقصة واضحة للعرض: كلية الهندسة ترمي أكياس الشيبس في حاوية البلاستيك.

أكواد الدعوة التجريبية:

| الكود | الدور |
|---|---|
| `DEMO-FACILITIES` | فريق المرافق |
| `DEMO-ADMIN` | مكتب الاستدامة |

> قبل إشراك جامعة حقيقية، أنشئي أكواداً جديدة واحذفي التجريبية (انظري القسم 9).

---

## 4) سرّ التقرير الأسبوعي (تلقائي)

لا تحتاجين شيئاً هنا: الملف `supabase/migrations/20261031120050_cron_secret.sql` يولّد كلمة سر عشوائية
داخل قاعدة البيانات ويحفظها في Vault المشفّر، والدالة `insights` تتحقق منها عبر قاعدة البيانات.
شغّليه في **SQL Editor** بعد ملف الخطوة 3.

---

## 5) انشري الدوال (Edge Functions)

من Terminal داخل VS Code في مجلد المشروع:

```bash
npx supabase login
```

```bash
npm run supabase:deploy
```

هذا ينشر 4 دوال: `chat` و `classify` (القديمة) و `agent` و `insights` (الجديدة).
دالة `insights` تُنشر بدون تحقق JWT لأنها تتحقق من سرّ Vault عبر قاعدة البيانات (مضبوط في `supabase/config.toml`).

---

## 6) فعّلي التقرير الأسبوعي التلقائي

في **SQL Editor** انسخي محتوى `supabase/migrations/20261031120100_weekly_insights_cron.sql` والصقيه و **Run**.
من الآن، كل يوم اثنين الساعة 06:17 (UTC) يحلّل الإيجنت بيانات كل جامعة ويكتب تقريراً بثلاث توصيات.

لتجربته فوراً بدل انتظار الاثنين:

```sql
select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name = 'insights_url'),
  headers := jsonb_build_object('Content-Type', 'application/json',
    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
  body := '{}'::jsonb
);
```

بعد دقيقة: `select report from insights order by created_at desc limit 1;`

---

## 7) شغّلي الموقع على جهازك (بدون أي كريدت)

أنشئي ملف `.env.local` في جذر المشروع (لا يُرفع إلى GitHub):

```
VITE_SUPABASE_URL=https://uwxksbwlzjrjlccbdjtk.supabase.co
VITE_SUPABASE_ANON_KEY=<legacy anon key من Project Settings → API Keys → Legacy API keys>
```

ثم:

```bash
npm install
```

```bash
npm run dev
```

افتحي `http://localhost:5173` ← **اسأل الوكيل** ← اختاري الجامعة التجريبية والدور ← جرّبي:
«رميت عبوة ماء في حاوية البلاستيك»، أو أرسلي صورة، أو «وين أرمي البطاريات؟».

---

## 8) حسابات فريق الجامعة (المرافق ومكتب الاستدامة)

1. Dashboard ← **Authentication** ← **Users** ← **Add user** ← بريد + كلمة سر ← فعّلي **Auto Confirm User**.
2. في الموقع: **اسأل الوكيل** ← «أنا من فريق المرافق أو مكتب الاستدامة» ← دخول بالبريد وكلمة السر.
3. أدخلي كود الدعوة (`DEMO-ADMIN` أو `DEMO-FACILITIES`).

مكتب الاستدامة يرى تبويب **لوحة الجامعة**، والمرافق يرون **البلاغات**.

---

## 9) إضافة جامعة حقيقية

```sql
-- 1) الجامعة (عدّلي الحاويات والقواعد حسب الجامعة)
insert into universities (name, country, default_language, bins, sorting_rules)
values ('اسم الجامعة', 'JO', 'ar',
  '[{"id":"general","label_ar":"نفايات عامة","label_en":"General waste","color":"#6b7280","accepts":["general","organic"]},
    {"id":"plastic","label_ar":"بلاستيك","label_en":"Plastic","color":"#2563eb","accepts":["plastic"]},
    {"id":"paper","label_ar":"ورق وكرتون","label_en":"Paper & cardboard","color":"#16a34a","accepts":["paper"]},
    {"id":"metal","label_ar":"معادن","label_en":"Metals","color":"#ca8a04","accepts":["metal"]},
    {"id":"drop_off","label_ar":"نقطة تسليم خاصة","label_en":"Special drop-off point","color":"#dc2626","accepts":["glass","hazardous"]}]',
  'قواعد الفرز الخاصة بالجامعة هنا')
returning id;

-- 2) أماكن الحاويات ونقاط التسليم (كرري لكل مكان)
insert into locations (university_id, name, kind, faculty, materials)
values ('<id من الخطوة 1>', 'كافتيريا كلية الهندسة', 'bin_station', 'الهندسة', '{general,plastic,paper,metal}');

-- 3) كود دعوة لمكتب الاستدامة (غيّري الكود!)
insert into role_invites (university_id, role, code_hash, uses_left)
values ('<id>', 'admin', encode(extensions.digest('كود-سري-جديد', 'sha256'), 'hex'), 3);
```

> الكود يُكتب بأحرف كبيرة عند المقارنة: إذا كان الكود إنجليزياً اكتبيه بأحرف كبيرة داخل `digest(...)`.

لإيقاف الأكواد التجريبية: `delete from role_invites where university_id = '00000000-0000-4000-8000-000000000001';`

---

## 10) النشر على Netlify بدون صرف كريدت

1. Netlify ← الموقع ← **Project configuration** ← **Build & deploy** ← **Continuous deployment** ← **Stop builds**.
   الآن الـ push إلى GitHub لا يبني ولا يصرف كريدت.
2. عند الحاجة فقط (مثلاً قبل التحكيم) انشري يدوياً:

```bash
npm install -g netlify-cli
```

```bash
netlify login
```

```bash
netlify link
```

```bash
npm run build
```

```bash
netlify deploy --prod --dir=dist
```

كل نشر production يصرف كريدت، فانشري مرة واحدة عند اكتمال مرحلة. راقبي **Usage** في Netlify.

---

## 11) قبل التحكيم مباشرة ✅

- مشروع Supabase المجاني **يتوقف تلقائياً بعد أسبوع بدون استخدام**. افتحي الموقع واستخدميه قبل العرض بيوم، وتأكدي أن الحالة **Active** في الـ Dashboard.
- حدود Gemini المجانية: الإيجنت يستخدم 4 خطوات كحد أقصى لكل رسالة، و 30 رسالة لكل مستخدم كل 10 دقائق. إذا ظهرت رسالة «الخدمة مشغولة» انتظري دقيقة.
- أرقام الكربون **تقديرية** (معاملات تقريبية من US EPA WARM مخزّنة في جدول `impact_factors`). راجعيها قبل نشر أرقام رسمية وقولي «تقديري» في العرض.

---

## 12) الاختبارات (للتأكد أن كل شيء سليم)

```bash
npm run test:sql
```

```bash
npm run test:functions
```

```bash
npm run test:web
```

اختبارات المتصفح تحتاج بناء الموقع أولاً (مع ملف `.env.local`)، ومكتبة Playwright مع متصفح Chromium على جهازك
(مرة واحدة: `npm install --no-save playwright` ثم `npx playwright install chromium`):

```bash
npm run build && npm run test:e2e
```

---

## 13) الحرم الحيّ

- الموقع كله يقوم على حرم جامعي ثلاثي الأبعاد من الحجر بأقواس وأشجار سرو وزيتون. المباني تحمل كليات الجامعة الأكثر نشاطاً، والحاويات في الساحة هي حاويات الجامعة نفسها بألوانها.
- **الوقت حسب ساعة الزائر:** فجر ونهار وغروب وليل، وتتغيّر ألوان الصفحة معه. زر الشمس/القمر في الأعلى يبدّل الوقت يدوياً (مفيد أمام لجنة التحكيم)، ويمكن تثبيته في الرابط بـ `?sky=night` (أو `day` أو `sunset` أو `dawn`).
- **الصفحة الرئيسية:** خمس شاشات، كل شاشة فكرة واحدة، والكاميرا تتحرك مع التمرير.
- **صفحة الوكيل:** كل غرض يُسجَّل يطير إلى حاويته مع «+10»، وكل بلاغ يحرّك الكاميرا إلى الحاوية الممتلئة. زر «أسبوعك على الحرم» في صفحة «أثري».
- **لعبة الفرز:** ثماني جولات بصور حقيقية أمام حاويات الساحة.
- **اللغة:** كل نصوص الموقع بالعربية الفصحى، والوكيل يرد بالفصحى دائماً. اختبار تلقائي (`src/lib/__tests__/copy.test.js`) يرفض أي كلمة عامية.
- **الأجهزة الضعيفة** أو التي فعّلت «تقليل الحركة» ترى صورة ثابتة للحرم بحسب الوقت (`public/campus/`). لإعادة توليد الصور بعد تعديل المشهد: `npm run build` ثم `node scripts/render-stills.mjs`. ولفرض ثلاثي الأبعاد أمام لجنة التحكيم أضيفي `?3d=1` إلى الرابط.
- مكتبة three.js تُحمَّل فقط عند الحاجة، فالتحميل الأول للموقع خفيف (حوالي 190 كيلوبايت مضغوط).

---

## 14) تجربة كلية الأعمال – جامعة الزيتونة الأردنية

كل ما في هذا القسم مطبّق على المشروع الحالي، **عدا الخطوة (أ)** التي تُنفَّذ من لوحة Supabase.

### (أ) خطوة واحدة في لوحة Supabase: رمز الدخول بالبريد

يدخل فريق الجامعة والشركة برمز من ستة أرقام يصل إلى البريد. حتى يظهر الرمز في الرسالة:

1. افتحي **Authentication ← Emails ← Templates**.
2. في قالب **Magic Link** وقالب **Confirm signup**، ضعي في نص الرسالة السطر التالي (يمكن حذف الرابط):

   ```
   رمز الدخول إلى EcoWasteAI: {{ .Token }}
   ```
3. احفظي القالبين.

> خدمة البريد المجانية في Supabase ترسل عدداً قليلاً من الرسائل في الساعة. قبل الاجتماع ادخلي على الهاتفين مسبقاً (هاتف المسؤولة وهاتف الشركة)، فالدخول يبقى محفوظاً.

### (ب) الروابط

- **دخول فريق الجامعة والشركة:** أضيفي `?staff` إلى رابط الموقع، أو اضغطي «دخول فريق الجامعة» أسفل الصفحة الرئيسية.
- **صفحة الكلية:** من شريط التنقل «الكلية»: الجولة الافتراضية الحقيقية للكلية ومحطات الفرز.
- **رمز محطة:** `<رابط الموقع>/?s=<رمز المحطة>`. في نسخة العرض الرموز ثابتة، مثل `?s=zujdemo-entrance` للمدخل الرئيسي.

### (ج) أول مسؤول في نسخة العرض أو في الجامعة الحقيقية

بعد أن تدخلي مرة واحدة من صفحة `?staff` ببريدك (سيظهر «لا توجد دعوة لهذا البريد الإلكتروني»)، شغّلي في **SQL Editor**
(ضعي بريدك بدل `you@example.com`؛ والمعرّف `...0000000000d1` لنسخة العرض أو `...0000000000a1` للجامعة الحقيقية):

```sql
insert into public.profiles (user_id, university_id, role)
select id, '00000000-0000-4000-8000-0000000000d1', 'admin' from auth.users where email = 'you@example.com'
on conflict (user_id) do update set university_id = excluded.university_id, role = 'admin', provider_id = null;
```

بعدها يدعو المسؤول بقية الفريق والشركة من تبويب **«الفريق»** في صفحة الإدارة، بالبريد فقط.

### (د) قبل الاجتماع: إعادة ضبط نسخة العرض

وكيل العمليات يعمل كل ساعة، فتتغيّر حالة الطلبات التجريبية مع الأيام (تذكير، ثم رفع إلى المرافق، ثم «فائت»).
قبل الاجتماع بيوم شغّلي `supabase/seed/zuj_demo.sql` كاملاً في **SQL Editor**: يعيد البيانات التجريبية ويُبقي حسابات الفريق والشركة.

### (هـ) عندما توافق الجامعة على التجربة

- روابط أماكن المحطات في الجولة (من زر المشاركة داخل الجولة):

  ```sql
  update public.locations set tour_url = '<رابط المكان>' where id = '00000000-0000-4000-8000-0000000a0101';
  ```
- عندما توضع الحاويات فعلاً، فعّلي المحطة:

  ```sql
  update public.locations set status = 'active' where id = '00000000-0000-4000-8000-0000000a0101';
  ```
- أضيفي الشركة المتعاقدة من تبويب «الفريق» ← «أضف شركة»، ثم ادعي بريدها. لا يعمل وكيل العمليات على جامعة لا شركة فيها.
- اطبعي ورقة رموز QR من صفحة «الكلية» أو من تبويب «المحطات».

### (و) ما يعمل وحده

- **وكيل العمليات** كل ساعة: يفتح طلب استلام عند بلاغ «حاوية ممتلئة» أو في يوم الاستلام الدوري أو عند بلوغ الكمية، يذكّر الشركة بعد مهلة التأكيد، ثم يرفع الأمر إلى المرافق بعد 24 ساعة، ويسجّل الطلب فائتاً إذا انقضى موعد الجمع.
- **وكيل التوعية** كل أسبوع (مع التقرير الأسبوعي): يغلق حملة الأسبوع الماضي بنتيجة مقاسة، ويطلق حملة جديدة لأكثر خطأ في كلية الأعمال، وتظهر في اللعبة «تحدّي الأسبوع».
