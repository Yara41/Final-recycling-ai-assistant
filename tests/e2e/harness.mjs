// Starts `vite preview` on the built site and gives each test a page whose Supabase
// calls (Auth, PostgREST, Edge Functions) are answered by an in-test fake backend.
// Build first:  npm run build   (needs VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

export const BASE = 'http://localhost:4173';
export const UNI = { id: '00000000-0000-4000-8000-000000000001', name: 'EcoWaste Demo University', country: 'AE' };

export function profile(role = 'student') {
  return {
    role, faculty: 'Engineering', display_name: 'Test', university_id: UNI.id,
    universities: { ...UNI, default_language: 'en', bins: [] },
  };
}

export async function startServer() {
  const proc = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(BASE)).ok) return proc; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  proc.kill();
  throw new Error('vite preview did not start (did you run npm run build?)');
}

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

// backend: { profile: object|null, agent: (body) => [status, json], stats, insights, reports, impact, board }
export const SNAPSHOT = {
  university: {
    id: UNI.id, name: UNI.name,
    bins: [
      { id: 'general', label_ar: 'نفايات عامة', label_en: 'General waste', color: '#6b7280', accepts: ['general', 'organic'] },
      { id: 'plastic', label_ar: 'بلاستيك', label_en: 'Plastic', color: '#2563eb', accepts: ['plastic'] },
      { id: 'paper', label_ar: 'ورق وكرتون', label_en: 'Paper & cardboard', color: '#16a34a', accepts: ['paper'] },
      { id: 'metal', label_ar: 'معادن', label_en: 'Metals', color: '#ca8a04', accepts: ['metal'] },
      { id: 'drop_off', label_ar: 'نقطة تسليم خاصة', label_en: 'Special drop-off point', color: '#dc2626', accepts: ['glass', 'hazardous'] },
    ],
  },
  locations: [
    { id: 'l1', name: 'Engineering cafeteria', kind: 'bin_station', faculty: 'Engineering', lat: 25.1012, lng: 55.1621 },
    { id: 'l2', name: 'Business lobby', kind: 'bin_station', faculty: 'Business', lat: 25.1021, lng: 55.161 },
    { id: 'l3', name: 'Medicine entrance', kind: 'bin_station', faculty: 'Medicine', lat: 25.103, lng: 55.1632 },
    { id: 'l4', name: 'Battery drop-off', kind: 'drop_off', faculty: null, lat: null, lng: null },
  ],
  faculties: [
    { faculty: 'Engineering', points_30d: 300, items_30d: 60, correct_rate_30d: 0.55, wrong_items_30d: 27 },
    { faculty: 'Business', points_30d: 200, items_30d: 25, correct_rate_30d: 0.9, wrong_items_30d: 2 },
    { faculty: 'Medicine', points_30d: 90, items_30d: 12, correct_rate_30d: 0.8, wrong_items_30d: 2 },
  ],
  events_7d: [
    { created_at: '2026-11-01T10:00:00Z', location_id: 'l1', faculty: 'Engineering', category: 'plastic', correct_bin: true, verification: 'photo', quantity: 1 },
    { created_at: '2026-10-29T10:00:00Z', location_id: 'l2', faculty: 'Business', category: 'general', correct_bin: false, verification: 'photo', quantity: 1 },
  ],
  open_reports: [{ location_id: 'l1', issue: 'contaminated', contamination_pct: 45 }],
};

// The Faculty of Business stations of the ZUJ demo tenant, as stations_public returns them.
export const ZUJ_DEMO = '00000000-0000-4000-8000-0000000000d1';
export const STATIONS = [
  { id: '00000000-0000-4000-8000-0000000d0101', name: 'المدخل الرئيسي', floor: 'الطابق الأرضي', status: 'active', tour_url: null, photo: null, materials: ['paper', 'plastic', 'metal'] },
  { id: '00000000-0000-4000-8000-0000000d0102', name: 'الكافتيريا', floor: 'الطابق الأرضي', status: 'active', tour_url: 'https://my.matterport.com/show/?m=AbQNVxxUzHQ&ss=7&sr=-1.2,.4', photo: null, materials: ['paper', 'plastic', 'metal'] },
  { id: '00000000-0000-4000-8000-0000000d0103', name: 'مختبرات الحاسوب', floor: 'الطابق الأول', status: 'proposed', tour_url: null, photo: null, materials: ['paper', 'plastic', 'metal'] },
  { id: '00000000-0000-4000-8000-0000000d0107', name: 'الساحة أمام المدخل', floor: 'خارج المبنى', status: 'active', tour_url: null, photo: null, materials: ['paper', 'plastic', 'metal'] },
];

// Staff and company profiles of the ZUJ demo tenant.
export function staffProfile(role = 'admin') {
  return {
    role, university_id: ZUJ_DEMO, provider_id: role === 'provider' ? 'prov-1' : null,
    universities: { id: ZUJ_DEMO, name: 'جامعة الزيتونة – نسخة العرض', public_demo: true }, providers: role === 'provider' ? { name: 'شركة النظافة (تجريبية)' } : null,
  };
}

export function pickups() {
  const h = (n) => new Date(Date.now() - n * 3600_000).toISOString();
  return [
    { id: 'req-1', material: 'paper', reason: 'full_report', status: 'requested', est_kg: 19.6, station_ids: [STATIONS[0].id], requested_at: h(30), ack_due_at: h(6), collect_due_at: h(-42), ack_at: null, reminded_at: h(5), escalated_at: null, collected_at: null, weight_kg: null, message_ar: 'حاوية الورق ممتلئة عند المدخل الرئيسي.', note: null, providers: { name: 'شركة النظافة (تجريبية)', whatsapp: '962791234567' }, pickup_notes: [{ kind: 'escalated', message_ar: 'إلى فريق المرافق: لم تؤكد الشركة طلب الورق رغم التذكير.', created_at: h(1) }] },
    { id: 'req-2', material: 'metal', reason: 'threshold', status: 'collected', est_kg: 4.1, station_ids: [], requested_at: h(300), ack_due_at: h(276), collect_due_at: h(228), ack_at: h(290), reminded_at: null, escalated_at: null, collected_at: h(250), weight_kg: 6, message_ar: 'بلغت كمية المعادن الحد.', note: null, providers: { name: 'شركة النظافة (تجريبية)', whatsapp: null } },
  ];
}

export async function openApp(browser, backend, { speech = true, lang = 'en', reducedMotion = 'reduce', query = '', viewport, snap = false, device } = {}) {
  const context = await browser.newContext({ ...(device ?? {}), reducedMotion, ...(viewport ? { viewport } : {}) });
  const page = await context.newPage();
  const state = { profile: backend.profile ?? null, agentCalls: [], rpc: [] };
  await page.addInitScript(({ speech, lang, snap }) => {
    localStorage.setItem('eco_lang', lang);
    if (snap) window.__snap = 1;
    if (!speech) { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; }
    else if (!window.SpeechRecognition && !window.webkitSpeechRecognition) {
      window.webkitSpeechRecognition = class { start() {} stop() {} };
    }
  }, { speech, lang, snap });

  // Auth: an anonymous session by default; a password or an email code (otp + verify) signs a staff member in.
  state.authUser = { id: 'u1', aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {} };
  await page.route('**/auth/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/otp')) { state.otp = route.request().postDataJSON?.()?.email; return json(route, {}); }
    if (url.includes('/auth/v1/verify')) {
      const body = route.request().postDataJSON?.() ?? {};
      state.verifyToken = body.token;
      if (backend.badCode && body.token !== '123456') return json(route, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403);
      state.authUser = { id: 's1', aud: 'authenticated', role: 'authenticated', email: body.email, is_anonymous: false, app_metadata: { provider: 'email' }, user_metadata: {} };
      state.profile = backend.staffProfile ?? state.profile;
    }
    if (url.includes('grant_type=password')) {
      const body = route.request().postDataJSON?.() ?? {};
      state.passwordEmail = body.email;
      if (body.password !== (backend.password ?? 'demo-pass-2026')) {
        return json(route, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      }
      state.authUser = { id: 's1', aud: 'authenticated', role: 'authenticated', email: body.email, is_anonymous: false, app_metadata: { provider: 'email' }, user_metadata: {} };
      state.profile = backend.staffProfile ?? state.profile;
    }
    if (url.includes('/auth/v1/user')) return json(route, state.authUser);
    if (url.includes('/auth/v1/logout')) return route.fulfill({ status: 204 });
    return json(route, {
      access_token: 'tok', refresh_token: 'ref', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: state.authUser,
    });
  });
  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    const body = route.request().postDataJSON?.() ?? null;
    if (url.includes('/rpc/')) {
      const fn = url.split('/rpc/')[1].split('?')[0];
      state.rpc.push([fn, body]);
      if (fn === 'create_profile') { state.profile = profile(body.p_role); return json(route, state.profile); }
      if (fn === 'faculty_leaderboard') return json(route, backend.board ?? []);
      if (fn === 'university_stats') return json(route, backend.stats ?? { totals: {} });
      if (fn === 'stations_public') return json(route, backend.stations ?? STATIONS);
      if (fn === 'station_qr_tokens') return json(route, (backend.stations ?? STATIONS).map((x, i) => ({ ...x, qr_token: `tok-${i}` })));
      if (fn === 'station_accumulation') return json(route, backend.accumulation ?? [{ location_id: STATIONS[0].id, material: 'paper', est_kg: 12.5 }]);
      if (fn === 'record_station_scan') {
        if (!state.profile) return json(route, { message: 'no_profile' }, 400);
        state.scanToken = body.p_token;
        if (backend.scanError) return json(route, { message: 'invalid_station' }, 400);
        const st = (backend.stations ?? STATIONS)[0];
        return json(route, { location_id: st.id, name: st.name, floor: st.floor, status: st.status, university_id: UNI.id });
      }
      if (fn === 'my_game_progress') return json(route, backend.progress ?? null);
      if (fn === 'game_ranking') return json(route, backend.ranking ?? []);
      if (fn === 'current_campaign') return json(route, backend.campaign ?? null);
      if (fn === 'record_game_answer') return json(route, { counted: true });
      if (fn === 'redeem_staff_invite') {
        if (!backend.invitedProfile) return json(route, { message: 'invalid_invite' }, 400);
        state.profile = backend.invitedProfile;
        return json(route, state.profile);
      }
      if (fn === 'provider_acknowledge' || fn === 'provider_collect') {
        const row = (backend.pickups ?? []).find((r) => r.id === body.p_request);
        if (row) Object.assign(row, fn === 'provider_acknowledge' ? { status: 'acknowledged', ack_at: new Date().toISOString() } : { status: 'collected', weight_kg: body.p_weight_kg, collected_at: new Date().toISOString() });
        return json(route, row ?? {});
      }
      if (fn === 'provider_report') return json(route, backend.report ?? {});
      if (fn === 'list_staff') return json(route, backend.staff ?? []);
      if (fn === 'list_invites') return json(route, backend.invites ?? []);
      if (fn === 'create_staff_invite') return json(route, 'inv-1');
      if (fn === 'add_provider') return json(route, 'prov-2');
      if (fn === 'request_pickup') return json(route, 'req-new');
      if (fn === 'campus_snapshot') {
        if (backend.snapshotError) return json(route, { message: 'boom' }, 500);
        return json(route, backend.snapshot ?? SNAPSHOT);
      }
      return json(route, {});
    }
    if (url.includes('/profiles')) return json(route, state.profile ? [state.profile] : []);
    if (url.includes('/universities')) return json(route, backend.universities ?? [UNI]);
    if (url.includes('/conversations')) return json(route, backend.conversations ?? []);
    if (url.includes('/messages')) return json(route, backend.messages ?? []);
    if (url.includes('/my_impact')) return json(route, [backend.impact ?? { items: 0, est_kg: 0, est_co2e_kg: 0, points: 0, correct_pct: 0, streak_days: 0 }]);
    if (url.includes('/insights')) return json(route, backend.insights ?? []);
    if (url.includes('/bin_reports')) return json(route, backend.reports ?? []);
    if (url.includes('/pickup_requests')) {
      // Notes to officials are only returned when the query embeds them (as Postgres RLS would also hide them).
      const withNotes = decodeURIComponent(url).includes('pickup_notes(');
      return json(route, (backend.pickups ?? []).map(({ pickup_notes: notes, ...r }) => (withNotes ? { ...r, pickup_notes: notes ?? [] } : r)));
    }
    if (url.includes('/providers')) return json(route, backend.providers ?? []);
    if (url.includes('/campaigns')) return json(route, backend.campaigns ?? []);
    return json(route, []);
  });
  await page.route('**/functions/v1/operations', async (route) => {
    const body = route.request().postDataJSON() ?? {};
    state.operationsCalls = [...(state.operationsCalls ?? []), body];
    return json(route, body.action === 'report_summary' ? { text: backend.summary ?? 'ملخّص أداء الشركة.' } : { created: 1, reminded: 0, escalated: 0, missed: 0 });
  });
  await page.route('**/functions/v1/agent', async (route) => {
    const body = route.request().postDataJSON();
    state.agentCalls.push(body);
    const [status, payload] = backend.agent ? backend.agent(body, state) : [200, { reply: 'ok', actions: [], conversationId: 'c1' }];
    return json(route, payload, status);
  });
  // The real Matterport tour is not loaded in tests.
  await page.route('**://my.matterport.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>tour</body></html>' }));
  await page.goto(BASE + query);
  return { page, state, context };
}

export async function launch() {
  return chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
}
