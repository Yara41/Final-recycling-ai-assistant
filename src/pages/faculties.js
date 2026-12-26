// Faculties of Al-Zaytoonah University of Jordan (from zuj.edu.jo). The ids are stored in profiles.faculty
// and listed in universities.faculties by supabase/seed/zuj.sql and zuj_demo.sql.
export const ZUJ_FACULTIES = [
  { id: 'business', ar: 'كلية الأعمال', en: 'Faculty of Business' },
  { id: 'science_it', ar: 'كلية العلوم وتكنولوجيا المعلومات', en: 'Faculty of Science and Information Technology' },
  { id: 'law', ar: 'كلية الحقوق', en: 'Faculty of Law' },
  { id: 'arts', ar: 'كلية الآداب', en: 'Faculty of Arts' },
  { id: 'nursing', ar: 'كلية التمريض', en: 'Faculty of Nursing' },
  { id: 'pharmacy', ar: 'كلية الصيدلة', en: 'Faculty of Pharmacy' },
  { id: 'architecture', ar: 'كلية العمارة والتصميم', en: 'Faculty of Architecture and Design' },
  { id: 'engineering', ar: 'كلية الهندسة والتكنولوجيا', en: 'Faculty of Engineering and Technology' },
  { id: 'applied_medical', ar: 'كلية العلوم الطبية التطبيقية', en: 'Faculty of Applied Medical Sciences' },
];

// Display name of a faculty id; unknown values (free text at other universities) are shown as they are.
export function facultyName(id, lang = 'ar') {
  const f = ZUJ_FACULTIES.find((x) => x.id === id);
  return f ? f[lang === 'en' ? 'en' : 'ar'] : id ?? '';
}
