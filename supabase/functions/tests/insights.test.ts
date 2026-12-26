// Tests for the weekly insights job.
import assert from "node:assert/strict";
import { handleInsights } from "../insights/handler.ts";

const realFetch = globalThis.fetch;
type Call = { url: string; init: RequestInit; body: any };
let calls: Call[] = [];
function mockFetch(router: (url: string, body: any) => Response | Promise<Response>) {
  calls = [];
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const body = init.body ? JSON.parse(String(init.body)) : null;
    calls.push({ url, init, body });
    return router(url, body);
  }) as typeof fetch;
}
const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });

function setup() {
  Deno.env.set("SUPABASE_URL", "https://uwxksbwlzjrjlccbdjtk.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-key");
  Deno.env.set("GEMINI_API_KEY", "gem-key");
  Deno.env.delete("CRON_SECRET");
}

// The database checks the secret (stored only in Supabase Vault).
const secretCheck = (url: string, body: any) =>
  url.includes("rpc/verify_cron_secret") ? ok(body?.p_secret === "s3cret") : null;

const req = (secret?: string) =>
  new Request("https://x/functions/v1/insights", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(secret ? { "x-cron-secret": secret } : {}) },
    body: "{}",
  });

const UNIS = [
  { id: "u-a", name: "Uni A", default_language: "en" },
  { id: "u-b", name: "Uni B", default_language: "ar" },
];

Deno.test("missing or wrong secret gives 401 and touches nothing else", async () => {
  setup();
  mockFetch((url, body) => secretCheck(url, body) ?? (() => { throw new Error("must not be called: " + url); })());
  assert.equal((await handleInsights(req())).status, 401);
  assert.equal(calls.length, 0, "no header: no database call at all");
  assert.equal((await handleInsights(req("nope"))).status, 401);
  assert.ok(calls.every((c) => c.url.includes("verify_cron_secret")));
  globalThis.fetch = realFetch;
});

Deno.test("creates one insight per active university", async () => {
  setup();
  mockFetch((url, body) => {
    const check = secretCheck(url, body);
    if (check) return check;
    if (url.includes("/rest/v1/universities")) return ok(UNIS);
    if (url.includes("rpc/university_stats")) return ok({ totals: { events: 12 }, top_missorted: [] });
    if (url.includes("generateContent")) {
      return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: "S", recommendations: ["1", "2", "3"] }) }] } }] });
    }
    if (url.includes("rpc/save_insight")) return ok("ins-1");
    throw new Error("unexpected " + url);
  });
  const res = await handleInsights(req("s3cret"));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { created: 2 });
  const saves = calls.filter((c) => c.url.includes("rpc/save_insight"));
  assert.deepEqual(saves.map((s) => s.body.p_university), ["u-a", "u-b"]);
  assert.match(saves[0].body.p_report, /S/);
  assert.match(saves[0].body.p_report, /1/);
  const stats = calls.find((c) => c.url.includes("rpc/university_stats"))!;
  assert.equal((stats.init.headers as Record<string, string>).Authorization, "Bearer service-key");
  globalThis.fetch = realFetch;
});

Deno.test("a university with no events gets a 'no data yet' insight without calling Gemini", async () => {
  setup();
  mockFetch((url, body) => {
    const check = secretCheck(url, body);
    if (check) return check;
    if (url.includes("/rest/v1/universities")) return ok([UNIS[1]]);
    if (url.includes("rpc/university_stats")) return ok({ totals: { events: 0 } });
    if (url.includes("rpc/save_insight")) return ok("ins-1");
    throw new Error("unexpected " + url);
  });
  const res = await handleInsights(req("s3cret"));
  assert.deepEqual(await res.json(), { created: 1 });
  assert.ok(!calls.some((c) => c.url.includes("generateContent")));
  assert.match(calls.find((c) => c.url.includes("save_insight"))!.body.p_report, /[؀-ۿ]/);
  globalThis.fetch = realFetch;
});

// ---------------------------------------------------------------- awareness agent (weekly campaign)
import { fallbackCampaign, runCampaign, verdict } from "../insights/campaign.ts";
import { isMsa } from "../_shared/msa.ts";

const PILOT = { id: "u-z", name: "ZUJ", default_language: "ar" as const, pilot_faculty: "business" };
const NOW = new Date("2026-12-28T06:17:00Z");

function campaignDb(opts: { open?: unknown[]; top?: unknown; rate?: number | null; gemini?: "ok" | "fail" } = {}) {
  return (url: string, body: any): Response => {
    if (url.includes("/rest/v1/campaigns")) return ok(opts.open ?? []);
    if (url.includes("rpc/category_error_rate")) return ok(opts.rate ?? null);
    if (url.includes("rpc/close_campaign")) return ok(null);
    if (url.includes("rpc/top_mistake")) return ok(opts.top === undefined ? { category: "general", error_rate: 42, sample: 120 } : opts.top);
    if (url.includes("rpc/save_campaign")) return ok("c-new");
    if (url.includes("generateContent")) {
      if (opts.gemini === "fail") return new Response("{}", { status: 500 });
      return ok({ candidates: [{ content: { parts: [{ text: JSON.stringify({ ar: "تذكّروا أن المناديل مكانها حاوية النفايات العامة.", en: "Tissues go in general waste." }) }] } }] });
    }
    throw new Error("unexpected " + url + " " + JSON.stringify(body));
  };
}

Deno.test("creates a campaign for the pilot faculty", async () => {
  setup();
  mockFetch(campaignDb());
  assert.equal(await runCampaign(PILOT, NOW), "created");
  const save = calls.find((c) => c.url.includes("rpc/save_campaign"))!;
  assert.equal(save.body.p_university, "u-z");
  assert.equal(save.body.p_faculty, "business");
  assert.equal(save.body.p_category, "general");
  assert.deepEqual(save.body.p_items, ["chips", "pizza", "tissue", "banana"]);
  assert.equal(save.body.p_baseline, 42);
  assert.equal(save.body.p_week_start, "2026-12-28");
  assert.match(save.body.p_message_ar, /المناديل/);
  const top = calls.find((c) => c.url.includes("rpc/top_mistake"))!;
  assert.equal(top.body.p_faculty, "business");
  assert.equal(top.body.p_to, NOW.toISOString());
  globalThis.fetch = realFetch;
});

Deno.test("closes last week's campaign with a verdict", async () => {
  setup();
  mockFetch(campaignDb({ open: [{ id: "c-old", focus_category: "general", baseline_error_rate: 42, faculty: "business" }], rate: 28 }));
  await runCampaign(PILOT, NOW);
  const close = calls.find((c) => c.url.includes("rpc/close_campaign"))!;
  assert.equal(close.body.p_campaign, "c-old");
  assert.equal(close.body.p_result_error_rate, 28);
  assert.equal(close.body.p_verdict_ar, "انخفض الخطأ في فرز النفايات العامة من 42٪ إلى 28٪.");
  globalThis.fetch = realFetch;
});

Deno.test("skips universities without pilot_faculty and small samples", async () => {
  setup();
  mockFetch(campaignDb());
  assert.equal(await runCampaign({ ...PILOT, pilot_faculty: null }, NOW), "skipped");
  assert.equal(calls.length, 0);
  mockFetch(campaignDb({ top: null }));
  assert.equal(await runCampaign(PILOT, NOW), "skipped");
  assert.ok(!calls.some((c) => c.url.includes("save_campaign")));
  globalThis.fetch = realFetch;
});

Deno.test("campaign text falls back on model failure and passes the dialect guard", async () => {
  setup();
  mockFetch(campaignDb({ gemini: "fail" }));
  await runCampaign(PILOT, NOW);
  const save = calls.find((c) => c.url.includes("rpc/save_campaign"))!;
  assert.deepEqual([save.body.p_message_ar, save.body.p_message_en], [fallbackCampaign("general").ar, fallbackCampaign("general").en]);
  for (const cat of ["general", "paper", "plastic", "metal", "organic", "glass", "hazardous"]) {
    assert.ok(isMsa(fallbackCampaign(cat).ar), cat);
  }
  for (const [a, b] of [[42, 28], [20, 35], [30, 30], [30, null]] as const) assert.ok(isMsa(verdict("paper", a, b)));
  globalThis.fetch = realFetch;
});

Deno.test("campaign focus items match the game's item bank", async () => {
  const { ITEMS_BY_CATEGORY } = await import("../insights/campaign.ts");
  const src = await Deno.readTextFile(new URL("../../../src/pages/game/items.js", import.meta.url));
  const bank = [...src.matchAll(/item\('([a-z_]+)', '[a-z_]+', '([a-z_]+)'/g)].map((m) => ({ id: m[1], category: m[2] }));
  assert.ok(bank.length >= 8);
  for (const it of bank) assert.ok((ITEMS_BY_CATEGORY[it.category] ?? []).includes(it.id), `${it.id} missing under ${it.category}`);
  const ids = new Set(bank.map((b) => b.id));
  for (const [cat, list] of Object.entries(ITEMS_BY_CATEGORY)) for (const id of list) assert.ok(ids.has(id), `${cat}: ${id} is not in the bank`);
});
