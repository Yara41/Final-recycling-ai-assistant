import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openApp, profile, startServer } from './harness.mjs';
import { BANK } from '../../src/pages/game/items.js';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); server?.kill(); });

const BIN_AR = { general: 'نفايات عامة', paper: 'ورق وكرتون', plastic: 'بلاستيك', metal: 'معادن' };
const BIN_EN = { general: 'General waste', paper: 'Paper & cardboard', plastic: 'Plastic', metal: 'Metals' };
const MODE = { daily: { ar: 'تحدّي اليوم', en: "Today's challenge" }, practice: { ar: 'تدريب', en: 'Practice' }, baseline: { ar: 'اختبار المستوى', en: 'Level test' } };

async function openGame(lang = 'ar', opts = {}, backend = {}, mode = 'practice') {
  const app = await openApp(browser, backend, { lang, ...opts });
  await app.page.getByRole('navigation').getByRole('button', { name: lang === 'ar' ? 'لعبة الفرز' : 'Sorting game' }).click();
  await app.page.locator('.game').waitFor();
  if (mode) await app.page.getByRole('button', { name: MODE[mode][lang] }).click();
  return app;
}
async function waitRound(page, n) {
  await page.waitForFunction((n) => document.querySelector('.game')?.dataset.round === String(n), n, { timeout: 15000 });
}
// The item on screen and the bin it belongs in.
async function currentItem(page, lang) {
  const name = (await page.locator('.game-item b').textContent()).trim();
  return BANK.find((i) => i.name[lang] === name);
}
async function playAll(page, lang, total, pick = (item) => item.bin) {
  for (let i = 0; i < total; i++) {
    await waitRound(page, i);
    const item = await currentItem(page, lang);
    await page.locator('.game-bins').getByRole('button', { name: (lang === 'ar' ? BIN_AR : BIN_EN)[pick(item)], exact: true }).click();
  }
}

test('play a full practice round with every answer right', async () => {
  const { page, context } = await openGame('ar');
  await page.getByText('الجولة ١ من ٨').waitFor();
  await playAll(page, 'ar', 8);
  await page.getByRole('heading', { name: 'النتيجة ٨ من ٨' }).waitFor({ timeout: 20000 });
  await context.close();
});

test('a wrong answer shows the right bin and the rule', async () => {
  const { page, context } = await openGame('ar');
  const item = await currentItem(page, 'ar');
  const wrong = Object.keys(BIN_AR).find((b) => b !== item.bin);
  await page.locator('.game-bins').getByRole('button', { name: BIN_AR[wrong], exact: true }).click();
  const status = page.getByRole('status');
  await status.getByText(`الحاوية الصحيحة: ${BIN_AR[item.bin]}`).waitFor();
  await status.getByText(item.rule.ar).waitFor();
  await page.locator('.game-tag.bad').waitFor({ state: 'attached' });
  await context.close();
});

test('play again starts the same mode over at round one', async () => {
  const { page, context } = await openGame('en');
  await playAll(page, 'en', 8, () => 'general');
  await page.getByRole('button', { name: 'Play again' }).click();
  await page.getByText('Round 1 of 8').waitFor();
  await context.close();
});

test('the bin buttons line up with the bins from left to right', async () => {
  const { page, context } = await openGame('ar');
  const names = await page.locator('.game-bins button').allTextContents();
  const xs = await page.locator('.game-bins button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  assert.deepEqual(names, ['نفايات عامة', 'ورق وكرتون', 'بلاستيك', 'معادن']);
  assert.ok(xs[0] < xs[1] && xs[1] < xs[2] && xs[2] < xs[3]);
  await context.close();
});

test('dragging the item onto its bin answers', async () => {
  const { page, context } = await openGame('en', { query: '?3d=1', snap: true, reducedMotion: 'no-preference' });
  await page.locator('.scene-wrap[data-ready="true"]').waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  const item = await currentItem(page, 'en');
  const zone = await page.locator(`.game-drop[data-bin="${item.bin}"]`).boundingBox();
  assert.ok(zone, 'there is a drop zone over the bin');
  const target = { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 };
  const card = await page.locator('.game-item').boundingBox();
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 8 });
  await page.mouse.up();
  await page.locator('.game-tag.good').waitFor({ state: 'attached' });
  assert.equal(await page.locator('.game-tag.good').textContent(), '+10');
  await context.close();
});

test('the game fits a 360px phone without sideways scroll', async () => {
  const { page, context } = await openGame('ar', { viewport: { width: 360, height: 740 } }, { profile: profile(), ranking: [{ faculty: 'business', players: 12, accuracy_pct: 82 }] }, null);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 360, 'mode picker');
  await page.getByRole('button', { name: 'تدريب' }).click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= 360);
  const box = await page.locator('.game-bins').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 360);
  await context.close();
});

test('the end screen shows no leftover result box', async () => {
  const { page, context } = await openGame('en');
  await playAll(page, 'en', 8, () => 'general');
  await page.locator('.game-end').waitFor({ timeout: 20000 });
  assert.equal(await page.locator('.game-result').isVisible(), false);
  await context.close();
});

test('daily challenge plays 5 items and records answers', async () => {
  const { page, state, context } = await openGame('ar', {}, { profile: profile() }, 'daily');
  await page.getByText('الجولة ١ من ٥').waitFor();
  await playAll(page, 'ar', 5);
  await page.getByRole('heading', { name: 'النتيجة ٥ من ٥' }).waitFor({ timeout: 20000 });
  const answers = state.rpc.filter(([fn]) => fn === 'record_game_answer').map(([, b]) => b);
  assert.equal(answers.length, 5);
  assert.ok(answers.every((a) => a.p_mode === 'daily' && a.p_correct === true && a.p_category));
  await context.close();
});

test('practice brings missed items first', async () => {
  const { page, context } = await openGame('ar', {}, { profile: profile(), progress: { baseline_at: '2026-12-01T10:00:00Z', baseline_pct: 60, retest_due: false, missed_items: ['banana'] } });
  assert.equal((await page.locator('.game-item b').textContent()).trim(), 'قشر موز');
  await context.close();
});

test('ranking and the challenge of the week are on the start panel', async () => {
  const { page, context } = await openGame('ar', {}, {
    profile: profile(),
    ranking: [{ faculty: 'business', players: 12, accuracy_pct: 82 }, { faculty: 'law', players: 6, accuracy_pct: 71 }],
    campaign: { focus_category: 'general', focus_items: ['tissue', 'pizza'] },
  }, null);
  await page.getByText('كلية الأعمال').waitFor();
  await page.getByText('٨٢٪').waitFor();
  await page.getByText(/تحدّي الأسبوع/).waitFor();
  await context.close();
});

test('the level test is offered first, and a re-test after 14 days compares the scores', async () => {
  let app = await openGame('ar', {}, { profile: profile(), progress: null }, null);
  await app.page.getByRole('button', { name: 'اختبار المستوى' }).waitFor();
  await app.context.close();
  app = await openGame('ar', {}, { profile: profile(), progress: { baseline_at: '2026-12-01T10:00:00Z', baseline_pct: 60, retest_due: true, missed_items: [] } }, null);
  await app.page.getByRole('button', { name: 'إعادة الاختبار' }).click();
  await playAll(app.page, 'ar', 8);
  await app.page.getByText('مستواك في الاختبار الأول: ٦٠٪ · الآن: ١٠٠٪').waitFor({ timeout: 20000 });
  assert.ok(app.state.rpc.filter(([fn]) => fn === 'record_game_answer').every(([, b]) => b.p_mode === 'retest'));
  await app.context.close();
});
