import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, pickups, profile, staffProfile, startServer } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.kill(); });

const REPORT = { sent: 5, acknowledged: 3, median_ack_hours: 6, on_time_pct: 67, missed: 1, open: 1, escalated: 1, kg_by_material: { paper: 42, plastic: 18, metal: 6 }, sorting_accuracy_pct: 74 };

const useCode = (page) => page.getByRole('button', { name: 'رمز على البريد' }).click();

async function signIn(page, email = 'owner@zuj.jo') {
  await useCode(page);
  await page.getByLabel('البريد الإلكتروني').fill(email);
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await page.getByLabel('رمز التحقق').fill('123456');
  await page.getByRole('button', { name: 'تحقّق ودخول' }).click();
}

const staffBackend = (role, extra = {}) => ({ invitedProfile: staffProfile(role), pickups: pickups(), report: REPORT, providers: [{ id: 'prov-1', name: 'شركة النظافة (تجريبية)', whatsapp: '962791234567' }], ...extra });

test('staff signs in with an email code and lands in operations', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('admin'), { lang: 'ar', query: '?staff' });
  await signIn(page);
  await page.getByRole('heading', { name: 'إدارة الاستلام والمتابعة' }).waitFor();
  await page.getByRole('note').getByText(/بيانات تجريبية/).waitFor();
  assert.equal(state.otp, 'owner@zuj.jo');
  assert.ok(state.rpc.some(([fn]) => fn === 'redeem_staff_invite'));
  await page.getByText('حاوية الورق ممتلئة عند المدخل الرئيسي.').waitFor();
  await page.getByText('متأخر').first().waitFor();
  await page.getByText('إلى فريق المرافق: لم تؤكد الشركة طلب الورق رغم التذكير.').waitFor();
  const wa = await page.getByRole('link', { name: /واتساب/ }).first().getAttribute('href');
  assert.match(wa, /^https:\/\/wa\.me\/962791234567\?text=/);
  await page.getByRole('button', { name: 'شغّل الوكيل الآن' }).click();
  await page.waitForFunction(() => true);
  await page.getByText(/طلبات جديدة: 1/).waitFor();
  await context.close();
});

test('staff signs in with a password, with no email sent', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('admin'), { lang: 'ar', query: '?staff' });
  await page.getByLabel('البريد الإلكتروني').fill('Owner@ZUJ.jo ');
  await page.getByLabel('كلمة المرور').fill('wrong');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.getByRole('alert').getByText('البريد الإلكتروني أو كلمة المرور غير صحيحة.').waitFor();
  await page.getByLabel('كلمة المرور').fill('demo-pass-2026');
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.getByRole('heading', { name: 'إدارة الاستلام والمتابعة' }).waitFor();
  assert.equal(state.passwordEmail, 'owner@zuj.jo');
  assert.equal(state.otp, undefined, 'no email was requested');
  assert.ok(state.rpc.some(([fn]) => fn === 'redeem_staff_invite'));
  await context.close();
});

test('a longer email code (8 digits) is sent whole', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('admin'), { lang: 'ar', query: '?staff' });
  await useCode(page);
  await page.getByLabel('البريد الإلكتروني').fill('owner@zuj.jo');
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await page.getByLabel('رمز التحقق').fill('90936127');
  await page.getByRole('button', { name: 'تحقّق ودخول' }).click();
  await page.getByRole('heading', { name: 'إدارة الاستلام والمتابعة' }).waitFor();
  assert.equal(state.verifyToken, '90936127');
  await context.close();
});

test('a code from an earlier email can be used without sending a new one', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('admin'), { lang: 'ar', query: '?staff' });
  await useCode(page);
  await page.getByLabel('البريد الإلكتروني').fill('owner@zuj.jo');
  await page.getByRole('button', { name: 'لدي رمز من رسالة سابقة' }).click();
  await page.getByLabel('رمز التحقق').fill('123456');
  await page.getByRole('button', { name: 'تحقّق ودخول' }).click();
  await page.getByRole('heading', { name: 'إدارة الاستلام والمتابعة' }).waitFor();
  assert.equal(state.otp, undefined, 'no new email was requested');
  assert.equal(state.verifyToken, '123456');
  await context.close();
});

test('a wrong code shows a clear message', async () => {
  const { page, context } = await openApp(browser, staffBackend('admin', { badCode: true }), { lang: 'ar', query: '?staff' });
  await useCode(page);
  await page.getByLabel('البريد الإلكتروني').fill('owner@zuj.jo');
  await page.getByRole('button', { name: 'أرسل الرمز' }).click();
  await page.getByLabel('رمز التحقق').fill('000000');
  await page.getByRole('button', { name: 'تحقّق ودخول' }).click();
  await page.getByRole('alert').getByText('الرمز غير صحيح أو انتهت صلاحيته.').waitFor();
  await context.close();
});

test('provider acknowledges and records weight', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('provider'), { lang: 'ar', query: '?staff' });
  await signIn(page, 'co@clean.jo');
  await page.getByRole('heading', { name: 'طلبات الاستلام' }).waitFor();
  await page.getByRole('button', { name: 'تم استلام الطلب' }).click();
  await page.waitForFunction(() => !document.querySelector('[data-request="req-1"] .ack'));
  await page.getByLabel('الوزن بالكيلوغرام').fill('35');
  await page.getByRole('button', { name: 'تم الجمع' }).click();
  await page.getByText('35 كغ').waitFor();
  const calls = state.rpc.filter(([fn]) => fn.startsWith('provider_'));
  assert.deepEqual(calls.map(([fn]) => fn), ['provider_acknowledge', 'provider_collect']);
  assert.equal(calls[1][1].p_weight_kg, 35);
  assert.equal(await page.getByRole('button', { name: 'شغّل الوكيل الآن' }).count(), 0, 'the company has no operations controls');
  assert.equal(await page.getByText(/إلى فريق المرافق/).count(), 0, 'notes to officials are not shown to the company');
  await context.close();
});

test('the weight must be between 0 and 5000 kg', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('provider'), { lang: 'ar', query: '?staff' });
  await signIn(page, 'co@clean.jo');
  await page.getByLabel('الوزن بالكيلوغرام').fill('0');
  await page.getByRole('button', { name: 'تم الجمع' }).click();
  await page.getByRole('alert').getByText('أدخل وزناً بين 0 و5000 كغ.').waitFor();
  assert.ok(!state.rpc.some(([fn]) => fn === 'provider_collect'));
  await context.close();
});

test('admin sees provider report numbers', async () => {
  const { page, context } = await openApp(browser, staffBackend('admin', { summary: 'أداء الشركة مقبول مع تأخر في طلب واحد.' }), { lang: 'ar', query: '?staff' });
  await signIn(page);
  await page.getByRole('tab', { name: 'أداء الشركة' }).click();
  await page.getByText('67٪').waitFor();
  await page.getByText('أداء الشركة مقبول مع تأخر في طلب واحد.').waitFor();
  await page.getByText('دليل لفئة النفايات في تصنيف GreenMetric').waitFor();
  await page.getByText('42 كغ').first().waitFor();
  await context.close();
});

test('student is sent away from the staff area', async () => {
  const { page, context } = await openApp(browser, { invitedProfile: null, staffProfile: profile('student') }, { lang: 'ar', query: '?staff' });
  await signIn(page, 'someone@x.jo');
  await page.getByRole('alert').getByText('لا توجد دعوة لهذا البريد الإلكتروني.').waitFor();
  assert.equal(await page.getByRole('heading', { name: 'إدارة الاستلام والمتابعة' }).count(), 0);
  await context.close();
});

test('admin invites a provider by email', async () => {
  const { page, state, context } = await openApp(browser, staffBackend('admin'), { lang: 'ar', query: '?staff' });
  await signIn(page);
  await page.getByRole('tab', { name: 'الفريق' }).click();
  await page.getByLabel('بريد المدعو').fill('co@clean.jo');
  await page.getByLabel('الدور', { exact: true }).selectOption('provider');
  await page.getByLabel('الشركة', { exact: true }).selectOption('prov-1');
  await page.getByRole('button', { name: 'أرسل الدعوة' }).click();
  await page.getByText('أُرسلت الدعوة.').waitFor();
  const call = state.rpc.find(([fn]) => fn === 'create_staff_invite');
  assert.deepEqual(call[1], { p_email: 'co@clean.jo', p_role: 'provider', p_provider: 'prov-1' });
  await context.close();
});

for (const [lang, w] of [['ar', 360], ['ar', 390], ['ar', 1366], ['en', 360]]) {
  test(`no sideways scroll on staff pages at ${w}px (${lang})`, async () => {
    const { page, context } = await openApp(browser, staffBackend('admin'), { lang, query: '?staff', viewport: { width: w, height: 800 } });
    await page.locator('input[type="email"]').fill('owner@zuj.jo');
    await page.locator('input[type="password"]').fill('demo-pass-2026');
    await page.locator('form button[type="submit"]').click();
    await page.locator('.ops-request').first().waitFor();
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click();
      await page.waitForTimeout(150);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= w, `${await tab.textContent()}: page is ${sw}px wide`);
    }
    await context.close();
  });
}
