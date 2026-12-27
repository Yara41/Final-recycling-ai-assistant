// Operations agent: follows up the waste company.
//   * pg_cron calls it every hour with x-cron-secret: one operations_tick per active university.
//   * An official (admin or facilities) calls it from the site with their token: "run now" for their own
//     university, or { action: "report_summary", from, to } for a paragraph about the company's performance.
// The rules themselves are deterministic SQL (operations_tick); this function only writes the messages.
import { guard, json } from "../_shared/security.ts";
import { getUser, restGet, rpcAsUser, serviceGet, serviceRpc } from "../_shared/supabase.ts";
import { type Kind, type PickupRow, type Report, summarizeReport, writeMessage } from "./messages.ts";

type Tick = Record<"created" | "reminded" | "escalated" | "missed", string[]>;
const KINDS: Kind[] = ["created", "reminded", "escalated", "missed"];

async function tickUniversity(universityId: string, totals: Record<Kind, number>) {
  const result = await serviceRpc<Tick>("operations_tick", { p_university: universityId, p_now: new Date().toISOString() });
  for (const kind of KINDS) {
    for (const id of result?.[kind] ?? []) {
      totals[kind]++;
      try {
        const [req] = await serviceGet<PickupRow[]>(
          `pickup_requests?select=id,material,reason,est_kg,station_ids,ack_due_at,collect_due_at,providers(name,ack_hours)&id=eq.${id}`,
        );
        if (!req) continue;
        const ids = (req.station_ids ?? []).join(",");
        const stations = ids ? await serviceGet<{ id: string; name: string }[]>(`locations?select=id,name&id=in.(${ids})`) : [];
        const names = (req.station_ids ?? []).map((s) => stations.find((x) => x.id === s)?.name).filter(Boolean) as string[];
        const message = await writeMessage(kind, req, req.providers?.name ?? "الشركة", names);
        await serviceRpc("set_pickup_message", { p_request: id, p_message: message, p_kind: kind });
      } catch (err) {
        console.error(`message for ${id} failed:`, err);
      }
    }
  }
}

const empty = (): Record<Kind, number> => ({ created: 0, reminded: 0, escalated: 0, missed: 0 });

async function cronRun(secret: string): Promise<Response> {
  const valid = await serviceRpc<boolean>("verify_cron_secret", { p_secret: secret });
  if (valid !== true) return json({ error: "Unauthorized", code: "unauthorized" }, 401, {});
  const unis = await serviceGet<{ id: string }[]>("universities?select=id&active=eq.true");
  const totals = empty();
  for (const uni of unis) {
    try {
      await tickUniversity(uni.id, totals);
    } catch (err) {
      console.error(`operations for ${uni.id} failed:`, err);
    }
  }
  return json(totals, 200, {});
}

export async function handleOperations(req: Request): Promise<Response> {
  try {
    const secret = req.headers.get("x-cron-secret");
    if (secret !== null) return await cronRun(secret);

    const checked = await guard(req, { name: "operations", perMinute: 10, maxBodyChars: 2_000 });
    if (checked instanceof Response) return checked;
    const { body, cors } = checked;
    const h = req.headers.get("authorization") ?? "";
    const jwt = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
    const user = await getUser(jwt);
    if (!user || user.isAnonymous) return json({ error: "Unauthorized", code: "unauthorized" }, 401, cors);
    const [profile] = await restGet<{ role: string; university_id: string }[]>(jwt, `profiles?select=role,university_id&user_id=eq.${user.id}`);
    if (!profile || !["admin", "facilities"].includes(profile.role)) {
      return json({ error: "Not allowed", code: "insufficient_privilege" }, 403, cors);
    }

    if (body.action === "report_summary") {
      const to = typeof body.to === "string" ? body.to : new Date().toISOString();
      const from = typeof body.from === "string" ? body.from : new Date(Date.now() - 30 * 86400000).toISOString();
      const report = await rpcAsUser<Report>(jwt, "provider_report", { p_university: profile.university_id, p_from: from, p_to: to });
      return json({ text: await summarizeReport(report) }, 200, cors);
    }

    const totals = empty();
    await tickUniversity(profile.university_id, totals);
    return json(totals, 200, cors);
  } catch (err) {
    console.error("operations error:", err);
    return json({ error: "Something went wrong", code: "server_error" }, 500, {});
  }
}
