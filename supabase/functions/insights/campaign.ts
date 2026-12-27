// Awareness agent: every week, for a university running a pilot in one faculty, it closes last week's
// campaign with a measured verdict, finds the faculty's most common sorting mistake, and launches a new
// campaign (the game's "challenge of the week" plus a ready-to-post message in MSA and English).
import { generate, partsText } from "../_shared/gemini.ts";
import { isMsa } from "../_shared/msa.ts";
import { serviceGet, serviceRpc } from "../_shared/supabase.ts";

export type PilotUni = { id: string; name: string; default_language: "ar" | "en"; pilot_faculty?: string | null };

// Game item ids per category; kept in sync with src/pages/game/items.js (a test checks it).
export const ITEMS_BY_CATEGORY: Record<string, string[]> = {
  general: ["chips", "pizza", "tissue", "banana"],
  paper: ["paper", "cardboard"],
  plastic: ["bottle"],
  metal: ["can"],
  organic: ["banana"],
  glass: [],
  hazardous: [],
};

const CATEGORY_AR: Record<string, string> = {
  general: "النفايات العامة", paper: "الورق والكرتون", plastic: "البلاستيك", metal: "المعادن",
  organic: "بقايا الطعام", glass: "الزجاج", hazardous: "النفايات الخطرة",
};

const FALLBACK: Record<string, { ar: string; en: string }> = {
  general: {
    ar: "المناديل المستعملة وعلب البيتزا الدهنية وأكياس الشيبس مكانها حاوية النفايات العامة، لا حاوية الورق أو البلاستيك. جرّب تحدّي هذا الأسبوع في لعبة الفرز.",
    en: "Used tissues, greasy pizza boxes and crisp packets go in general waste, not in the paper or plastic bin. Try this week's challenge in the sorting game.",
  },
  paper: {
    ar: "الورق النظيف والجاف والكرتون المطوي مكانهما حاوية الورق والكرتون، أما الورق الملوّث بالطعام فمكانه النفايات العامة. جرّب تحدّي هذا الأسبوع.",
    en: "Clean, dry paper and flattened cardboard go in the paper bin; paper with food on it goes in general waste. Try this week's challenge.",
  },
  plastic: {
    ar: "العبوات البلاستيكية الفارغة والنظيفة مكانها حاوية البلاستيك، وأفرغها قبل رميها. جرّب تحدّي هذا الأسبوع في لعبة الفرز.",
    en: "Empty, clean plastic bottles go in the plastic bin; empty them first. Try this week's challenge in the sorting game.",
  },
  metal: {
    ar: "علب المشروبات المعدنية الفارغة مكانها حاوية المعادن. جرّب تحدّي هذا الأسبوع في لعبة الفرز.",
    en: "Empty drink cans go in the metal bin. Try this week's challenge in the sorting game.",
  },
  organic: {
    ar: "بقايا الطعام وقشور الفاكهة مكانها حاوية النفايات العامة في الجامعة. جرّب تحدّي هذا الأسبوع.",
    en: "Food scraps and fruit peel go in general waste at the university. Try this week's challenge.",
  },
  glass: {
    ar: "الزجاج لا يوضع في حاويات الفرز في الكلية؛ سلّمه إلى نقطة التسليم الخاصة. تعرّف على المزيد في لعبة الفرز.",
    en: "Glass does not go in the faculty's sorting bins; take it to the special drop-off point. Learn more in the sorting game.",
  },
  hazardous: {
    ar: "البطاريات والنفايات الإلكترونية لا توضع في الحاويات العادية؛ سلّمها إلى نقطة التسليم الخاصة.",
    en: "Batteries and e-waste never go in the normal bins; take them to the special drop-off point.",
  },
};

export function fallbackCampaign(category: string): { ar: string; en: string } {
  return FALLBACK[category] ?? FALLBACK.general;
}

export function verdict(category: string, before: number, after: number | null): string {
  const what = CATEGORY_AR[category] ?? category;
  if (after === null || after === undefined) return `لا تتوفر بيانات كافية لقياس أثر الحملة على فرز ${what}.`;
  if (after < before) return `انخفض الخطأ في فرز ${what} من ${before}٪ إلى ${after}٪.`;
  if (after > before) return `ارتفع الخطأ في فرز ${what} من ${before}٪ إلى ${after}٪.`;
  return `لم يتغيّر الخطأ في فرز ${what} (${before}٪).`;
}

async function writeCampaign(category: string, errorRate: number, uniName: string): Promise<{ ar: string; en: string }> {
  const fallback = fallbackCampaign(category);
  try {
    const { parts } = await generate({
      system: "You write short awareness posts for a university faculty's social pages. Arabic must be Modern Standard Arabic, never dialect. Answer with JSON only.",
      contents: [{
        role: "user",
        parts: [{
          text: `University: ${uniName}. This week's most common sorting mistake: category "${category}" ` +
            `(${errorRate}% of attempts wrong). Write one post (2 sentences, friendly, practical, ends by inviting students to ` +
            `this week's challenge in the sorting game) as {"ar": "...", "en": "..."}. Facts to respect: ${fallback.en}`,
        }],
      }],
      json: true,
      timeoutMs: 8000,
    });
    const raw = JSON.parse(partsText(parts).replace(/^```(?:json)?\s*|\s*```$/g, ""));
    const ar = String(raw.ar ?? "").trim();
    const en = String(raw.en ?? "").trim();
    return ar && en && isMsa(ar) && ar.length <= 600 && en.length <= 600 ? { ar, en } : fallback;
  } catch {
    return fallback;
  }
}

type OpenCampaign = { id: string; focus_category: string; baseline_error_rate: number | null; faculty: string | null };

export async function runCampaign(uni: PilotUni, now: Date): Promise<"created" | "skipped"> {
  if (!uni.pilot_faculty) return "skipped";
  const to = now.toISOString();
  const from = new Date(now.getTime() - 7 * 86400000).toISOString();

  const open = await serviceGet<OpenCampaign[]>(
    `campaigns?select=id,focus_category,baseline_error_rate,faculty&university_id=eq.${uni.id}&closed_at=is.null&order=created_at.desc`,
  );
  for (const c of open ?? []) {
    const rate = await serviceRpc<number | null>("category_error_rate", {
      p_university: uni.id, p_faculty: c.faculty ?? uni.pilot_faculty, p_category: c.focus_category, p_from: from, p_to: to,
    });
    const after = rate === null ? null : Number(rate);
    await serviceRpc("close_campaign", {
      p_campaign: c.id, p_result_error_rate: after,
      p_verdict_ar: verdict(c.focus_category, Number(c.baseline_error_rate ?? 0), after),
    });
  }

  const top = await serviceRpc<{ category: string; error_rate: number } | null>("top_mistake", {
    p_university: uni.id, p_faculty: uni.pilot_faculty, p_from: from, p_to: to,
  });
  if (!top?.category) return "skipped";
  const text = await writeCampaign(top.category, Number(top.error_rate), uni.name);
  await serviceRpc("save_campaign", {
    p_university: uni.id, p_faculty: uni.pilot_faculty, p_category: top.category,
    p_items: ITEMS_BY_CATEGORY[top.category] ?? [], p_message_ar: text.ar, p_message_en: text.en,
    p_baseline: Number(top.error_rate), p_week_start: to.slice(0, 10),
  });
  return "created";
}
