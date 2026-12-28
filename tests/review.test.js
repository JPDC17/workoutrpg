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
  assert.equal(await hp(page), '0 / 3,000');            // full health, from before the light run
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

const WEEK_NOW = { clock: '2027-01-06T12:00:00.000Z', timezoneId: 'UTC' };   // a Wednesday
const bounty = (kind, extra = {}) => ({ id: kind, kind, target: 3, progress: 0, done: false, paid: false, rerolled: false, ...extra });
const quests = bounties => ({ weekStart: '2027-01-04', missedDungeonWeeks: 0, bounties });

test('a finished bounty that is not yet paid cannot be rerolled away', async () => {
  const { browser, page, errors } = await openApp({
    ...WEEK_NOW, quests: true,
    state: { plan: [bench()], gold: 500, quests: quests([bounty('dungeons'), bounty('sets', { target: 1 }), bounty('slay', { group: 'push' })]) }
  });
  await page.click('text=Enter dungeon');
  await page.click(`${card('Bench Press')} .ex-title`);
  await tick(page, 'Bench Press', 1);
  await page.click('nav.tabs [data-tab="quests"]');
  assert.equal(await page.locator('[data-bounty="sets"] button').count(), 0);
  assert.equal(await page.locator('[data-bounty="slay"] button').count(), 1);
  const got = await page.evaluate(() => { rerollBounty('sets'); return [state.gold, state.quests.bounties[1].id]; });
  assert.deepEqual(got, [500, 'sets']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('cardio time does not count toward the hold bounty, nor bring it into the pool', async () => {
  const run = { id: 'd1', name: 'Run', exercises: [{ id: 't', name: 'Treadmill' }, { id: 'p', name: 'Plank' }] };
  const { browser, page, errors } = await openApp({ ...WEEK_NOW, quests: true, state: { plan: [run] } });
  const got = await page.evaluate(() => {
    const entry = name => ({ exercises: [{ name, type: 'time', sets: [{ weight: '', reps: '', time: '600' }] }] });
    const hold = { kind: 'hold' };
    const inPool = () => bountyPool([]).some(([kind]) => kind === 'hold');
    const out = [bountyProgress(hold, [entry('Treadmill')]), bountyProgress(hold, [entry('Plank')]), inPool()];
    state.plan[0].exercises = [newExercise('Treadmill')];
    return out.concat(inPool());
  });
  assert.deepEqual(got, [0, 600, true, false]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Abandon run goes back to the dungeon list and forgets the open run', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [bench()] } });
  const view = async () => [await page.isVisible('#dungeonList'), await page.isVisible('#run'),
    await page.evaluate(() => state.settings.openRun)];
  await page.click('text=Enter dungeon');
  await page.click('text=Abandon run');                              // nothing ticked: nothing to confirm
  assert.deepEqual(await view(), [true, false, null]);
  await page.click('text=Enter dungeon');
  await page.click(`${card('Bench Press')} .ex-title`);
  await tick(page, 'Bench Press', 1);
  page.once('dialog', d => d.dismiss());
  await page.click('text=Abandon run');
  assert.deepEqual(await view(), [false, true, 'd1']);               // cancelled: still in the run
  accept(page);
  await page.click('text=Abandon run');
  assert.deepEqual(await view(), [true, false, null]);
  assert.equal(await page.evaluate(() => state.plan[0].session), null);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a failed import replaces the note left by an earlier one', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [bench()] } });
  await page.click('nav.tabs [data-tab="chronicle"]');
  page.on('dialog', d => d.accept());
  const pick = body => page.setInputFiles('#importInput', { name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  await pick(await page.evaluate(() => JSON.stringify(state)));
  await page.waitForSelector('#settings [role="status"]:has-text("Save loaded.")');
  await pick('not a save');
  await page.waitForSelector('#settings [role="status"]:has-text("That file is not a workout save.")', { timeout: 3000 });
  assert.doesNotMatch(await page.textContent('#settings'), /Save loaded/);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('monster health follows the last non-light session; Last and suggestions follow the latest', async () => {
  const light = past(1, '70', { light: true });
  const { browser, page, errors } = await openApp({ state: { plan: [bench()], log: [light, past(3, '100')] } });
  await page.click('text=Enter dungeon');
  assert.equal(await hp(page), '0 / 3,000');
  assert.match(await page.textContent(`${card('Bench Press')} .ex-last`), /Last: 70 × 10, 10, 10/);
  await page.click(`${card('Bench Press')} .ex-title`);
  assert.equal(await page.getAttribute(`${card('Bench Press')} [aria-label="Set 1 weight"]`, 'placeholder'), '70');
  await page.click('#lightBtn');
  assert.equal(await hp(page), '0 / 2,100');                         // 70% of the full day, not of the easy one
  // With nothing but light sessions, the latest one is all there is
  assert.equal(await page.evaluate(() => { state.log = [state.log[0]]; return monsterHealth(state.plan[0].exercises[0], false); }), 2100);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('ranks past Act V are called Descent and the third look Hexknight; a saved hexblade still loads', async () => {
  const many = Array.from({ length: 70 }, (_, k) => past(k + 1, String(100 + 70 - k), {
    exercises: [{ name: 'Bench Press', type: 'weight', sets: [1, 2, 3].map(() => set(String(100 + 70 - k), '10', true)) }]
  }));
  const { browser, page, errors } = await openApp({
    quests: true, state: { hero: { name: 'Kael', archetype: 'hexblade' }, plan: [bench()], log: many }
  });
  assert.equal(await page.evaluate(() => state.hero.archetype), 'hexblade');
  const rendered = () => page.evaluate(() => [document.body.innerText,
    ...[...document.querySelectorAll('[aria-label], [placeholder], [title]')].map(e => e.getAttribute('aria-label') || e.title || e.placeholder)].join('\n'));
  let all = '';
  for (const tab of ['dungeons', 'quests', 'hero', 'chronicle']) {
    await page.click(`nav.tabs [data-tab="${tab}"]`);
    all += await rendered();
  }
  await page.evaluate(() => { state.hero = null; renderFirstRun(); });
  all += await rendered();
  assert.match(all, /Descent 1/i);
  assert.match(all, /Hexknight/);
  assert.doesNotMatch(all, /torment|hexblade/i);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('history-derived numbers follow the Chronicle through clear, delete and import', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [bench()], log: [past(2, '100')] } });
  const view = () => page.evaluate(() => {
    const p = computeProgress(state);
    return [p.workouts, p.sets, p.xp, bestSoFar('Bench Press').e1rm.toFixed(0), lastSession('Bench Press').sets[0].weight,
      monsterHealth(state.plan[0].exercises[0], false)];
  });
  assert.deepEqual(await view(), [1, 3, 10, '133', '100', 3000]);
  // What a caller does with a best must not leak into the next answer
  await page.evaluate(() => addToBest(bestSoFar('Bench Press'), { weight: '500', reps: '5', time: '' }));
  assert.equal((await view())[3], '133');
  await page.click('text=Enter dungeon');
  await page.click(`${card('Bench Press')} .ex-title`);
  await page.fill(`${card('Bench Press')} [aria-label="Set 1 weight"]`, '120');
  await page.fill(`${card('Bench Press')} [aria-label="Set 1 reps"]`, '10');
  await tick(page, 'Bench Press', 1);
  await page.click('#run >> text=Clear dungeon');
  const cleared = await view();
  assert.deepEqual(cleared.filter((_, k) => k !== 2), [2, 4, '160', '120', 1200]);
  accept(page);
  await page.evaluate(() => deleteEntry(state.log[0].id));
  const [workouts, sets, , best, last, health] = await view();
  assert.deepEqual([workouts, sets, best, last, health], [1, 3, '133', '100', 3000]);
  await page.evaluate(entry => importFile(JSON.stringify({ plan: [], log: [entry] })), { ...past(1, '150'), day: 'Old' });
  assert.deepEqual((await view()).filter((_, k) => k !== 2), [2, 6, '200', '150', 4500]);
  assert.deepEqual(errors, []);
  await browser.close();
});
