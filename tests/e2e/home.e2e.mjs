import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, profile, startServer, STATIONS } from './harness.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.kill(); });

const live = { query: '?3d=1', reducedMotion: 'no-preference' };

test('home is the Faculty of Business with its stations listed by floor', async () => {
  const { page, context } = await openApp(browser, {}, { lang: 'ar', query: '?3d=0' });
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /أين تفرز نفاياتك في الكلية/);
  const nav = page.getByRole('navigation', { name: 'محطات الفرز' });
  await nav.getByRole('button', { name: /الكافتيريا/ }).waitFor();
  // The built-in six stations show at once; the university's own list replaces them when it arrives.
  await page.waitForFunction((n) => document.querySelectorAll('.home3d-station').length === n, STATIONS.length);
  assert.match(await nav.textContent(), /الطابق الأرضي.*الطابق الأول/s);
  assert.equal(await page.locator('main.home3d').getAttribute('data-renderer'), 'still');
  assert.equal(await page.locator('.home3d-still img').getAttribute('alt'), 'واجهة كلية الأعمال في جامعة الزيتونة الأردنية');
  await context.close();
});

test('the live model draws the building, labels the stations and opens floor by floor', async () => {
  const { page, context } = await openApp(browser, {}, { lang: 'ar', ...live });
  await page.locator('.faculty-model canvas').waitFor({ timeout: 30000 });
  assert.equal(await page.locator('.model-label').count(), STATIONS.length);
  const home = page.locator('main.home3d');
  assert.equal(await home.getAttribute('data-open'), 'false');
  await page.waitForFunction(() => document.querySelector('main.home3d')?.dataset.open === 'true', null, { timeout: 9000 });
  await page.getByRole('button', { name: 'المبنى من الخارج' }).click();
  assert.equal(await home.getAttribute('data-open'), 'false');
  await page.getByRole('button', { name: 'داخل الطوابق' }).click();
  assert.equal(await home.getAttribute('data-open'), 'true');
  await context.close();
});

test('reduced motion keeps the faculty still, with the same stations', async () => {
  const { page, context } = await openApp(browser, {}, { lang: 'ar', reducedMotion: 'reduce' });
  await page.getByRole('button', { name: /المدخل الرئيسي/ }).waitFor();
  assert.equal(await page.locator('main.home3d').getAttribute('data-renderer'), 'still');
  assert.equal(await page.locator('canvas').count(), 0);
  await context.close();
});

test('a station card shows its bins and sends the agent a question about it', async () => {
  const { page, context } = await openApp(browser, { profile: profile() }, { lang: 'ar', query: '?3d=0' });
  await page.getByRole('navigation', { name: 'محطات الفرز' }).getByRole('button', { name: /الكافتيريا/ }).click();
  const card = page.locator('.home3d-card');
  await card.getByRole('heading', { name: 'الكافتيريا' }).waitFor();
  assert.equal(await card.locator('.home3d-bins li').count(), 4);
  assert.match(await card.textContent(), /الورق والكرتون.*البلاستيك.*المعادن.*النفايات العامة/s);
  const tour = await card.getByRole('link', { name: 'افتح الجولة الافتراضية' }).getAttribute('href');
  assert.match(tour, /^https:\/\/my\.matterport\.com\/show\/\?m=AbQNVxxUzHQ/);
  assert.match(tour, /ss=7/);
  await card.getByRole('button', { name: 'اسأل الوكيل عن هذه المحطة' }).click();
  const input = page.getByRole('textbox').first();
  await input.waitFor();
  assert.match(await input.inputValue(), /محطة الفرز «الكافتيريا» \(الطابق الأرضي\)/);
  await context.close();
});

test('a proposed station says so, and closing the card brings the list back', async () => {
  const { page, context } = await openApp(browser, {}, { lang: 'ar', query: '?3d=0' });
  await page.getByRole('button', { name: /مختبرات الحاسوب/ }).click();
  await page.locator('.home3d-card').getByText('موقع مقترح').waitFor();
  await page.getByRole('button', { name: 'إغلاق' }).click();
  await page.getByRole('navigation', { name: 'محطات الفرز' }).waitFor();
  await context.close();
});

test('the English home reads left to right', async () => {
  const { page, context } = await openApp(browser, {}, { lang: 'en', query: '?3d=0' });
  assert.match(await page.getByRole('heading', { level: 1 }).textContent(), /Where do you sort your waste/);
  await page.getByRole('navigation', { name: 'Sorting stations' }).waitFor();
  await context.close();
});

for (const [lang, w] of [['ar', 360], ['ar', 390], ['ar', 1366], ['en', 360]]) {
  test(`no sideways scroll on the home page at ${w}px (${lang})`, async () => {
    const { page, context } = await openApp(browser, { profile: profile() }, { lang, ...live, viewport: { width: w, height: 760 } });
    await page.locator('.faculty-model canvas').waitFor({ timeout: 30000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`);
    await page.locator('.home3d-station').first().click();
    await page.locator('.home3d-card').waitFor();
    const box = await page.locator('.home3d-card').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= w + 0.5, 'the card fits the screen');
    await context.close();
  });
}
