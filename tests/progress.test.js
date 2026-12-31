const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = name => `.exercise[data-name="${name}"]`;
const set = (w, r, pr = false) => ({ weight: w, reps: r, time: '', pr });
const ticked = (w, r) => ({ weight: w, reps: r, time: '', done: true });
const logged = (name, sets, extra = {}) => ({ name, type: 'weight', sets, ...extra });
const entry = (date, extra = {}) => ({
  date, day: 'Push', xp: 0, gold: 0, exercises: [logged('Bench Press', [set('100', '5')])], ...extra
});

// Two exercises with history; health is 1000 and 500. The second one is the boss.
function seeded({ session = null, log, ...extra } = {}) {
  return {
    plan: [{ id: 'd1', name: 'Push', session, exercises: [
      { id: 'bp', name: 'Bench Press', sets: 2 }, { id: 'oh', name: 'Overhead Press', sets: 2 }
    ] }],
    log: log || [entry('2026-12-14T10:00:00.000Z', { exercises: [
      logged('Bench Press', [set('100', '5'), set('100', '5')]), logged('Overhead Press', [set('50', '5'), set('50', '5')])
    ] })],
    ...extra
  };
}
const FULL = { started: '2026-12-21T10:00:00.000Z', sets: {
  bp: [ticked('100', '5'), ticked('105', '5')], oh: [ticked('50', '5'), ticked('50', '5')]
} };

async function openRunScreen(state) {
  const app = await openApp({ state });
  await app.page.click('text=Enter dungeon');
  return app;
}
const tickAll = async (page, name, n = 2) => {
  await page.click(`${card(name)} .ex-title`);
  for (let k = 1; k <= n; k++) await page.click(`${card(name)} [aria-label="Set ${k} done"]`);
};
const clear = page => page.click('#run >> text=Clear dungeon');

test('levelFromXp curve', async () => {
  const { browser, page, errors } = await openApp();
  const got = await page.evaluate(() => [0, 99, 100, 250, 449, -5].map(levelFromXp));
  assert.deepEqual(got, [
    { level: 1, into: 0, need: 100 }, { level: 1, into: 99, need: 100 }, { level: 2, into: 0, need: 150 },
    { level: 3, into: 0, need: 200 }, { level: 3, into: 199, need: 200 }, { level: 1, into: 0, need: 100 }
  ]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('rewards: 4 sets, 1 crit, 1 normal slay + boss slay, full clear', async () => {
  const { browser, page, errors } = await openApp({ state: seeded({ session: FULL }) });
  const r = await page.evaluate(() => runRewards(state.plan[0]));
  assert.deepEqual(r, { xp: 4 * 10 + 25 + 30 + 45 + 50 + 50, gold: 30, crits: 1, slain: 2, fullClear: true });
  assert.deepEqual(errors, []);
  await browser.close();
});

test('rewards: a fled boss means no slay or full-clear bonus; extra sets earn set XP', async () => {
  const session = { sets: { bp: [ticked('100', '5'), ticked('100', '5'), ticked('100', '5')], oh: [ticked('50', '1')] } };
  const { browser, page, errors } = await openApp({ state: seeded({ session }) });
  const r = await page.evaluate(() => runRewards(state.plan[0]));
  assert.deepEqual(r, { xp: 4 * 10 + 30 + 50, gold: 25, crits: 0, slain: 1, fullClear: false });
  assert.deepEqual(errors, []);
  await browser.close();
});

test('rewards: gear multiplies set XP by its stat, other XP by the average, gold by gold', async () => {
  const { browser, page, errors } = await openApp({ state: seeded({ session: FULL }) });
  const r = await page.evaluate(() => runRewards(state.plan[0], { xp: { strength: 1.2, grip: 1, vitality: 1, endurance: 1 }, gold: 1.5 }));
  assert.equal(r.xp, Math.round(65 * 1.2 + 175 * 1.05));
  assert.equal(r.gold, 45);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('clear dungeon writes the log entry, pays gold, shows results with level-up', async () => {
  const state = seeded({ gold: 7 });
  state.log[0].xp = 90;
  const { browser, page, errors } = await openRunScreen(state);
  await tickAll(page, 'Bench Press');
  await tickAll(page, 'Overhead Press', 1);
  assert.equal(await page.isVisible('#results'), false);
  await clear(page);

  assert.ok(await page.isVisible('#results'));
  assert.ok(await page.isHidden('#run'));
  assert.ok(await page.isHidden('#dungeonList'));
  const text = await page.textContent('#results');
  assert.match(text, /Monsters slain\s*1 \/ 2/);
  assert.match(text, /Crits\s*0/);
  assert.match(text, /XP gained\s*\+110/);   // 3 sets, 1 slay, clear
  assert.match(text, /Gold\s*\+25/);
  assert.match(text, /Level up! Level 1 → 2/);

  const after = await page.evaluate(() => ({ entry: state.log[0], n: state.log.length, gold: state.gold, session: state.plan[0].session, name: dungeonName(state.plan[0]) }));
  assert.equal(after.n, 2);
  assert.equal(after.gold, 32);
  assert.equal(after.session, null);
  const e = after.entry;
  assert.ok(e.id && !isNaN(new Date(e.date)));
  assert.deepEqual([e.day, e.dungeon, e.light, e.imported, e.xp, e.gold, e.crits], ['Push', after.name, false, false, 110, 25, 0]);
  assert.deepEqual(e.loot, await page.evaluate(() => state.inventory.map(i => i.id)));
  assert.equal(e.loot.length, 1);   // no full clear and no crit: one roll
  assert.deepEqual(e.exercises.map(x => [x.name, x.type, x.category, x.sets.length, x.damage, x.health, x.slain, x.boss]), [
    ['Bench Press', 'weight', 'Push - Chest', 2, 1000, 1000, true, false],
    ['Overhead Press', 'weight', 'Push - Shoulders', 1, 250, 500, false, true]
  ]);
  assert.deepEqual(e.exercises[0].sets[0], set('100', '5'));

  await page.reload();
  assert.deepEqual(await page.evaluate(() => state.log[0]), e);   // game fields survive cleaning
  await page.click('text=Enter dungeon');
  await page.click('#run >> text=Back');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Return goes back to the list; no level line without a level-up', async () => {
  const { browser, page, errors } = await openRunScreen(seeded());
  await tickAll(page, 'Bench Press', 1);
  await clear(page);
  assert.doesNotMatch(await page.textContent('#results'), /Level up/);
  await page.click('#results >> text=Return');
  assert.ok(await page.isHidden('#results'));
  assert.ok(await page.isVisible('#dungeonList'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('clearing with no ticked set is refused with a banner', async () => {
  const { browser, page, errors } = await openRunScreen(seeded());
  await clear(page);
  assert.match(await page.textContent('#toast'), /Tick at least one set/);
  assert.ok(await page.isVisible('#run'));
  assert.deepEqual(await page.evaluate(() => [state.log.length, state.gold]), [1, 0]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('hero strip shows name, level, XP and gold, and fits 320px with the results screen', async () => {
  const app = await openApp({ viewport: { width: 320, height: 640 }, state: seeded({ gold: 1234, bonusXp: 40, log: [entry('2026-12-14T10:00:00.000Z', { xp: 100 })] }) });
  const { browser, page, errors } = app;
  const strip = await page.textContent('#heroStrip');
  for (const part of [/Tester/, /Lv 2/, /40 \/ 150 XP/, /1,234/]) assert.match(strip, part);
  assert.equal(await page.locator('#heroStrip .xp > i').evaluate(i => Math.round(parseFloat(i.style.width))), 27);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.equal(await fits(), true);
  await page.click('text=Enter dungeon');
  await tickAll(page, 'Bench Press', 1);
  await clear(page);
  assert.equal(await fits(), true);
  const box = await page.locator('#results >> text=Return').boundingBox();
  assert.ok(box.height >= 44);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('computeProgress: stats by group, bonus XP once, entries without xp', async () => {
  const sets = n => Array.from({ length: n }, () => set('10', '5'));
  const log = [
    entry('2026-12-14T10:00:00.000Z', { xp: 120, exercises: [
      logged('Bench Press', sets(3)), logged('Barbell Curl', [set('40', '8', true), set('40', '8')]),
      logged('Squat', sets(4)), logged('Plank', sets(1)), logged('Treadmill', sets(1)),
      logged('My Thing', sets(2), { category: 'Custom' })
    ] }),
    { date: '2026-12-07T10:00:00.000Z', day: 'Old', exercises: [logged('Squat', sets(1))] }
  ];
  const { browser, page, errors } = await openApp({ state: { log, bonusXp: 30 } });
  const p = await page.evaluate(() => computeProgress(state));
  assert.deepEqual([p.xp, p.level, p.into, p.need], [150, 2, 50, 150]);
  assert.deepEqual(p.stats, { strength: 3, grip: 2, vitality: 5, endurance: 2 });
  assert.deepEqual([p.workouts, p.sets, p.crits], [2, 14, 1]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('old-format entries get safe game fields', async () => {
  const { browser, page, errors } = await openApp();
  const [e] = await page.evaluate(() => cleanLog([{ date: '2026-12-01T10:00:00.000Z', exercises: [{ name: 'Squat', sets: 2, reps: 5, weight: 100 }] }]));
  assert.ok(e.id);
  assert.deepEqual([e.dungeon, e.light, e.imported, e.xp, e.gold, e.crits, e.loot], ['', false, true, 0, 0, 0, []]);
  const x = e.exercises[0];
  assert.deepEqual([x.category, x.damage, x.health, x.slain, x.boss], ['Legs - Quads', null, null, null, false]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('deleting an entry lowers XP/level but keeps gold', async () => {
  const log = [entry('2026-12-14T10:00:00.000Z', { id: 'a', xp: 100 }), entry('2026-12-07T10:00:00.000Z', { id: 'b', xp: 60 })];
  const { browser, page, errors } = await openApp({ state: { log, gold: 50, bonusXp: 10, inventory: [] } });
  const view = () => page.evaluate(() => { const p = computeProgress(state); return [state.log.length, p.xp, p.level, p.stats.strength, state.gold, state.bonusXp]; });
  page.once('dialog', d => d.dismiss());
  await page.evaluate(() => deleteEntry('a'));
  assert.deepEqual(await view(), [2, 170, 2, 2, 50, 10]);
  page.once('dialog', d => d.accept());
  await page.evaluate(() => deleteEntry('a'));
  assert.deepEqual(await view(), [1, 70, 1, 1, 50, 10]);
  assert.match(await page.textContent('#heroStrip'), /Lv 1/);
  await page.reload();
  assert.deepEqual(await view(), [1, 70, 1, 1, 50, 10]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('streak counts weeks with 3+ workouts; week starts Monday local time', async () => {
  // 2026-12-20 is a Sunday. In Auckland (UTC+13) these local times are on other UTC days.
  const { browser, page, errors } = await openApp({ timezoneId: 'Pacific/Auckland' });
  const got = await page.evaluate(() => {
    const at = (d, h = 12, m = 0) => ({ date: new Date(2026, 11, d, h, m).toISOString(), exercises: [] });
    const streak = (log, now) => computeProgress({ log, bonusXp: 0 }, now).streak;
    const monday = d => { const w = weekStartOf(d); return [w.getDate(), w.getDay(), w.getHours(), w.getMinutes()]; };
    const lastWeek = [at(14), at(16), at(20, 23, 59)];          // Sun 23:59 still counts for the week of the 14th
    const thisWeek = [at(21, 0, 1), at(23), at(25)];            // Mon 00:01 counts for the week of the 21st
    const before = [at(7), at(9), at(11)];
    const now = new Date(2026, 11, 26, 9);
    return {
      sunday: monday(new Date(2026, 11, 20, 23, 59)),
      mondayStart: monday(new Date(2026, 11, 21, 0, 1)),
      split: [streak([at(14), at(16), at(21, 0, 1)], now), streak([at(14), at(16), at(20, 23, 59)], now)],
      lastOnly: streak(lastWeek.concat(before), now),
      both: streak(thisWeek.concat(lastWeek, before), now),
      gap: streak(thisWeek.concat(before), now),
      stale: streak(before, now),
      weekStart: computeProgress({ log: [], bonusXp: 0 }, now).weekStart.getDate()
    };
  });
  assert.deepEqual(got, {
    sunday: [14, 1, 0, 0], mondayStart: [21, 1, 0, 0], split: [0, 1], lastOnly: 2, both: 3, gap: 1, stale: 0, weekStart: 21
  });
  assert.deepEqual(errors, []);
  await browser.close();
});
