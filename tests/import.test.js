const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const fresh = (options = {}) => openApp({ state: { hero: null }, ...options });
const set = (weight, reps, pr = false) => ({ weight, reps, time: '', pr });
const workout = (date, day, sets, name = 'Bench Press') => ({ date, day, exercises: [{ name, type: 'weight', sets, notes: '' }] });
const oldPlan = () => [{ name: 'Monday', collapsed: false, exercises: [{ id: 'b', name: 'Bench Press', sets: 3, repMin: 8, repMax: 12 }], session: null }];
const oldLog = () => [
  workout('2025-03-10T18:00:00.000Z', 'Monday', [set('100', '8'), set('100', '8', true)]),
  workout('2025-03-03T18:00:00.000Z', 'Monday', [set('95', '8'), set('95', '8'), set('95', '8', true)])
];
const oldData = () => ({ plan: oldPlan(), log: oldLog(), bodyweight: [{ date: '2025-03-01', weight: 180 }] });
const oldStored = page => page.evaluate(() => ['workoutPlan', 'workoutLog', 'workoutBodyweight'].map(k => localStorage.getItem(k)));

test('first run creates the hero and grants a starter weapon', async () => {
  const { browser, page, errors } = await fresh();
  assert.ok(await page.isVisible('#firstRun'));
  assert.ok(await page.isHidden('nav.tabs'));
  assert.ok(await page.isHidden('#tab-dungeons'));
  assert.equal(await page.locator('#firstRun [data-archetype]').count(), 3);
  assert.equal(await page.locator('#firstRun [data-bring]').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const small = await page.$$eval('#firstRun button, #firstRun input', all => all.filter(e => e.getBoundingClientRect().height < 44).length);
  assert.equal(small, 0);

  await page.click('#firstRun button:has-text("Begin")');   // a hero needs a name
  assert.equal(await page.evaluate(() => state.hero), null);

  await page.fill('#heroName', '  Kael  ');
  await page.click('#firstRun [data-archetype="hexblade"]');
  assert.equal(await page.inputValue('#heroName'), '  Kael  ');
  assert.equal(await page.getAttribute('#firstRun [data-archetype="hexblade"]', 'aria-pressed'), 'true');
  await page.click('#firstRun button:has-text("Begin")');
  assert.ok(await page.isHidden('#firstRun'));
  assert.ok(await page.isVisible('#tab-dungeons'));
  assert.ok(await page.isVisible('nav.tabs'));
  assert.match(await page.textContent('#heroStrip'), /Kael/);

  await page.reload();
  const got = await page.evaluate(() => [state.hero.name, state.hero.archetype, state.inventory.map(i => [i.slot, i.rarity])]);
  assert.deepEqual(got, ['Kael', 'hexblade', [['weapon', 'common']]]);
  assert.ok(await page.isHidden('#firstRun'));
  await page.click('nav.tabs [data-tab="hero"]');
  assert.match(await page.textContent('#heroSheet'), /Hexknight/);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('old-app history imports: level reflects past sets and PRs; plan and bodyweight copied', async () => {
  const { browser, page, errors } = await fresh({ oldApp: oldData() });
  const before = await oldStored(page);
  assert.match(await page.textContent('#firstRun'), /Bring your training history\?/);
  await page.fill('#heroName', 'Kael');
  await page.click('#firstRun button:has-text("Begin")');

  const got = await page.evaluate(() => ({
    log: state.log.map(e => [e.imported, e.xp, e.gold, e.crits, e.loot, e.exercises[0].damage, e.exercises[0].health, e.exercises[0].slain]),
    plan: state.plan.map(d => [d.name, d.exercises.map(e => e.name)]),
    bodyweight: state.bodyweight,
    progress: (({ level, into, workouts, sets, crits }) => ({ level, into, workouts, sets, crits }))(computeProgress(state)),
    gold: state.gold, items: state.inventory.length, keys: state.settings.importedKeys
  }));
  assert.deepEqual(got.log, [[true, 95, 0, 1, [], null, null, null], [true, 105, 0, 1, [], null, null, null]]);
  assert.deepEqual(got.plan, [['Monday', ['Bench Press']]]);
  assert.deepEqual(got.bodyweight, [{ date: '2025-03-01', weight: 180 }]);
  assert.deepEqual(got.progress, { level: 2, into: 100, workouts: 2, sets: 5, crits: 2 });
  assert.deepEqual([got.gold, got.items], [0, 1]);
  assert.ok(got.keys.includes('2025-03-10T18:00:00.000Z|Monday'));
  assert.deepEqual(await oldStored(page), before);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('saying no leaves the old history behind until asked', async () => {
  const { browser, page } = await fresh({ oldApp: oldData() });
  await page.fill('#heroName', 'Kael');
  await page.click('#firstRun [data-bring="no"]');
  await page.click('#firstRun button:has-text("Begin")');
  assert.deepEqual(await page.evaluate(() => [state.log.length, state.plan.length, state.bodyweight.length]), [0, 0, 0]);
  const got = await page.evaluate(() => [syncFromOldApp(), state.log.length, state.plan.length, state.bodyweight.length]);
  assert.deepEqual(got, [{ added: 2 }, 2, 1, 1]);
  await browser.close();
});

test('sync again adds only new old-app workouts', async () => {
  const { browser, page, errors } = await openApp({ oldApp: oldData() });
  assert.deepEqual(await page.evaluate(() => syncFromOldApp()), { added: 2 });
  assert.deepEqual(await page.evaluate(() => syncFromOldApp()), { added: 0 });
  // A workout deleted here stays deleted, and the plan and bodyweight are only copied the first time
  const got = await page.evaluate(log => {
    state.log.pop();
    state.plan = [];
    state.bodyweight = [];
    localStorage.setItem('workoutLog', JSON.stringify(log));
    return [syncFromOldApp(), state.log.length, state.plan.length, state.bodyweight.length];
  }, [workout('2025-03-12T18:00:00.000Z', 'Monday', [set('100', '8')]), ...oldLog()]);
  assert.deepEqual(got, [{ added: 1 }, 2, 0, 0]);
  assert.equal(await page.evaluate(() => loadState().log.length), 2);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('imported workouts of this week count for bounties', async () => {
  const log = [workout('2026-12-28T09:00:00.000Z', 'Monday', [set('100', '8')])];
  const { browser, page } = await fresh({ oldApp: { plan: oldPlan(), log }, quests: true, clock: '2026-12-29T12:00:00Z' });
  await page.fill('#heroName', 'Kael');
  await page.click('#firstRun button:has-text("Begin")');
  const got = await page.evaluate(() => [state.quests.bounties.length, state.quests.bounties[0].progress, state.gold]);
  assert.deepEqual(got, [3, 1, 0]);
  await browser.close();
});

test('old-app session in progress comes across as a run in progress; broken old data is skipped', async () => {
  const plan = oldPlan();
  plan[0].session = { started: new Date().toISOString(), sets: { b: [{ weight: '100', reps: '8', time: '', done: true }, { weight: '100', reps: '', time: '', done: false }] } };
  const { browser, page, errors } = await fresh({ oldApp: { plan, log: '{not json', bodyweight: '{"a":1}' } });
  await page.fill('#heroName', 'Kael');
  await page.click('#firstRun button:has-text("Begin")');
  await page.click('#days button:has-text("Enter dungeon")');
  await page.click('#run .ex-title');
  const rows = page.locator('#run .set-row');
  assert.equal(await rows.nth(0).locator('input').first().inputValue(), '100');
  assert.equal(await rows.nth(0).locator('.tick.on').count(), 1);
  assert.equal(await rows.nth(1).locator('.tick.on').count(), 0);
  assert.deepEqual(await page.evaluate(() => [state.log.length, state.bodyweight.length]), [0, 0]);
  assert.deepEqual(errors, []);
  await browser.close();

  for (const oldApp of [
    { plan: '[null,3,{"exercises":[{"name":{"toString":1,"valueOf":1}}]}]', log: '[{"date":{"toString":1,"valueOf":1}}]', bodyweight: 'null' },
    { plan: '"x"', log: '[null,{"date":"never"},{"date":"2025-01-01","exercises":"x"}]', bodyweight: '[null]' }
  ]) {
    const broken = await fresh({ oldApp });
    assert.ok(await broken.page.isVisible('#firstRun'));
    await broken.page.fill('#heroName', 'Kael');
    await broken.page.click('#firstRun button:has-text("Begin")');
    assert.deepEqual(await broken.page.evaluate(() => [syncFromOldApp().added, state.log.length]), [0, 0]);
    assert.deepEqual(broken.errors, []);
    await broken.browser.close();
  }
});

test('imports a 1.0 array file and a 2.x object file', async () => {
  const { browser, page, errors } = await openApp({ state: { gold: 70 } });
  const v1 = JSON.stringify([{ name: 'Old Push', exercises: [{ name: 'Bench Press', sets: 3, reps: 10, weight: 95 }] }]);
  const one = await page.evaluate(json => [importFile(json), state.plan.map(d => d.name), state.plan[0].exercises[0].repMax, state.gold], v1);
  assert.deepEqual(one, [{ added: 0 }, ['Old Push'], 10, 70]);

  const v2 = JSON.stringify(oldData());
  const two = await page.evaluate(json => [importFile(json), importFile(json), state.plan.map(d => d.name), state.log.length, state.bodyweight.length], v2);
  assert.deepEqual(two, [{ added: 2 }, { added: 0 }, ['Old Push', 'Monday'], 2, 1]);
  assert.equal(await page.evaluate(() => loadState().log.length), 2);
  assert.match(await page.textContent('#days'), /Old Push/);

  // The same days again, now with a run in progress: the run lands on the day already there
  const running = oldPlan();
  running[0].exercises[0].id = 'other';
  running[0].session = { started: new Date().toISOString(), sets: { other: [{ weight: '100', reps: '8', done: true }] } };
  const run = await page.evaluate(json => {
    importFile(json);
    const day = state.plan[1];
    return [state.plan.length, day.session.sets[day.exercises[0].id][0].reps];
  }, JSON.stringify({ plan: running, log: [] }));
  assert.deepEqual(run, [2, '8']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('imports this game\'s own export and refuses other files', async () => {
  const { browser, page, errors } = await openApp({ state: { gold: 70 } });
  const got = await page.evaluate(() => {
    const backup = JSON.stringify(state);
    state.gold = 1;
    state.hero.name = 'Other';
    const restored = importFile(backup);
    const refused = ['nope', '{}', '7', 'null', '[]', '{"hero":{"name":"x"}}'].map(json => importFile(json));
    return [restored, refused, state.gold, loadState().hero.name];
  });
  assert.deepEqual(got, [{ added: 0 }, [false, false, false, false, false, false], 70, 'Tester']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a run in progress on an added day keeps its sets when exercise ids are already taken', async () => {
  const { browser, page, errors } = await openApp();
  const bench = { id: 'b', name: 'Bench Press' };
  const changed = [{ name: 'Monday', exercises: [bench, { id: 'c', name: 'Squat' }], session: {
    started: new Date().toISOString(), sets: { b: [{ weight: '100', reps: '8', done: true }] } } }];
  const got = await page.evaluate(([first, second]) => {
    importFile(first);
    // The same day, changed since in the old app, arrives by the first sync mid-workout
    localStorage.setItem('workoutPlan', second);
    syncFromOldApp();
    const day = state.plan[1], ids = state.plan.flatMap(d => d.exercises.map(e => e.id));
    return [state.plan.length, new Set(ids).size === ids.length, day.session.sets[day.exercises[0].id], Object.keys(day.session.sets).length];
  }, [JSON.stringify([{ name: 'Monday', exercises: [bench] }]), JSON.stringify(changed)]);
  assert.deepEqual(got, [2, true, [{ weight: '100', reps: '8', time: '', done: true }], 1]);
  assert.deepEqual(errors, []);
  await browser.close();
});
