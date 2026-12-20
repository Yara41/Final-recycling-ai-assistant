// Text for the site shell, the Home story and the sorting game, in Modern Standard Arabic and English.
// Arabic copy must stay formal (no dialect): src/lib/__tests__/copy.test.js enforces it.
const COPY = {
  ar: {
    nav: { home: 'الرئيسية', faculty: 'الكلية', agent: 'الوكيل', learn: 'لعبة الفرز' },
    navShort: { learn: 'اللعبة' },
    langSwitch: 'English',
    home: {
      // title: [before, accent, after]
      screens: [
        { kicker: 'وكيل ذكي للاستدامة في كلية الأعمال', title: ['كليتك ', 'تتنفّس', ' مع كل عبوة تُفرز بشكل صحيح'], text: 'امسح رمز المحطة والتقط صورة، ويتولّى الوكيل الذكي الباقي.', cta: ['ابدأ مع الوكيل الذكي'], hint: 'مرّر للأسفل' },
        { kicker: 'امسح والتقط صورة', title: ['صورة واحدة، ', 'والوكيل يعرف', ''], text: 'يحدّد لك الحاوية الصحيحة فوراً.' },
        { kicker: 'تخلّص منها', title: ['في الحاوية الصحيحة، ', '+10', ''], text: 'نقاط كاملة عند المحطة، لك ولكليتك.' },
        { kicker: 'المتابعة', title: ['الحاوية ممتلئة؟ ', 'وصل الطلب', ''], text: 'يطلب الوكيل الاستلام من الشركة المتعاقدة ويتابعها حتى تجمعها.' },
        { kicker: 'للطلبة والموظفين وفريق المرافق ومكتب الاستدامة', title: ['ابدأ ', 'بأول عبوة', ''], cta: ['ادخل الكلية', 'تحدّث مع الوكيل'] },
      ],
      photoAlt: 'واجهة كلية الأعمال في جامعة الزيتونة الأردنية',
      pickupSent: 'تم إرسال طلب الاستلام ✓',
      scan: 'عبوة بلاستيكية ← الحاوية الزرقاء',
      footer: 'EcoWasteAI · وكيل ذكي لإعادة التدوير في الجامعات',
      staffLink: 'دخول فريق الجامعة',
    },
    game: {
      title: 'لعبة الفرز',
      round: (n, total = '٨') => `الجولة ${n} من ${total}`,
      score: 'النتيجة',
      right: 'إجابة صحيحة',
      wrong: (bin) => `الحاوية الصحيحة: ${bin}`,
      endTitle: (n, total = '٨') => `النتيجة ${n} من ${total}`,
      endText: 'اسحب الغرض إلى حاويته، أو اضغط اسم الحاوية.',
      again: 'العب مرة أخرى',
      ask: 'اسأل الوكيل',
      pickTitle: 'اختر طريقة اللعب',
      modes: { daily: 'تحدّي اليوم', practice: 'تدريب', baseline: 'اختبار المستوى', retest: 'إعادة الاختبار' },
      modeHints: {
        daily: 'خمسة أغراض جديدة كل يوم، تُحسب مرة واحدة في ترتيب الكليات.',
        practice: 'الأغراض التي أخطأت فيها تعود أولاً.',
        baseline: 'أغراض ثابتة تقيس مستواك قبل التدريب.',
        retest: 'الأغراض نفسها بعد أسبوعين لتقيس تقدّمك.',
      },
      categories: { general: 'النفايات العامة', paper: 'الورق والكرتون', plastic: 'البلاستيك', metal: 'المعادن', organic: 'بقايا الطعام' },
      weekChallenge: (cat) => `تحدّي الأسبوع: ${cat}`,
      ranking: 'ترتيب الكليات في تحدّي اليوم',
      compare: (a, b) => `مستواك في الاختبار الأول: ${a}٪ · الآن: ${b}٪`,
      changeMode: 'غيّر طريقة اللعب',
      pct: (n) => `${n}٪`,
    },
  },
  en: {
    nav: { home: 'Home', faculty: 'Faculty', agent: 'Agent', learn: 'Sorting game' },
    navShort: { learn: 'Game' },
    langSwitch: 'العربية',
    home: {
      screens: [
        { kicker: 'A smart sustainability agent for the Faculty of Business', title: ['Your faculty ', 'breathes', ' with every item sorted right'], text: 'Scan the station, take a photo. The agent does the rest.', cta: ['Start with the agent'], hint: 'Scroll down' },
        { kicker: 'Scan and snap', title: ['One photo, ', 'and the agent knows', ''], text: 'It tells you the right bin straight away.' },
        { kicker: 'Throw it away', title: ['In the right bin, ', '+10', ''], text: 'Full points at the station, for you and your faculty.' },
        { kicker: 'Follow-up', title: ['Bin full? ', 'Pickup requested', ''], text: 'The agent asks the contracted company for a pickup and follows up until it is collected.' },
        { kicker: 'For students, staff, facilities and the sustainability office', title: ['Start with ', 'your first item', ''], cta: ['Enter the faculty', 'Talk to the agent'] },
      ],
      photoAlt: 'The front of the Faculty of Business at Al-Zaytoonah University of Jordan',
      pickupSent: 'Pickup request sent ✓',
      scan: 'Plastic bottle → blue bin',
      footer: 'EcoWasteAI · a smart recycling agent for universities',
      staffLink: 'University team sign-in',
    },
    game: {
      title: 'Sorting game',
      round: (n, total = '8') => `Round ${n} of ${total}`,
      score: 'Score',
      right: 'Correct',
      wrong: (bin) => `Right bin: ${bin}`,
      endTitle: (n, total = '8') => `You scored ${n} of ${total}`,
      endText: 'Drag the item onto its bin, or tap the bin name.',
      again: 'Play again',
      ask: 'Ask the agent',
      pickTitle: 'Choose how to play',
      modes: { daily: "Today's challenge", practice: 'Practice', baseline: 'Level test', retest: 'Re-test' },
      modeHints: {
        daily: 'Five new items every day, counted once in the faculty ranking.',
        practice: 'Items you got wrong come back first.',
        baseline: 'Fixed items that measure your level before practising.',
        retest: 'The same items two weeks later, to measure your progress.',
      },
      categories: { general: 'General waste', paper: 'Paper and cardboard', plastic: 'Plastic', metal: 'Metals', organic: 'Food scraps' },
      weekChallenge: (cat) => `Challenge of the week: ${cat}`,
      ranking: "Faculty ranking in today's challenge",
      compare: (a, b) => `Your first test: ${a}% · now: ${b}%`,
      changeMode: 'Change how to play',
      pct: (n) => `${n}%`,
    },
  },
};

export function copy(lang) {
  return COPY[lang === 'en' ? 'en' : 'ar'];
}
