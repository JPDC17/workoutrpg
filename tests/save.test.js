// Ticking and typing save a moment later (and at once when the page is hidden or closed)
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const BP = '.exercise[data-name="Bench Press"]';
const plan = [{ id: 'd1', name: 'Push', exercises: [{ id: 'bp', name: 'Bench Press', sets: 3, weight: '100', repMin: 5, repMax: 5 }] }];
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem(STORAGE_KEY)).plan[0].session);
const ticked = s => s ? s.sets.bp.filter(x => x.done).length : 0;

test('a tick is saved shortly after, not on the tap itself', async () => {
  const { browser, page, errors } = await openApp({ state: { plan } });
  await page.click('text=Enter dungeon');
  await page.click(`${BP} .ex-title`);
  await page.click(`${BP} [aria-label="Set 1 done"]`);
  assert.equal(await page.evaluate(() => saveTimer !== null), true);
  await page.waitForTimeout(500);
  assert.equal(ticked(await stored(page)), 1);
  assert.equal(await page.evaluate(() => saveTimer), null);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('ticks and typed numbers are not lost when the page is hidden or reloaded straight away', async () => {
  const { browser, page, errors } = await openApp({ state: { plan } });
  await page.click('text=Enter dungeon');
  await page.click(`${BP} .ex-title`);
  await page.click(`${BP} [aria-label="Set 1 done"]`);
  await page.fill(`${BP} [aria-label="Set 2 reps"]`, '7');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const s = await stored(page);
  assert.equal(ticked(s), 1);
  assert.equal(s.sets.bp[1].reps, '7');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); });
  await page.click(`${BP} [aria-label="Set 2 done"]`);
  await page.reload();
  await page.waitForSelector(BP);
  assert.equal(ticked(await stored(page)), 2);
  assert.deepEqual(errors, []);
  await browser.close();
});
