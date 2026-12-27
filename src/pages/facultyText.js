// Text of the Faculty page and the QR sheet, in Modern Standard Arabic and English.
const TEXT = {
  ar: {
    kicker: 'كلية الأعمال – جامعة الزيتونة الأردنية',
    title: 'محطات الفرز في الكلية',
    sub: 'تجوّل في الكلية الحقيقية، واختر محطة لترى مكانها.',
    tourTitle: 'جولة افتراضية في كلية الأعمال',
    openTour: 'افتح الجولة في نافذة جديدة',
    proposed: 'مقترحة',
    active: 'فعّالة',
    bins: 'الحاويات: نفايات عامة، ورق وكرتون، بلاستيك، معادن',
    fill: 'الكمية التقديرية منذ آخر استلام',
    kg: (n) => `${n} كغ`,
    material: { paper: 'ورق', plastic: 'بلاستيك', metal: 'معادن' },
    openReports: (n) => `البلاغات المفتوحة: ${n}`,
    qrSheet: 'ورقة رموز QR',
    nfcLink: 'رابط بطاقة NFC',
    back: 'رجوع',
    print: 'اطبع',
    loading: 'جارٍ التحميل…',
    error: 'تعذّر تحميل المحطات. حاول مرة أخرى.',
    scanHere: 'امسح الرمز بكاميرا هاتفك عند رمي الغرض لتحصل على النقاط كاملة.',
    binLines: [
      'نفايات عامة: المناديل، بقايا الطعام، أكياس الشيبس، الأكواب الورقية.',
      'ورق وكرتون: الورق النظيف والجاف والكرتون المطوي.',
      'بلاستيك: العبوات البلاستيكية الفارغة.',
      'معادن: علب المشروبات الفارغة.',
    ],
  },
  en: {
    kicker: 'Faculty of Business – Al-Zaytoonah University of Jordan',
    title: 'Sorting stations in the faculty',
    sub: 'Walk through the real faculty and pick a station to see where it is.',
    tourTitle: 'Virtual tour of the Faculty of Business',
    openTour: 'Open the tour in a new window',
    proposed: 'Proposed',
    active: 'Active',
    bins: 'Bins: general waste, paper and cardboard, plastic, metals',
    fill: 'Estimated amount since the last pickup',
    kg: (n) => `${n} kg`,
    material: { paper: 'Paper', plastic: 'Plastic', metal: 'Metals' },
    openReports: (n) => `Open reports: ${n}`,
    qrSheet: 'QR code sheet',
    nfcLink: 'NFC tag link',
    back: 'Back',
    print: 'Print',
    loading: 'Loading…',
    error: 'The stations could not be loaded. Please try again.',
    scanHere: 'Scan the code with your phone camera when you throw the item away to earn full points.',
    binLines: [
      'General waste: tissues, food scraps, crisp packets, paper cups.',
      'Paper and cardboard: clean, dry paper and flattened cardboard.',
      'Plastic: empty plastic bottles.',
      'Metals: empty drink cans.',
    ],
  },
};

export const FACULTY_TEXT = TEXT;
export function facultyText(lang) {
  return TEXT[lang === 'en' ? 'en' : 'ar'];
}
