// The sorting game's item bank. Each item has a real photo in public/items/<id>.webp (white background,
// 800 px WebP), the bin it belongs in, its waste category (as the agent and the database use them), and a
// one-line rule. New items are added here as their photos arrive; only items listed here are played.
// supabase/functions/insights/campaign.ts maps categories to these ids (a test keeps them in sync).
const item = (id, bin, category, ar, en, ruleAr, ruleEn) => ({ id, bin, category, image: `/items/${id}.webp`, name: { ar, en }, rule: { ar: ruleAr, en: ruleEn } });

export const BANK = [
  item('bottle', 'plastic', 'plastic', 'عبوة ماء بلاستيكية', 'Plastic water bottle', 'العبوات البلاستيكية النظيفة تُعاد تدويرها في حاوية البلاستيك.', 'Clean plastic bottles are recycled in the plastic bin.'),
  item('chips', 'general', 'general', 'كيس شيبس', 'Crisp packet', 'أكياس الشيبس مصنوعة من طبقات مختلطة ولا يمكن إعادة تدويرها.', 'Crisp packets are mixed layers and cannot be recycled.'),
  item('can', 'metal', 'metal', 'علبة مشروب معدنية', 'Drink can', 'علب المشروبات المعدنية مكانها حاوية المعادن.', 'Drink cans go in the metal bin.'),
  item('pizza', 'general', 'general', 'علبة بيتزا دهنية', 'Greasy pizza box', 'الكرتون الملوّث بالدهون لا يُعاد تدويره.', 'Cardboard soaked in grease cannot be recycled.'),
  item('paper', 'paper', 'paper', 'ورقة مستعملة', 'Used sheet of paper', 'الورق النظيف والجاف يُعاد تدويره.', 'Clean, dry paper is recycled.'),
  item('tissue', 'general', 'general', 'منديل مستعمل', 'Used tissue', 'المناديل المستعملة تذهب إلى النفايات العامة.', 'Used tissues go in general waste.'),
  item('cardboard', 'paper', 'paper', 'كرتونة نظيفة', 'Clean cardboard', 'الكرتون النظيف يوضع مع الورق بعد طيّه.', 'Flatten clean cardboard and put it with paper.'),
  item('banana', 'general', 'general', 'قشر موز', 'Banana peel', 'بقايا الطعام تذهب إلى النفايات العامة في هذه الجامعة.', 'Food scraps go in general waste at this university.'),
];
