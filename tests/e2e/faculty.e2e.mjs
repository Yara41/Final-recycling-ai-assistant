import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, profile, startServer, STATIONS } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.kill(); });

const toFaculty = (page, lang = 'ar') => page.getByRole('navigation').getByRole('button', { name: lang === 'en' ? 'Faculty' : 'الكلية' }).click();

test('faculty page lists stations and switches the tour', async () => {
  const { page, context } = await openApp(browser, { profile: profile() }, { lang: 'ar' });
  await toFaculty(page);
  await page.locator('.station-card').first().waitFor();
  assert.equal(await page.locator('.station-card').count(), STATIONS.length);
  const frame = page.locator('iframe.faculty-tour');
  assert.match(await frame.getAttribute('src'), /m=AbQNVxxUzHQ/);
  assert.equal(await frame.getAttribute('title'), 'جولة افتراضية في كلية الأعمال');
  await page.getByRole('button', { name: /الكافتيريا/ }).click();
  assert.match(await frame.getAttribute('src'), /ss=7/);
  await page.getByText('مقترحة').first().waitFor();
  assert.ok(await page.getByRole('link', { name: /افتح الجولة في نافذة جديدة/ }).count() >= 1);
  await context.close();
});

test('qr link records a scan and opens the agent with the station', async () => {
  const { page, state, context } = await openApp(browser, { profile: profile() }, { lang: 'ar', query: '?s=zujdemo-entrance' });
  await page.getByText('أنت عند محطة: المدخل الرئيسي').waitFor();
  assert.ok(state.rpc.some(([fn, body]) => fn === 'record_station_scan' && body.p_token === 'zujdemo-entrance'));
  assert.equal(new URL(page.url()).searchParams.get('s'), null, 'the token is removed from the address');
  await page.getByPlaceholder(/رسالتك/).fill('رميت عبوة');
  await page.getByRole('button', { name: 'إرسال', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.chat-message').length >= 2);
  assert.equal(state.agentCalls[0].stationId, STATIONS[0].id);
  await context.close();
});

test('qr scan before onboarding is applied after it', async () => {
  const { page, state, context } = await openApp(browser, { profile: null }, { lang: 'en', query: '?s=zujdemo-entrance' });
  await page.getByRole('button', { name: /EcoWaste Demo University/ }).click();
  await page.getByRole('button', { name: 'Student' }).click();
  await page.getByRole('button', { name: /Start/ }).click();
  await page.getByText('You are at station: المدخل الرئيسي').waitFor();
  const order = state.rpc.map(([fn]) => fn).filter((fn) => ['create_profile', 'record_station_scan'].includes(fn));
  assert.deepEqual(order, ['create_profile', 'record_station_scan']);
  await context.close();
});

test('officials see fill estimates and the QR sheet, students do not', async () => {
  let { page, context } = await openApp(browser, { profile: profile('facilities') }, { lang: 'ar' });
  await toFaculty(page);
  await page.getByText('12.5 كغ').waitFor();
  await page.getByRole('button', { name: 'ورقة رموز QR' }).click();
  await page.locator('.qr-page').first().waitFor();
  assert.equal(await page.locator('.qr-page').count(), STATIONS.length);
  assert.equal(await page.locator('.qr-page svg').count(), STATIONS.length);
  await context.close();

  ({ page, context } = await openApp(browser, { profile: profile('student') }, { lang: 'ar' }));
  await toFaculty(page);
  await page.locator('.station-card').first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'ورقة رموز QR' }).count(), 0);
  assert.equal(await page.getByText('12.5 كغ').count(), 0);
  await context.close();
});

for (const lang of ['ar', 'en']) {
  for (const w of [360, 390, 1366]) {
    test(`no sideways scroll on the faculty page at ${w}px (${lang})`, async () => {
      const { page, context } = await openApp(browser, { profile: profile() }, { lang, viewport: { width: w, height: 800 } });
      await toFaculty(page, lang);
      await page.locator('.station-card').first().waitFor();
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(sw <= w, `page is ${sw}px wide`);
      await context.close();
    });
  }
}
