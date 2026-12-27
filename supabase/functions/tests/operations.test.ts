// Tests for the operations agent (follows up the waste company).
import assert from "node:assert/strict";
import { handleOperations } from "../operations/handler.ts";
import { fallbackMessage, fallbackSummary } from "../operations/messages.ts";
import { isMsa } from "../_shared/msa.ts";
import { resetRateLimits } from "../_shared/security.ts";

const realFetch = globalThis.fetch;
type Call = { url: string; init: RequestInit; body: any };
let calls: Call[] = [];
function mockFetch(router: (url: string, body: any, init: RequestInit) => Response | null) {
  calls = [];
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, init, body });
    const res = router(url, body, init);
    if (!res) throw new Error("unexpected " + url);
    return res;
  }) as typeof fetch;
}
const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });

function setup() {
  Deno.env.set("SUPABASE_URL", "https://uwxksbwlzjrjlccbdjtk.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  Deno.env.set("GEMINI_API_KEY", "gem-key");
  resetRateLimits();
}

const ORIGIN = "https://recycling-ai-assistant2026.netlify.app";
const cronReq = (secret?: string) =>
  new Request("https://x/functions/v1/operations", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { "x-cron-secret": secret } : {}) },
    body: "{}",
  });
const staffReq = (token: string, body: Record<string, unknown> = {}) =>
  new Request("https://x/functions/v1/operations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN, Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

const REQ = {
  id: "r1", material: "paper", reason: "full_report", est_kg: 19.6, station_ids: ["s1"],
  ack_due_at: "2026-12-22T08:00:00Z", collect_due_at: "2026-12-24T08:00:00Z",
  providers: { name: "شركة النظافة", ack_hours: 24 },
};

// A database that answers the calls the agent makes.
function db(opts: { role?: string; tick?: Record<string, string[]>; gemini?: "ok" | "fail" } = {}) {
  const tick = opts.tick ?? { created: ["r1"], reminded: [], escalated: [], missed: [] };
  return (url: string, body: any): Response | null => {
    if (url.includes("rpc/verify_cron_secret")) return ok(body?.p_secret === "s3cret");
    if (url.includes("/auth/v1/user")) return ok({ id: "u1", is_anonymous: false });
    if (url.includes("/rest/v1/profiles")) return ok([{ role: opts.role ?? "admin", university_id: "uni-1" }]);
    if (url.includes("/rest/v1/universities")) return ok([{ id: "uni-1" }, { id: "uni-2" }]);
    if (url.includes("rpc/operations_tick")) return ok(body.p_university === "uni-1" ? tick : { created: [], reminded: [], escalated: [], missed: [] });
    if (url.includes("/rest/v1/pickup_requests")) return ok([REQ]);
    if (url.includes("/rest/v1/locations")) return ok([{ id: "s1", name: "المدخل الرئيسي" }]);
    if (url.includes("rpc/set_pickup_message")) return ok(null);
    if (url.includes("rpc/provider_report")) return ok({ sent: 5, acknowledged: 3, median_ack_hours: 6, on_time_pct: 67, missed: 1, kg_by_material: { paper: 42, plastic: 18, metal: 6 } });
    if (url.includes("generateContent")) {
      if (opts.gemini === "fail") return new Response("{}", { status: 500 });
      return ok({ candidates: [{ content: { parts: [{ text: "يُرجى من الشركة تأكيد طلب استلام الورق والكرتون من المدخل الرئيسي." }] } }] });
    }
    return null;
  };
}

Deno.test("refused without secret or staff token", async () => {
  setup();
  mockFetch((url, body) => (url.includes("/auth/v1/user") ? new Response("{}", { status: 401 }) : db()(url, body)));
  assert.equal((await handleOperations(cronReq())).status, 403, "no secret and no allowed origin");
  assert.equal((await handleOperations(cronReq("nope"))).status, 401);
  assert.equal((await handleOperations(staffReq(""))).status, 401, "allowed origin but no token");
  assert.ok(!calls.some((c) => c.url.includes("operations_tick")));
  globalThis.fetch = realFetch;
});

Deno.test("cron run ticks every active university and stores a message per action", async () => {
  setup();
  mockFetch(db());
  const res = await handleOperations(cronReq("s3cret"));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { created: 1, reminded: 0, escalated: 0, missed: 0 });
  const ticks = calls.filter((c) => c.url.includes("rpc/operations_tick")).map((c) => c.body.p_university);
  assert.deepEqual(ticks, ["uni-1", "uni-2"]);
  const saved = calls.filter((c) => c.url.includes("rpc/set_pickup_message"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].body.p_request, "r1");
  assert.equal(saved[0].body.p_kind, "created");
  assert.ok(isMsa(saved[0].body.p_message));
  globalThis.fetch = realFetch;
});

Deno.test("escalation and missed notes are saved with their kind (officials only)", async () => {
  setup();
  mockFetch(db({ tick: { created: [], reminded: ["r1"], escalated: ["r1"], missed: ["r1"] }, gemini: "fail" }));
  const res = await handleOperations(cronReq("s3cret"));
  assert.equal(res.status, 200);
  const kinds = calls.filter((c) => c.url.includes("rpc/set_pickup_message")).map((c) => c.body.p_kind);
  assert.deepEqual(kinds, ["reminded", "escalated", "missed"]);
  globalThis.fetch = realFetch;
});

Deno.test("staff run only ticks the caller's university", async () => {
  setup();
  mockFetch(db({ role: "facilities" }));
  const res = await handleOperations(staffReq("tok"));
  assert.equal(res.status, 200);
  const ticks = calls.filter((c) => c.url.includes("rpc/operations_tick")).map((c) => c.body.p_university);
  assert.deepEqual(ticks, ["uni-1"]);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  globalThis.fetch = realFetch;
});

Deno.test("student or company token gets 403", async () => {
  setup();
  for (const role of ["student", "provider"]) {
    mockFetch(db({ role }));
    const res = await handleOperations(staffReq("tok"));
    assert.equal(res.status, 403);
    assert.ok(!calls.some((c) => c.url.includes("operations_tick")));
  }
  globalThis.fetch = realFetch;
});

Deno.test("model failure falls back to the template", async () => {
  setup();
  mockFetch(db({ gemini: "fail" }));
  const res = await handleOperations(cronReq("s3cret"));
  assert.equal(res.status, 200);
  const saved = calls.find((c) => c.url.includes("rpc/set_pickup_message"))!;
  assert.equal(saved.body.p_message, fallbackMessage("created", REQ as any, "شركة النظافة", ["المدخل الرئيسي"]));
  globalThis.fetch = realFetch;
});

Deno.test("report summary for staff, with fallback", async () => {
  setup();
  mockFetch(db({ gemini: "fail" }));
  const res = await handleOperations(staffReq("tok", { action: "report_summary", from: "2026-12-01T00:00:00Z", to: "2026-12-31T00:00:00Z" }));
  assert.equal(res.status, 200);
  const { text } = await res.json();
  assert.equal(text, fallbackSummary({ sent: 5, acknowledged: 3, median_ack_hours: 6, on_time_pct: 67, missed: 1, kg_by_material: { paper: 42, plastic: 18, metal: 6 } } as any));
  const rpc = calls.find((c) => c.url.includes("rpc/provider_report"))!;
  assert.equal((rpc.init.headers as Record<string, string>).Authorization, "Bearer tok", "report read with the user's token");
  globalThis.fetch = realFetch;
});

Deno.test("fallback templates are Modern Standard Arabic", () => {
  for (const kind of ["created", "reminded", "escalated", "missed"] as const) {
    const text = fallbackMessage(kind, REQ as any, "شركة النظافة", ["المدخل الرئيسي", "الكافتيريا"]);
    assert.ok(isMsa(text), `${kind}: ${text}`);
  }
  assert.ok(isMsa(fallbackSummary({ sent: 0, acknowledged: 0, median_ack_hours: null, on_time_pct: null, missed: 0, kg_by_material: { paper: 0, plastic: 0, metal: 0 } } as any)));
  assert.equal(isMsa("وين الشركة؟"), false);
  assert.equal(isMsa("Hello"), false);
});
