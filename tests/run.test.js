const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const monster = name => `.exercise[data-name="${name}"]`;
const set = (w, r, time = '') => ({ weight: w, reps: r, time, pr: false });

function seeded(extra = {}) {
  return {
    plan: [{ id: 'd1', name: 'Push', exercises: [
      { id: 'bp', name: 'Bench Press' }, { id: 'hl', name: 'Hanging Leg Raise' }, { id: 'pk', name: 'Plank' }
    ] }],
    log: [{ date: '2026-12-21T10:00:00.000Z', day: 'Push', exercises: [
      { name: 'Bench Press', type: 'weight', sets: [set('185', '8'), set('185', '8'), set('185', '8')] },
      { name: 'Plank', type: 'time', sets: [set('', '', '45')] }
    ] }],
    ...extra
  };
}

async function openRunScreen(opts) {
  const app = await openApp({ state: seeded(), ...opts });
  await app.page.click('text=Enter dungeon');
  return app;
}
const openCard = (page, name) => page.click(`${monster(name)} .ex-title`);
const tick = (page, name, n) => page.click(`${monster(name)} [aria-label="Set ${n} done"]`);
const session = page => page.evaluate(() => state.plan[0].session);

test('the run replaces the dungeon list, keeps the tabs and Back returns', async () => {
  const { browser, page, errors } = await openRunScreen();
  assert.ok(await page.isVisible('#run'));
  assert.ok(await page.isHidden('#dungeonList'));
  assert.ok(await page.isVisible('nav.tabs'));
  assert.equal(await page.locator('#run .exercise').count(), 3);
  const head = await page.textContent(monster('Bench Press'));
  assert.match(head, /Push - Chest/);
  assert.match(head, /3 × 8–12/);
  assert.match(head, /Last: 185 × 8, 8, 8/);
  assert.equal(await page.locator(`${monster('Bench Press')} .foe-icon.g-push svg`).count(), 1);
  assert.equal(await page.locator('#run .set-row').count(), 0);
  await page.click('#run >> text=Back');
  assert.ok(await page.isHidden('#run'));
  assert.ok(await page.isVisible('#dungeonList'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('tick fills last time and marks done; reps-only and time rows have no weight box', async () => {
  const { browser, page, errors } = await openRunScreen();
  await openCard(page, 'Bench Press');
  await tick(page, 'Bench Press', 1);
  const row = `${monster('Bench Press')} .set-row >> nth=0`;
  assert.equal(await page.inputValue(`${monster('Bench Press')} [aria-label="Set 1 weight"]`), '185');
  assert.equal(await page.inputValue(`${monster('Bench Press')} [aria-label="Set 1 reps"]`), '8');
  assert.match(await page.locator(row).getAttribute('class'), /done/);
  assert.match(await page.textContent(monster('Bench Press')), /1\/3 sets/);

  await openCard(page, 'Hanging Leg Raise');
  assert.equal(await page.locator(`${monster('Hanging Leg Raise')} .set-row >> nth=0`).locator('input').count(), 1);
  await openCard(page, 'Plank');
  assert.equal(await page.locator(`${monster('Plank')} .set-row >> nth=0`).locator('input').count(), 2);
  await tick(page, 'Plank', 1);
  assert.equal((await session(page)).sets.pk[0].time, '45');

  await tick(page, 'Bench Press', 1);
  assert.equal((await session(page)).sets.bp[0].done, false);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('typed numbers are kept, a better set is marked PR, sets can be added and removed', async () => {
  const { browser, page, errors } = await openRunScreen();
  await openCard(page, 'Bench Press');
  await page.fill(`${monster('Bench Press')} [aria-label="Set 1 weight"]`, '195');
  await tick(page, 'Bench Press', 1);
  assert.deepEqual((await session(page)).sets.bp[0], { weight: '195', reps: '8', time: '', done: true });
  assert.match(await page.textContent('#toast'), /New PR on Bench Press/);
  assert.equal(await page.locator(`${monster('Bench Press')} .set-row .pr`).count(), 1);
  await page.click(`${monster('Bench Press')} >> text=+ Set`);
  assert.equal(await page.locator(`${monster('Bench Press')} .set-row`).count(), 4);
  await page.click(`${monster('Bench Press')} [aria-label="Remove set 4"]`);
  assert.equal(await page.locator(`${monster('Bench Press')} .set-row`).count(), 3);
  await openCard(page, 'Plank');
  await page.fill(`${monster('Plank')} [aria-label="Set 1 minutes"]`, '1');
  await page.fill(`${monster('Plank')} [aria-label="Set 1 seconds"]`, '05');
  assert.equal((await session(page)).sets.pk[0].time, '65');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Plan toggle hides planning fields by default and shows them on tap', async () => {
  const { browser, page, errors } = await openRunScreen();
  await openCard(page, 'Bench Press');
  assert.equal(await page.locator('#run .plan-fields').count(), 0);
  const bp = monster('Bench Press');
  await page.click(`${bp} .plan-toggle`);
  assert.equal(await page.locator(`${bp} .plan-fields`).count(), 1);
  assert.equal(await page.locator('#run .plan-fields').count(), 1);
  await page.selectOption(`${bp} [data-field="sets"]`, '4');
  await page.selectOption(`${bp} [data-field="rir"]`, 'RIR 2');
  await page.fill(`${bp} [data-field="notes"]`, 'pause');
  assert.equal(await page.locator(`${bp} .set-row`).count(), 4);
  const ex = await page.evaluate(() => state.plan[0].exercises[0]);
  assert.deepEqual([ex.sets, ex.rir, ex.notes], [4, 'RIR 2', 'pause']);

  await page.click(`${bp} >> text=Swap`);
  await page.click('.lib-item[data-name="Incline Bench Press"]');
  assert.equal(await page.locator(monster('Incline Bench Press')).count(), 1);
  page.once('dialog', d => d.accept());
  await page.click(`${monster('Incline Bench Press')} >> text=Remove`);
  assert.equal(await page.locator('#run .exercise').count(), 2);
  await page.click('#run >> text=+ Add monster');
  await page.click('#libChips >> text=All');
  await page.click('.lib-item[data-name="Squat"]');
  await page.click('#libDone');
  assert.equal(await page.locator(monster('Squat')).count(), 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Light day toggle persists on the day', async () => {
  const { browser, page, errors } = await openRunScreen();
  assert.equal(await page.getAttribute('#lightBtn', 'aria-pressed'), 'false');
  await page.click('#lightBtn');
  assert.equal(await page.getAttribute('#lightBtn', 'aria-pressed'), 'true');
  await page.reload();                                 // the run that was open comes back
  assert.ok(await page.isVisible('#run'));
  assert.equal(await page.getAttribute('#lightBtn', 'aria-pressed'), 'true');
  assert.equal(await page.locator('.light-badge').count(), 1);
  await page.click('#lightBtn');
  assert.equal(await page.evaluate(() => state.plan[0].light), false);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('session survives reload; Abandon run clears it after confirm', async () => {
  const { browser, page, errors } = await openRunScreen();
  await openCard(page, 'Bench Press');
  await tick(page, 'Bench Press', 1);
  await page.reload();                                 // the run that was open comes back
  await openCard(page, 'Bench Press');
  assert.equal(await page.inputValue(`${monster('Bench Press')} [aria-label="Set 1 weight"]`), '185');
  page.once('dialog', d => d.dismiss());
  await page.click('text=Abandon run');
  assert.ok(await session(page));
  page.once('dialog', d => d.accept());
  await page.click('text=Abandon run');
  assert.equal(await session(page), null);
  await page.reload();
  assert.equal(await session(page), null);
  assert.equal(await page.evaluate(() => state.log.length), 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('seeded and old-style log entries are cleaned on load', async () => {
  const { browser, page } = await openApp({ state: { log: [
    { date: 'nope', exercises: [] },
    { date: '2026-01-01T00:00:00Z', exercises: [{ name: 'Squat', sets: 2, reps: 5, weight: 135 }] },
    { date: '2026-02-01T00:00:00Z', day: 'Legs', exercises: 'broken' }
  ] } });
  const log = await page.evaluate(() => state.log);
  assert.deepEqual(log.map(l => l.day), ['Legs', 'Workout']);
  assert.equal(await page.evaluate(() => formatSets(lastSession('Squat').sets)), '135 × 5, 5');
  await browser.close();
});

test('exercises drag to reorder in the run', async () => {
  const { browser, page, errors } = await openRunScreen();
  const a = await page.locator(`${monster('Bench Press')} .handle`).boundingBox();
  const b = await page.locator(monster('Hanging Leg Raise')).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, b.y + b.height, { steps: 8 });
  await page.mouse.up();
  assert.deepEqual(await page.$$eval('#run .exercise', els => els.map(e => e.dataset.name)),
    ['Hanging Leg Raise', 'Bench Press', 'Plank']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('ids with quotes do not break the run buttons', async () => {
  const { browser, page, errors } = await openRunScreen({ state: {
    plan: [{ name: 'X', exercises: [{ id: `a'"<b`, name: 'Squat' }] }] } });
  await openCard(page, 'Squat');
  await tick(page, 'Squat', 1);
  assert.equal(await page.evaluate(() => state.plan[0].session.sets[`a'"<b`][0].done), true);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the run fits a 320px phone with 44px tap targets', async () => {
  const { browser, page, errors } = await openRunScreen({ viewport: { width: 320, height: 640 } });
  for (const name of ['Bench Press', 'Plank']) {
    await openCard(page, name);
    await page.click(`${monster(name)} .plan-toggle`);
    await page.click(`${monster(name)} >> text=+ Set`);
  }
  await tick(page, 'Bench Press', 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320));
  const small = await page.$$eval('#run button, #run input, #run select', els => els
    .map(e => e.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length);
  assert.equal(small, 0);
  assert.deepEqual(errors, []);
  await browser.close();
});
