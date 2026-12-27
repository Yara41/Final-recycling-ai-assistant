import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
// A 2x2 red PNG for photo uploads.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANBAEBlCvx2wAAAABJRU5ErkJggg==', 'base64');
import { launch, openApp, profile, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.kill(); });

async function openAgent(backend, opts) {
  const app = await openApp(browser, backend, opts);
  await app.page.locator('.topbar nav').getByRole('button', { name: 'Agent', exact: true }).click();
  return app;
}

test('first visit shows onboarding, then the chat', async () => {
  const { page, state, context } = await openAgent({ profile: null });
  await page.getByRole('button', { name: 'EcoWaste Demo University' }).click();
  await page.getByRole('button', { name: /^faculty member$/i }).click();
  await page.getByRole('button', { name: /start/i }).click();
  await page.getByPlaceholder(/message/i).waitFor();
  const call = state.rpc.find(([fn]) => fn === 'create_profile');
  assert.equal(call[1].p_role, 'faculty');
  await context.close();
});

test('a logged action shows a card with a points badge', async () => {
  const { page, state, context } = await openAgent({
    profile: profile(),
    agent: () => [200, { reply: 'Great job!', conversationId: 'c1', actions: [
      { kind: 'logged', title: 'Logged 1 × Plastic bottle', detail: 'Correctly sorted', points: 10 },
      { kind: 'knowledge', title: 'Checked the recycling guide', points: 0 },
    ] }],
  });
  await page.getByPlaceholder(/message/i).fill('I threw a plastic bottle in the plastic bin');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText('Logged 1 × Plastic bottle').waitFor();
  assert.equal(await page.locator('.action-card .points-badge').count(), 1);
  assert.equal(await page.locator('.action-card .points-badge').first().textContent(), '+10');
  await page.getByText('Great job!').waitFor();
  assert.equal(state.agentCalls[0].lang, 'en');
  await context.close();
});

test('needs_onboarding from the agent returns to onboarding', async () => {
  const { page, context } = await openAgent({
    profile: profile(),
    agent: (_b, state) => { state.profile = null; return [409, { error: 'x', code: 'needs_onboarding' }]; },
  });
  await page.getByPlaceholder(/message/i).fill('hello');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'EcoWaste Demo University' }).waitFor();
  await context.close();
});

test('voice button is hidden when the browser has no speech recognition', async () => {
  const withVoice = await openAgent({ profile: profile() }, { speech: true });
  await withVoice.page.getByPlaceholder(/message/i).waitFor();
  assert.equal(await withVoice.page.getByRole('button', { name: /voice/i }).count(), 1);
  await withVoice.context.close();
  const noVoice = await openAgent({ profile: profile() }, { speech: false });
  await noVoice.page.getByPlaceholder(/message/i).waitFor();
  assert.equal(await noVoice.page.getByRole('button', { name: /voice/i }).count(), 0);
  await noVoice.context.close();
});

test('a photo is resized and sent as JPEG', async () => {
  const { page, state, context } = await openAgent({ profile: profile() });
  await page.getByPlaceholder(/message/i).waitFor();
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    c.getContext('2d').fillRect(0, 0, 3000, 2000);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForFunction(() => document.querySelectorAll('.chat-user').length > 0);
  await page.waitForTimeout(300);
  assert.equal(state.agentCalls[0].mimeType, 'image/jpeg');
  const dims = await page.evaluate((b64) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = 'data:image/jpeg;base64,' + b64; }), state.agentCalls[0].image);
  assert.deepEqual(dims, [1024, 683]);
  await context.close();
});

test('the "agent is working" text stays on one line (Arabic, RTL)', async () => {
  const { page, context } = await openApp(browser, { profile: profile() }, { lang: 'ar' });
  await page.setViewportSize({ width: 1530, height: 800 });
  await page.locator('.topbar nav').getByRole('button', { name: 'الوكيل', exact: true }).click();
  await page.route('**/functions/v1/agent', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: 'تمام', actions: [], conversationId: 'c1' }) });
  });
  await page.getByPlaceholder(/رسالتك/).fill('رميت عبوة ماء في حاوية البلاستيك');
  await page.getByRole('button', { name: 'إرسال', exact: true }).click();
  const box = await page.locator('.loading-text').boundingBox();
  assert.ok(box && box.height < 30, `loading text height ${box?.height}`);
  await context.close();
});

test('My impact shows how many items were verified by photo', async () => {
  const { page, context } = await openAgent({
    profile: profile(),
    impact: { items: 5, est_kg: 0.1, est_co2e_kg: 0.2, points: 30, correct_pct: 100, streak_days: 1, verified_items: 3 },
  });
  await page.getByRole('tab', { name: 'My impact' }).click();
  await page.getByText(/verified by photo/i).waitFor();
  assert.equal(await page.locator('.stat-tile', { hasText: /verified by photo/i }).locator('strong').textContent(), '3');
  await context.close();
});



test('the chat sheet expands to show history and collapses back', async () => {
  const { page, context } = await openAgent({
    profile: profile(),
    agent: (body) => [200, { reply: `Reply to ${body.message}`, conversationId: 'c1', actions: [] }],
  });
  const toggle = page.getByRole('button', { name: /expand chat/i });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  for (const m of ['one', 'two', 'three']) {
    await page.getByPlaceholder(/message/i).fill(m);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByText(`Reply to ${m}`).waitFor();
  }
  // collapsed: only the latest exchange is shown
  assert.equal(await page.getByText('Reply to one').isVisible(), false);
  await toggle.click();
  const collapse = page.getByRole('button', { name: /collapse chat/i });
  assert.equal(await collapse.getAttribute('aria-expanded'), 'true');
  await page.getByText('Reply to one').waitFor();
  await collapse.click();
  await page.getByRole('button', { name: /expand chat/i }).waitFor();
  await context.close();
});

test('the top bar shows my points and adds new ones', async () => {
  const { page, context } = await openAgent({
    profile: profile(),
    impact: { items: 12, est_kg: 0.3, est_co2e_kg: 0.4, points: 120, correct_pct: 90, streak_days: 2, verified_items: 12 },
    agent: () => [200, { reply: 'Nice!', conversationId: 'c1', actions: [{ kind: 'logged', title: 'Logged', points: 10 }] }],
  });
  const chip = page.locator('.points-chip');
  await chip.getByText('120').waitFor();
  await page.getByPlaceholder(/message/i).fill('bottle');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await chip.getByText('130').waitFor();
  await context.close();
});

test('on a 360px phone in Arabic the expanded chat never scrolls sideways', async () => {
  const long = 'هذه رسالة طويلة جداً '.repeat(30) + 'https://example.com/' + 'a'.repeat(120);
  const { page, context } = await openApp(browser, {
    profile: profile(),
    agent: () => [200, { reply: long, conversationId: 'c1', actions: [{ kind: 'logged', title: 'سجّلت 1 × عبوة بلاستيك طويلة الاسم جداً جداً', detail: long.slice(0, 200), points: 10 }] }],
  }, { lang: 'ar' });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('.topbar nav').getByRole('button', { name: 'الوكيل', exact: true }).click();
  await page.getByPlaceholder(/رسالتك/).fill('رميت عبوة');
  await page.getByRole('button', { name: 'إرسال', exact: true }).click();
  await page.locator('.action-card').waitFor();
  await page.getByRole('button', { name: /توسيع المحادثة/ }).click();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= 360, `page is ${width}px wide`);
  await context.close();
});

test('"Your week" replays the last 7 days on the campus and sums them up', async () => {
  const { page, context } = await openAgent({ profile: profile() });
  await page.locator('.campus-agent').first().waitFor();
  await page.clock.install();
  await page.getByRole('tab', { name: 'My impact' }).click();
  await page.getByRole('button', { name: 'Your week on the campus' }).click();
  const replay = page.getByRole('dialog', { name: 'Your week' });
  await replay.waitFor();
  await page.clock.runFor(1000);
  await replay.locator('.replay-day').waitFor();
  await page.clock.runFor(21000);
  await replay.getByText('2 items').waitFor();
  await replay.getByText('50% correctly sorted').waitFor();
  await replay.getByRole('button', { name: 'Close' }).click();
  await replay.waitFor({ state: 'detached' });
  await page.getByPlaceholder(/message/i).waitFor();
  await context.close();
});

test('"Your week" with no activity says so', async () => {
  const { page, context } = await openAgent({
    profile: profile(),
    snapshot: { university: {}, locations: [{ id: 'l1', name: 'A', kind: 'bin_station', faculty: 'Engineering', lat: null, lng: null }], faculties: [], events_7d: [], open_reports: [] },
  });
  await page.getByRole('tab', { name: 'My impact' }).click();
  await page.getByRole('button', { name: 'Your week on the campus' }).click();
  await page.getByText('No activity this week yet').waitFor();
  await context.close();
});

const live = { query: '?3d=1', snap: true, reducedMotion: 'no-preference' };
const reply = (actions) => () => [200, { reply: 'Done.', conversationId: 'c1', actions }];
async function send(page, text) {
  await page.getByPlaceholder(/message/i).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}

const model = (page) => page.locator('.agent-faculty .faculty-model canvas').waitFor({ timeout: 60000 });

test('the faculty model is behind the chat, on the plaza station', async () => {
  const { page, context } = await openAgent({ profile: profile() }, live);
  await model(page);
  await page.locator('.agent-faculty .model-label', { hasText: 'الساحة أمام المدخل' }).waitFor();
  assert.equal(await page.locator('.agent-faculty .model-room').count(), 0, 'no room names behind the chat');
  await context.close();
});

test('a logged card shows +10 over the station', async () => {
  const { page, context } = await openAgent({ profile: profile(), agent: reply([{ kind: 'logged', title: 'Logged 1 × Bottle', bin: 'plastic', points: 10 }]) }, live);
  await model(page);
  await send(page, 'bottle');
  await page.locator('.model-badge.plus').waitFor({ state: 'attached' });
  assert.equal(await page.locator('.model-badge.plus').textContent(), '+10');
  assert.equal(await page.locator('.model-badge.plus').getAttribute('dir'), 'ltr', '+10 keeps its order in Arabic');
  await context.close();
});

test('a logged card for an unknown bin still shows +10', async () => {
  const { page, context } = await openAgent({ profile: profile(), agent: reply([{ kind: 'logged', title: 'Logged', bin: 'glass', points: 10 }]) }, live);
  await model(page);
  await send(page, 'jar');
  await page.locator('.model-badge.plus').waitFor({ state: 'attached' });
  await context.close();
});

test('a report card shows a notice over the station', async () => {
  const { page, context } = await openAgent({ profile: profile(), agent: reply([{ kind: 'report', title: 'Report sent to facilities', location_id: 'l1' }]) }, live);
  await model(page);
  await send(page, 'the bin is full');
  await page.locator('.model-badge.warn').waitFor({ state: 'attached' });
  assert.equal(await page.locator('.model-badge.warn').textContent(), 'Report sent ✓');
  await context.close();
});

test('the camera button opens the photo picker', async () => {
  const { page, context } = await openAgent({ profile: profile() });
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Take a photo', exact: true }).click();
  await chooser;
  await context.close();
});

test('a quick second reply does not leave the report tag stuck', async () => {
  let n = 0;
  const agent = () => (++n === 1
    ? [200, { reply: 'Reported.', conversationId: 'c1', actions: [{ kind: 'report', title: 'Report sent', location_id: 'l1' }] }]
    : [200, { reply: 'Here you go.', conversationId: 'c1', actions: [{ kind: 'knowledge', title: 'Checked the guide' }] }]);
  const { page, context } = await openAgent({ profile: profile(), agent }, live);
  await model(page);
  await send(page, 'the bin is full');
  await page.locator('.model-badge.warn').waitFor({ state: 'attached' });
  await send(page, 'thanks');
  await page.getByText('Here you go.').waitFor();
  await page.locator('.model-badge.warn').waitFor({ state: 'detached', timeout: 12000 });
  await context.close();
});

test('a station QR code opens the agent at that station, and the agent gets the station', async () => {
  const { page, state, context } = await openApp(browser, { profile: profile(), agent: () => [200, { reply: 'تمام.', conversationId: 'c1', actions: [] }] }, { lang: 'ar', query: '?s=zujdemo-entrance' });
  await page.getByText('أنت عند محطة: المدخل الرئيسي').waitFor();
  assert.equal(state.scanToken, 'zujdemo-entrance');
  assert.ok(!new URL(page.url()).searchParams.has('s'), 'the code is removed from the address bar');
  await page.getByPlaceholder(/رسالتك/).fill('أين أضع العبوة؟');
  await page.getByRole('button', { name: 'إرسال', exact: true }).click();
  await page.getByText('تمام.').waitFor();
  assert.equal(state.agentCalls.at(-1).stationId, '00000000-0000-4000-8000-0000000d0101');
  await context.close();
});

test('a proposed station says it gives no full points yet', async () => {
  const proposed = [{ id: '00000000-0000-4000-8000-0000000d0103', name: 'مختبرات الحاسوب', floor: 'الطابق الأول', status: 'proposed', materials: ['paper'] }];
  const { page, context } = await openApp(browser, { profile: profile(), stations: proposed }, { lang: 'ar', query: '?s=zujdemo-labs' });
  await page.getByText(/موقع مقترح لم تُوضع فيه الحاويات بعد/).waitFor();
  await context.close();
});

test('an unknown station code is reported instead of failing silently', async () => {
  const { page, state, context } = await openApp(browser, { profile: profile(), scanError: true, agent: () => [200, { reply: 'تمام.', conversationId: 'c1', actions: [] }] }, { lang: 'ar', query: '?s=old-code-123' });
  await page.getByRole('alert').getByText(/لم نتعرّف على رمز المحطة/).waitFor();
  await page.getByPlaceholder(/رسالتك/).fill('مرحبا');
  await page.getByRole('button', { name: 'إرسال', exact: true }).click();
  await page.getByText('تمام.').waitFor();
  assert.equal(state.agentCalls.at(-1).stationId ?? null, null, 'no station is sent after a failed scan');
  await context.close();
});

test('joining lists the real university first, marks the demo copy and hides the old demo', async () => {
  const universities = [
    { id: '00000000-0000-4000-8000-000000000001', name: 'EcoWaste Demo University', public_demo: true },
    { id: '00000000-0000-4000-8000-0000000000d1', name: 'جامعة الزيتونة – نسخة العرض', public_demo: true },
    { id: '00000000-0000-4000-8000-0000000000a1', name: 'جامعة الزيتونة الأردنية', public_demo: false },
  ];
  const { page, context } = await openApp(browser, { profile: null, universities }, { lang: 'ar' });
  await page.locator('.topbar nav').getByRole('button', { name: 'الوكيل', exact: true }).click();
  const list = page.locator('.choice-list .choice');
  await list.first().waitFor();
  assert.deepEqual(await list.allInnerTexts(), ['جامعة الزيتونة الأردنية', 'جامعة الزيتونة – نسخة العرض\nنسخة تجريبية']);
  await page.getByText(/النسخة التجريبية للعرض والتجربة فقط/).waitFor();
  await context.close();
});

test('a photo in a reopened conversation shows as a photo chip, not [صورة]', async () => {
  const { page, context } = await openApp(browser, {
    profile: profile(),
    conversations: [{ id: 'c9', title: 'غلاف شوكولاتة', updated_at: '2026-12-27T10:00:00Z' }],
    messages: [
      { id: 1, role: 'user', content: '[صورة]', actions: [] },
      { id: 2, role: 'assistant', content: 'هذا غلاف شوكولاتة.', actions: [] },
    ],
  }, { lang: 'ar' });
  await page.locator('.topbar nav').getByRole('button', { name: 'الوكيل', exact: true }).click();
  await page.getByRole('button', { name: 'المحادثات', exact: true }).click();
  await page.getByRole('button', { name: /غلاف شوكولاتة/ }).click();
  await page.getByText('هذا غلاف شوكولاتة.').waitFor();
  await page.locator('.chat-photo-chip').getByText('صورة مرسلة').waitFor();
  assert.equal(await page.getByText('[صورة]').count(), 0);
  await context.close();
});

test('a photo sent on this device shows again when its conversation is reopened', async () => {
  const now = () => new Date().toISOString();
  const backend = {
    profile: profile(),
    agent: () => [200, { reply: 'هذا غلاف شوكولاتة.', conversationId: 'c7', actions: [] }],
    conversations: [{ id: 'c7', title: 'غلاف شوكولاتة', updated_at: now() }],
    messages: [],
  };
  const { page, context } = await openApp(browser, backend, { lang: 'ar' });
  await page.locator('.topbar nav').getByRole('button', { name: 'الوكيل', exact: true }).click();
  await page.locator('input[type=file]').first().setInputFiles({ name: 'item.png', mimeType: 'image/png', buffer: PNG });
  await page.getByText('هذا غلاف شوكولاتة.').waitFor();
  await page.waitForFunction(() => (localStorage.getItem('eco_chat_photos') ?? '').includes('c7'));
  // What the server keeps: the placeholder, saved a moment later.
  backend.messages = [
    { id: 1, role: 'user', content: '[صورة]', actions: [], created_at: now() },
    { id: 2, role: 'assistant', content: 'هذا غلاف شوكولاتة.', actions: [], created_at: now() },
  ];
  await page.reload();
  await page.locator('.topbar nav').getByRole('button', { name: 'الوكيل', exact: true }).click();
  await page.getByRole('button', { name: 'المحادثات', exact: true }).click();
  await page.getByRole('button', { name: /غلاف شوكولاتة/ }).click();
  await page.getByText('هذا غلاف شوكولاتة.').waitFor();
  const img = page.locator('.user-message-text img.chat-msg-image');
  await img.waitFor();
  assert.ok(await img.evaluate((i) => i.complete && i.naturalWidth > 0), 'the photo is shown');
  assert.equal(await page.locator('.chat-photo-chip').count(), 0);
  await context.close();
});
