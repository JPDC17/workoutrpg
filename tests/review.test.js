// Fixes from the final review of the whole branch.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = name => `.exercise[data-name="${name}"]`;
const set = (weight, reps, pr = false, time = '') => ({ weight, reps, time, pr });
const DAY = 86400000;
const ago = days => new Date(Date.now() - days * DAY).toISOString();
const bench = (extra = {}) => ({ id: 'd1', name: 'Push', exercises: [{ id: 'b', name: 'Bench Press', sets: 3 }], ...extra });
const past = (days, weight, extra = {}) => ({
  id: 'p' + days, date: ago(days), day: 'Push', xp: 10, gold: 0,
  exercises: [{ name: 'Bench Press', type: 'weight', sets: [set(weight, '10'), set(weight, '10'), set(weight, '10')] }], ...extra
});
const hp = page => page.textContent(`${card('Bench Press')} .hp-text`);
const tick = (page, name, n) => page.click(`${card(name)} [aria-label="Set ${n} done"]`);
const accept = page => page.once('dialog', d => d.accept());

test('Light day lasts for one run: the entry keeps it, the next run starts at full health', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [bench()], log: [past(2, '100')] } });
  await page.click('text=Enter dungeon');
  assert.equal(await hp(page), '0 / 3,000');
  await page.click('#lightBtn');
  assert.equal(await page.getAttribute('#lightBtn', 'aria-pressed'), 'true');
  assert.equal(await hp(page), '0 / 2,100');
  await page.click(`${card('Bench Press')} .ex-title`);
  await tick(page, 'Bench Press', 1);
  await page.click('#run >> text=Clear dungeon');
  assert.deepEqual(await page.evaluate(() => [state.log[0].light, state.plan[0].light]), [true, false]);
  await page.click('#results >> text=Return');
  await page.click('text=Enter dungeon');
  assert.equal(await page.getAttribute('#lightBtn', 'aria-pressed'), 'false');
  assert.equal(await hp(page), '0 / 1,000');            // the light session's one set
  await page.click('#lightBtn');
  await page.click(`${card('Bench Press')} .ex-title`);
  await tick(page, 'Bench Press', 1);
  accept(page);
  await page.click('text=Abandon run');
  assert.equal(await page.evaluate(() => state.plan[0].light), false);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a garbage session start date does not stop the app opening', async () => {
  const session = { started: 'garbage', sets: { b: [{ weight: '100', reps: '5', done: true }] } };
  const { browser, page, errors } = await openApp({
    quests: true,
    state: { plan: [bench({ session })], log: [past(2, '100'), { ...past(3, '100'), date: 1700000000000 }],
      settings: { lastBackup: 'junk' } }
  });
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#days .dungeon-card').count(), 1);
  const got = await page.evaluate(() => [state.plan[0].session.started, state.log.map(e => e.date), state.settings.lastBackup]);
  assert.ok(!isNaN(new Date(got[0])), got[0]);
  assert.ok(got[1].every(d => !isNaN(new Date(d))), got[1].join());   // a number for a date is kept as a date
  assert.equal(got[1].length, 2);
  assert.equal(got[2], null);
  await browser.close();
});
