import { serviceRpc } from "../../_shared/supabase.ts";
import type { Tool } from "../types.ts";
import { CATEGORIES } from "../types.ts";
import { binLabel, fail, guarded, isUuid, str, t } from "./util.ts";
import { classifyItem } from "./classify_item.ts";

type Logged = {
  event_id: string; correct_bin: boolean; points: number; verification: "station" | "photo" | "self_reported"; capped?: boolean;
  est_kg: number; est_co2e_kg: number; correct_bins: string[];
};

// A photo earns points only if the vision model saw a waste item in it with enough confidence.
export const MIN_PHOTO_CONFIDENCE = 0.5;
// One photo backs at most this many items (more need another photo).
export const MAX_ITEMS_PER_PHOTO = 10;

// Fingerprint of the uploaded photo, so the same photo can never earn points twice.
async function photoHash(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const logRecycling: Tool = {
  name: "log_recycling",
  roles: ["student", "faculty", "staff", "facilities", "admin"],
  declaration: {
    name: "log_recycling",
    description:
      "Record that the user disposed of an item (they said they threw/recycled it, or confirmed after a photo). Awards points when the bin is correct.",
    parameters: {
      type: "OBJECT",
      properties: {
        item: { type: "STRING", description: "Short item name, e.g. 'Plastic water bottle'" },
        category: { type: "STRING", enum: [...CATEGORIES] },
        bin: { type: "STRING", description: "Id of the bin the user used (one of the university's bin ids)" },
        quantity: { type: "INTEGER", description: "How many items, 1-50. Default 1." },
        location_id: { type: "STRING", description: "Optional location id from find_drop_off or the known locations" },
      },
      required: ["item", "category", "bin"],
    },
  },
  run: (args, ctx) =>
    guarded(async () => {
      const item = str(args.item, 120);
      const category = String(args.category ?? "");
      const bin = String(args.bin ?? "");
      const quantity = args.quantity === undefined ? 1 : Number(args.quantity);
      const location = args.location_id ?? ctx.station?.id ?? null;
      if (!item) return fail("missing_item");
      if (!(CATEGORIES as readonly string[]).includes(category)) return fail("invalid_category");
      if (!ctx.university.bins.some((b) => b.id === bin)) return fail("invalid_bin");
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) return fail("invalid_quantity");
      if (location !== null && !isUuid(location)) return fail("invalid_location");
      if (ctx.image && quantity > MAX_ITEMS_PER_PHOTO) return fail("too_many_for_one_photo");

      // The photo must back the claim: classify it now unless classify_item already did in this turn.
      if (ctx.image && !ctx.photoCheck) await classifyItem.run({}, ctx);
      const check = ctx.photoCheck;
      const photoOk = Boolean(ctx.image && check?.is_waste && check.confidence >= MIN_PHOTO_CONFIDENCE);
      const loggedCategory = photoOk ? check!.category : category;

      const r = await serviceRpc<Logged>("log_recycling_event", {
        p_user: ctx.userId,
        p_item: item,
        p_category: loggedCategory,
        p_bin: bin,
        p_quantity: quantity,
        p_location: location,
        p_source: photoOk ? "photo" : "chat",
        p_image_hash: photoOk ? await photoHash(ctx.image!.data) : null,
      });
      const photoRejected = Boolean(ctx.image) && !photoOk;
      const right = (r.correct_bins ?? []).map((id) => binLabel(ctx, id)).join(" / ");
      return {
        ok: true,
        data: r,
        card: {
          kind: "logged",
          title: t(ctx, `سجّلت ${quantity} × ${item}`, `Logged ${quantity} × ${item}`),
          detail: photoRejected
            ? t(ctx, `لم أحتسب الصورة لأنها لا تُظهر الغرض بوضوح، فسجّلته دون نقاط. التقط صورة أوضح للغرض نفسه لتحصل على النقاط 📸`, `I couldn't count the photo because it doesn't clearly show the item, so it's logged without points. Send a clearer photo of the item to earn points 📸`)
            : !r.correct_bin
            ? t(ctx, `الحاوية الصحيحة: ${right}`, `Right bin: ${right}`)
            : r.verification === "self_reported"
            ? t(ctx, `سجّلتها دون نقاط لأنها غير موثّقة بصورة. التقط صورة للغرض في المرة القادمة لتحصل على النقاط 📸`, `Recorded as self-reported, no points. Send a photo of the item next time to earn points 📸`)
            : r.capped
            ? t(ctx, `فرز صحيح ✔ وصلت للحد اليومي للنقاط`, `Correctly sorted ✔ daily points limit reached`)
            : r.verification === "station"
            ? t(ctx, `فرز صحيح ✔ موثّق عند المحطة • وفّرت تقريباً ${Number(r.est_co2e_kg).toFixed(2)} كغ CO₂e (تقديري)`, `Correctly sorted ✔ verified at the station • about ${Number(r.est_co2e_kg).toFixed(2)} kg CO₂e saved (estimate)`)
            : ctx.university.station_scans_enabled
            ? t(ctx, `فرز صحيح ✔ نصف النقاط: امسح رمز المحطة عند الحاوية في المرة القادمة لتحصل على النقاط كاملة`, `Correctly sorted ✔ half points: scan the station's QR code at the bin next time for full points`)
            : t(ctx, `فرز صحيح ✔ موثّق بصورة • وفّرت تقريباً ${Number(r.est_co2e_kg).toFixed(2)} كغ CO₂e (تقديري)`, `Correctly sorted ✔ photo-verified • about ${Number(r.est_co2e_kg).toFixed(2)} kg CO₂e saved (estimate)`),
          points: r.points,
          bin,
          location_id: location === null ? null : String(location),
        },
      };
    }),
};
