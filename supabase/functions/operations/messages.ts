// Messages of the operations agent, in Modern Standard Arabic. Gemini polishes the wording; the fixed
// templates are used whenever the model fails or answers with something that is not MSA.
import { generate, partsText } from "../_shared/gemini.ts";
import { isMsa } from "../_shared/msa.ts";

export type Kind = "created" | "reminded" | "escalated" | "missed";
export type PickupRow = {
  id: string; material: "paper" | "plastic" | "metal"; reason: string; est_kg: number;
  station_ids: string[]; ack_due_at: string; collect_due_at: string;
  providers?: { name: string; ack_hours: number } | null;
};
export type Report = {
  sent: number; acknowledged: number; median_ack_hours: number | null; on_time_pct: number | null; missed: number;
  kg_by_material: { paper: number; plastic: number; metal: number };
};

const MATERIAL: Record<string, string> = { paper: "الورق والكرتون", plastic: "البلاستيك", metal: "المعادن" };
const REASON: Record<string, string> = {
  full_report: "حاوية ممتلئة", routine: "استلام دوري", threshold: "بلوغ الكمية المحددة", manual: "طلب من فريق الجامعة",
};
const kg = (n: number | null | undefined) => (Math.round(Number(n ?? 0) * 10) / 10).toString();

export function fallbackMessage(kind: Kind, req: PickupRow, providerName: string, stations: string[]): string {
  const what = MATERIAL[req.material] ?? req.material;
  const where = stations.length ? stations.join("، ") : "محطات الفرز";
  switch (kind) {
    case "created":
      return `إلى ${providerName}: طلب استلام ${what} من ${where}. السبب: ${REASON[req.reason] ?? req.reason}. ` +
        `الكمية التقديرية: ${kg(req.est_kg)} كغ. يُرجى تأكيد الطلب خلال ${req.providers?.ack_hours ?? 24} ساعة.`;
    case "reminded":
      return `تذكير إلى ${providerName}: لم يُؤكَّد طلب استلام ${what} من ${where} حتى الآن. يُرجى تأكيده وتحديد موعد الاستلام.`;
    case "escalated":
      return `إلى فريق المرافق: لم تؤكد ${providerName} طلب استلام ${what} من ${where} رغم التذكير. يُرجى التواصل مع الشركة مباشرة.`;
    case "missed":
      return `انقضى موعد استلام ${what} من ${where} دون أن تجمعها ${providerName}، وسُجِّل الطلب فائتاً في تقرير أداء الشركة.`;
  }
}

export function fallbackSummary(r: Report): string {
  const parts = [
    `عدد الطلبات المرسلة: ${r.sent}.`,
    `الطلبات المؤكَّدة: ${r.acknowledged}.`,
    r.median_ack_hours === null ? "" : `الزمن الوسيط للتأكيد: ${kg(r.median_ack_hours)} ساعة.`,
    r.on_time_pct === null ? "" : `نسبة الاستلام في الموعد: ${r.on_time_pct}٪.`,
    `الطلبات الفائتة: ${r.missed}.`,
    `الكميات المجموعة: الورق ${kg(r.kg_by_material.paper)} كغ، البلاستيك ${kg(r.kg_by_material.plastic)} كغ، المعادن ${kg(r.kg_by_material.metal)} كغ.`,
  ];
  return parts.filter(Boolean).join(" ");
}

async function polish(instruction: string, facts: string, fallback: string): Promise<string> {
  try {
    const { parts } = await generate({
      system: "You write short, polite operational messages in Modern Standard Arabic for a university's facilities team. " +
        "Never use dialect. Use only the facts given. Answer with the message text only.",
      contents: [{ role: "user", parts: [{ text: `${instruction}\nFacts (keep every fact):\n${facts}` }] }],
      timeoutMs: 6000,
    });
    const text = partsText(parts).trim();
    return text && text.length <= 600 && isMsa(text) ? text : fallback;
  } catch {
    return fallback;
  }
}

export function writeMessage(kind: Kind, req: PickupRow, providerName: string, stations: string[]): Promise<string> {
  const fallback = fallbackMessage(kind, req, providerName, stations);
  return polish(`Rewrite this ${kind} notice about a waste pickup request in one or two sentences.`, fallback, fallback);
}

export function summarizeReport(report: Report): Promise<string> {
  const fallback = fallbackSummary(report);
  return polish("Summarise the waste company's performance in one paragraph for the university's sustainability office, " +
    "ending with one practical recommendation.", JSON.stringify(report) + "\n" + fallback, fallback);
}
