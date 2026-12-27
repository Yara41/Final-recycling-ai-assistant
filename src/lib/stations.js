// Sorting stations: the faculty's real Matterport tour, QR scans and the scan remembered across onboarding.
import { ApiError } from './errors.js';
import { getSupabase } from './supabase.js';

export const MATTERPORT_MODEL = 'AbQNVxxUzHQ';
export const MATTERPORT_BASE = `https://my.matterport.com/show/?m=${MATTERPORT_MODEL}&play=1`;
export const PENDING_SCAN_KEY = 'eco_pending_scan';
// The public address printed on station QR codes and written to NFC tags: always the production site,
// so a sheet printed from a preview link or a laptop still opens the live platform.
export const SITE_URL = 'https://recycling-ai-assistant2026.netlify.app';

// The link of one station. The same link works as a QR code and as an NFC tag (an NDEF URL record);
// `via` only says how the visitor arrived and never changes the station.
export function stationLink(token, via = 'qr') {
  const u = new URL(SITE_URL);
  u.searchParams.set('s', String(token));
  if (via !== 'qr') u.searchParams.set('via', via);
  return u.toString();
}
const SCAN_WINDOW_MS = 15 * 60_000;
const KEEP = ['ss', 'sr', 'start'];

function check({ data, error }) {
  if (error) {
    const code = ['invalid_station', 'no_profile'].find((k) => String(error.message).includes(k)) || 'request_failed';
    throw new ApiError(error.message, 400, code);
  }
  return data;
}

export async function listStations(universityId, client = getSupabase()) {
  return check(await client.rpc('stations_public', { p_university: universityId })) ?? [];
}

export async function stationQrTokens(universityId, client = getSupabase()) {
  return check(await client.rpc('station_qr_tokens', { p_university: universityId })) ?? [];
}

export async function recordScan(token, client = getSupabase()) {
  return check(await client.rpc('record_station_scan', { p_token: token }));
}

// The tour opened at the station's spot: only Matterport links of the faculty's model, only known parameters.
export function tourUrl(station) {
  let u;
  try { u = new URL(station?.tour_url ?? ''); } catch { return MATTERPORT_BASE; }
  if (u.protocol !== 'https:' || u.hostname !== 'my.matterport.com' || u.searchParams.get('m') !== MATTERPORT_MODEL) return MATTERPORT_BASE;
  const out = new URL(MATTERPORT_BASE);
  for (const k of KEEP) if (u.searchParams.has(k)) out.searchParams.set(k, u.searchParams.get(k));
  return out.toString();
}

// The QR token in a page address (?s=...); tokens are letters, digits and dashes only.
export function scanTokenFrom(search) {
  try {
    const t = new URLSearchParams(search || '').get('s');
    return t && /^[A-Za-z0-9-]{4,64}$/.test(t) ? t : null;
  } catch {
    return null;
  }
}

function storage() {
  try { return window.localStorage; } catch { return null; }
}

// A scan made before the visitor has a profile is kept for 15 minutes and applied after onboarding.
export function rememberScan(token, store = storage(), now = Date.now()) {
  try { store?.setItem(PENDING_SCAN_KEY, JSON.stringify({ token, at: now })); } catch { /* private mode */ }
}

export function takePendingScan(store = storage(), now = Date.now()) {
  try {
    const raw = store?.getItem(PENDING_SCAN_KEY);
    if (!raw) return null;
    store.removeItem(PENDING_SCAN_KEY);
    const { token, at } = JSON.parse(raw);
    return typeof token === 'string' && now - Number(at) <= SCAN_WINDOW_MS ? token : null;
  } catch {
    return null;
  }
}
