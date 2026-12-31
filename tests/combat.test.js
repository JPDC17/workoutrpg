const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = name => `.exercise[data-name="${name}"]`;
const BP = card('Bench Press');
const set = (w, r, time = '') => ({ weight: w, reps: r, time, pr: false });
const BENCH_SETS = [set('185', '8'), set('185', '8'), set('185', '7'), set('135', '10')];
const EXERCISES = [{ id: 'bp', name: 'Bench Press' }, { id: 'hl', name: 'Hanging Leg Raise' }, { id: 'pk', name: 'Plank' }];

function seeded({ benchSets = BENCH_SETS, exercises = EXERCISES, log } = {}) {
  return {
    plan: [{ id: 'd1', name: 'Push', exercises }],
    log: log || [{ date: '2026-12-21T10:00:00.000Z', day: 'Push', exercises: [{ name: 'Bench Press', type: 'weight', sets: benchSets }] }]
  };
}

async function openRunScreen(state = seeded()) {
  const app = await openApp({ state });
  await app.page.click('text=Enter dungeon');
  await app.page.click(`${BP} .ex-title`);
  return app;
}
const tick = (page, n, name = 'Bench Press') => page.click(`${card(name)} [aria-label="Set ${n} done"]`);
const slain = page => page.locator(`${BP}.monster.slain`).count();
const barWidth = page => page.locator(`${BP} .hp > i`).evaluate(i => parseFloat(i.style.width));
const hpText = page => page.textContent(`${BP} .hp-text`);

test('set volume is in the unit of the exercise type', async () => {
  const { browser, page, errors } = await openApp();
  const v = await page.evaluate(() => [
    setVolume('weight', { weight: '185', reps: '8', time: '' }),
    setVolume('weight', { weight: '', reps: '8', time: '' }),
    setVolume('reps', { weight: '50', reps: '12', time: '' }),
    setVolume('time', { weight: '', reps: '', time: '45' }),
    setVolume('weight', { weight: '185', reps: '', time: '' }),
    setVolume('weight', { weight: '', reps: '', time: '' })
  ]);
  assert.deepEqual(v, [1480, 8, 12, 45, 0, 0]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('health = last session volume capped at target sets; light = 70%', async () => {
  const { browser, page, errors } = await openApp({ state: seeded() });
  const [h, hLight] = await page.evaluate(() => {
    const ex = state.plan[0].exercises[0];
    return [monsterHealth(ex, false), monsterHealth(ex, true)];
  });
  assert.equal(h, 185 * 8 + 185 * 8 + 185 * 7);   // 4th set ignored
  assert.equal(hLight, Math.ceil((185 * 23) * 0.7));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('no history: every type gets health above 0', async () => {
  const { browser, page, errors } = await openApp({ state: seeded({ log: [] }) });
  const h = await page.evaluate(() => state.plan[0].exercises.map(e => monsterHealth(e, false)));
  assert.deepEqual(h, [36, 36, 90]);   // Bench without weight, Hanging Leg Raise, Plank
  const planned = await page.evaluate(() => monsterHealth({ ...state.plan[0].exercises[0], weight: '100' }, false));
  assert.equal(planned, 3600);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('history in another unit (Tracks was changed) falls back to the plan, not health 1', async () => {
  const { browser, page, errors } = await openApp({ state: seeded() });
  const h = await page.evaluate(() => monsterHealth({ ...state.plan[0].exercises[0], type: 'time', timeMin: 30 }, false));
  assert.equal(h, 90);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('matching last time slays with decimal weights', async () => {
  const { browser, page, errors } = await openRunScreen(seeded({ benchSets: [set('22.5', '7'), set('22.5', '7'), set('22.5', '7')] }));
  for (const n of [1, 2, 3]) await tick(page, n);
  assert.equal(await slain(page), 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('matching last time slays; extra sets add no damage; untick restores health', async () => {
  const { browser, page, errors } = await openRunScreen();
  assert.equal(await barWidth(page), 100);
  assert.equal(await hpText(page), '0 / 4,255');
  await tick(page, 1);
  assert.equal(await hpText(page), '1,480 / 4,255');
  assert.equal(await slain(page), 0);
  assert.doesNotMatch(await page.textContent(BP), /SLAIN/);
  await tick(page, 2);
  await tick(page, 3);
  assert.equal(await slain(page), 1);
  assert.match(await page.textContent(BP), /SLAIN/);
  assert.equal(await barWidth(page), 0);

  await tick(page, 1);
  await page.click(`${BP} >> text=+ Set`);
  await page.fill(`${BP} [aria-label="Set 4 weight"]`, '500');
  await page.fill(`${BP} [aria-label="Set 4 reps"]`, '20');
  await tick(page, 4);
  assert.equal(await slain(page), 0);
  assert.equal(await hpText(page), '2,775 / 4,255');

  await tick(page, 1);
  assert.equal(await slain(page), 1);
  await tick(page, 2);
  assert.equal(await slain(page), 0);
  assert.ok(await barWidth(page) > 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('editing a ticked set updates health, SLAIN and PR without losing focus', async () => {
  const { browser, page, errors } = await openRunScreen();
  for (const n of [1, 2, 3]) await tick(page, n);
  assert.equal(await slain(page), 1);
  const reps = `${BP} [aria-label="Set 2 reps"]`;
  await page.fill(reps, '1');
  assert.equal(await slain(page), 0);
  assert.doesNotMatch(await page.textContent(BP), /SLAIN/);
  assert.ok(await barWidth(page) > 0);
  assert.equal(await hpText(page), '2,960 / 4,255');
  assert.ok(await page.locator(reps).evaluate(i => i === document.activeElement));

  await page.fill(reps, '30');
  assert.equal(await slain(page), 1);
  assert.equal(await page.locator(`${BP} .set-row .pr`).count(), 1);
  assert.equal(await page.locator(`${BP} .ex-meta .pr`).count(), 1);
  await page.fill(reps, '8');
  assert.equal(await page.locator(`${BP} .pr`).count(), 0);
  assert.ok(await page.locator(reps).evaluate(i => i === document.activeElement));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('editing a ticked time set updates the damage', async () => {
  const { browser, page, errors } = await openRunScreen(seeded({ log: [] }));
  const PK = card('Plank');
  await page.click(`${PK} .ex-title`);
  await tick(page, 1, 'Plank');
  await page.fill(`${PK} [aria-label="Set 1 minutes"]`, '2');
  assert.equal(await page.textContent(`${PK} .hp-text`), '150 / 90');
  assert.equal(await page.locator(`${PK}.slain`).count(), 1);
  await page.fill(`${PK} [aria-label="Set 1 minutes"]`, '0');
  assert.equal(await page.locator(`${PK}.slain`).count(), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('PR set shows CRIT; boss is the last exercise', async () => {
  const { browser, page, errors } = await openRunScreen();
  await tick(page, 1);
  assert.equal(await page.textContent('.dmg-float'), '1,480');
  assert.equal(await page.locator(`${BP}.shake`).count(), 0);
  await page.fill(`${BP} [aria-label="Set 2 weight"]`, '195');
  await tick(page, 2);
  assert.equal(await page.textContent('.dmg-float'), 'CRIT 1,560');
  assert.equal(await page.locator(`${BP}.shake`).count(), 1);
  const s = await page.evaluate(() => state.plan[0].exercises.map(e => monsterState(state.plan[0], e)));
  assert.deepEqual(s.map(m => m.boss), [false, false, true]);
  assert.deepEqual(s[0].crits, [false, true, false]);
  assert.deepEqual([s[0].health, s[0].damage, s[0].slain], [4255, 3040, false]);
  assert.equal(await page.locator('#run .monster.boss').count(), 1);
  assert.equal(await page.locator(`${card('Plank')}.boss`).count(), 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('tick feedback: .dmg-float appears within 100ms and is removed within 600ms', async () => {
  const { browser, page, errors } = await openRunScreen();
  // Synchronous with the tap, so well inside 100 ms
  const shown = await page.evaluate(() => {
    document.querySelector('[aria-label="Set 1 done"]').click();
    return document.querySelectorAll('.dmg-float').length;
  });
  assert.equal(shown, 1);
  await page.waitForSelector('.dmg-float', { state: 'detached', timeout: 600 });
  // Also removed when the animation never runs
  await page.addStyleTag({ content: '.dmg-float { animation: none !important; }' });
  await tick(page, 2);
  assert.equal(await page.locator('.dmg-float').count(), 1);
  await page.waitForSelector('.dmg-float', { state: 'detached', timeout: 600 });
  assert.deepEqual(errors, []);
  await browser.close();
});

test('monsters: a family per group, a stable adjective and hand-drawn art', async () => {
  const { browser, page, errors } = await openRunScreen();
  const r = await page.evaluate(() => {
    const names = ['Bench Press', 'Barbell Row', 'Squat', 'Plank', 'Treadmill', 'My Own Thing'];
    const id = n => monsterIdentity(cleanPlanExercise({ name: n }));
    return {
      ids: names.map(id),
      again: names.map(id),
      adjectives: Object.values(MONSTER_ADJECTIVES).map(a => new Set(a).size),
      art: names.map(n => MONSTER_SVG[id(n).family].startsWith('<svg'))
    };
  });
  assert.deepEqual(r.ids.map(i => i.family), ['Brute', 'Wraith', 'Golem', 'Serpent', 'Hound', 'Shade']);
  assert.ok(r.ids.every(i => i.name.endsWith(' ' + i.family)));
  assert.deepEqual(r.ids, r.again);
  assert.equal(r.adjectives.length, 6);
  assert.ok(r.adjectives.every(n => n >= 12));
  assert.ok(r.art.every(Boolean));
  const name = await page.evaluate(() => monsterIdentity(state.plan[0].exercises[0]).name);
  assert.equal(await page.textContent(`${BP} .monster-name`), name);
  // Monster art is pixel art shown at a whole-number scale (the Plank is the boss here, so 32 x 32); the Core serpent keeps its light highlights
  const px = await page.locator(`${card('Plank')} .foe-icon svg`).evaluate(s => ({
    pixel: s.classList.contains('px'), box: s.getAttribute('viewBox'), w: s.getBoundingClientRect().width,
    fills: [...s.querySelectorAll('path')].map(p => p.getAttribute('fill'))
  }));
  assert.ok(px.pixel);
  assert.equal(px.box, '0 0 32 32');
  assert.equal(px.w % 32, 0);
  assert.ok(px.fills.includes('#D2503C'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await browser.close();
});
