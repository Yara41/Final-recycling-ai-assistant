// The universities offered when a visitor joins. Pure functions.
// The old English demo university stays for older demos, but it is not offered next to the Al-Zaytoonah
// tenants; real universities come first and demo copies are marked, so nobody joins a demo by mistake.
export const LEGACY_DEMO = '00000000-0000-4000-8000-000000000001';

export function orderUniversities(list) {
  const all = list ?? [];
  const others = all.filter((u) => u.id !== LEGACY_DEMO);
  const shown = others.length ? others : all;
  return [...shown].sort((a, b) => Number(Boolean(a.public_demo)) - Number(Boolean(b.public_demo)) || String(a.name).localeCompare(String(b.name), 'ar'));
}
