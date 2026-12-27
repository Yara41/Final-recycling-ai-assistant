// Operations area and company portal: pickup requests, station fill estimates and the company's report.
import { ApiError } from './errors.js';
import { getSupabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase.js';

const KNOWN = ['insufficient_privilege', 'invalid_state', 'invalid_weight', 'invalid_material', 'pickup_already_open', 'no_provider', 'invalid_location'];

function check({ data, error }) {
  if (error) throw new ApiError(error.message, 400, KNOWN.find((k) => String(error.message).includes(k)) || 'request_failed');
  return data;
}

const PICKUP_COLUMNS = 'id,material,reason,status,est_kg,station_ids,requested_at,ack_due_at,collect_due_at,ack_at,reminded_at,escalated_at,collected_at,weight_kg,message_ar,note,providers(name,whatsapp)';

// The company's view of its requests; officials also get the agent's notes to them (escalation, missed).
export async function listPickups(client = getSupabase(), { notes = false } = {}) {
  return check(await client
    .from('pickup_requests')
    .select(notes ? `${PICKUP_COLUMNS},pickup_notes(kind,message_ar,created_at)` : PICKUP_COLUMNS)
    .order('requested_at', { ascending: false })
    .limit(100)) ?? [];
}

export async function acknowledge(id, client = getSupabase()) {
  return check(await client.rpc('provider_acknowledge', { p_request: id }));
}

export async function collect(id, kg, client = getSupabase()) {
  return check(await client.rpc('provider_collect', { p_request: id, p_weight_kg: kg }));
}

export async function requestPickup({ material, stationIds = null, note = null }, client = getSupabase()) {
  return check(await client.rpc('request_pickup', { p_material: material, p_station_ids: stationIds, p_note: note }));
}

export async function getAccumulation(universityId, client = getSupabase()) {
  return check(await client.rpc('station_accumulation', { p_university: universityId })) ?? [];
}

export async function getProviderReport(universityId, from, to, client = getSupabase()) {
  return check(await client.rpc('provider_report', { p_university: universityId, p_from: from, p_to: to }));
}

export async function listOpenReportsAll(client = getSupabase()) {
  return check(await client.from('bin_reports').select('id,issue,location_id,created_at').eq('status', 'open')) ?? [];
}

async function callOperations(body, { client = getSupabase(), fetchImpl = fetch, url = SUPABASE_URL, anonKey = SUPABASE_ANON_KEY } = {}) {
  const { data } = await client.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new ApiError('Not signed in', 401, 'unauthorized');
  let res;
  try {
    res = await fetchImpl(`${url}/functions/v1/operations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Network error', 0, 'network');
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(payload?.error || `HTTP ${res.status}`, res.status, payload?.code || '');
  return payload;
}

// "Run the agent now": the operations rules for the official's own university.
export function runOperationsNow(opts) {
  return callOperations({}, opts);
}

export async function getReportSummary(from, to, opts) {
  return (await callOperations({ action: 'report_summary', from, to }, opts))?.text ?? '';
}

// Opens WhatsApp with a ready message; with no number WhatsApp asks whom to send it to.
export function whatsappLink(phone, text) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text ?? '')}`;
}
