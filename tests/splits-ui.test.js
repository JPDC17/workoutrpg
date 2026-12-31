const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const MONDAY = '2027-01-04T12:00:00.000Z';
const NEXT_MONDAY = '2027-01-11T12:00:00.000Z';
const open = (opts = {}) => openApp({ clock: MONDAY, timezoneId: 'UTC', ...opts });

const card = '#splitCard';
const startBtn = `${card} button:text-is("Start")`;
const dayBtn = n => `${card} button:text-is("Day ${n}")`;
const rerollBtn = `${card} button:text-is("Reroll")`;
const back = page => page.click('#run >> text=Back');
const plan = page => page.evaluate(() => state.plan.map(d => ({ split: d.split, name: d.name, ex: d.exercises.map(e => e.name) })));
const exNames = async (page, split) => (await plan(page)).find(d => d.split === split).ex;
const nextText = page => page.textContent(`${card} .split-next`);
const tickFirst = (page, i = 0) => page.evaluate(n => toggleDone(n, state.plan[n].exercises[0].id, 0), i);

test('Splits card shows Next up: Day 1 on a fresh save; Start creates the Day 1 dungeon with 7 monsters and opens the run', async () => {
  const { browser, page, errors } = await open();
  assert.equal(await nextText(page), 'Next up: Day 1 \u00b7 Push + Core');
  // between the bounty strip and the dungeon list
  assert.equal(await page.evaluate(() => !!(el('bountyStrip').compareDocumentPosition(el('splitCard')) & 4)
    && !!(el('splitCard').compareDocumentPosition(el('days')) & 4)), true);
  // looking at the card creates nothing; it lists the six rotating picks
  const preview = await page.locator(`${card} li strong`).allTextContents();
  assert.equal(preview.length, 6);
  assert.deepEqual(await page.evaluate(() => [state.plan.length, state.splits.days[1]]), [0, null]);

  await page.click(startBtn);
  assert.ok(await page.isVisible('#run'));
  assert.equal(await page.locator('#run .monster').count(), 7);
  const days = await plan(page);
  assert.deepEqual([days.length, days[0].split, days[0].name], [1, 1, 'Day 1 \u00b7 Push + Core']);
  assert.deepEqual(days[0].ex, ['Bench Press', ...preview]);

  await back(page);
  assert.equal(await page.textContent('.dungeon-card .split-label'), 'Split \u00b7 Week of ' + await page.evaluate(() => fmtDay('2027-01-04')));
  await page.reload();
  assert.equal((await plan(page))[0].split, 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('clearing Day 1 makes Next up Day 2; clearing Day 3 wraps to Day 1', async () => {
  const { browser, page, errors } = await open();
  for (const [day, next] of [[1, 'Day 2 \u00b7 Pull + Core'], [3, 'Day 1 \u00b7 Push + Core']]) {
    await page.click(dayBtn(day));
    await tickFirst(page, await page.evaluate(n => state.plan.findIndex(d => d.split === n), day));
    await page.click('#run >> text=Clear dungeon');
    await page.click('#results >> text=Return');
    assert.equal(await nextText(page), 'Next up: ' + next);
  }
  await page.reload();
  assert.equal(await page.evaluate(() => state.splits.next), 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Day 2 / Day 3 buttons generate and open that day without changing next', async () => {
  const { browser, page } = await open({ state: { plan: [{ name: 'Mine', exercises: [{ name: 'Squat' }] }] } });
  for (const day of [3, 2]) {
    await page.click(dayBtn(day));
    assert.equal(await page.locator('#run .monster').count(), 7);
    assert.match(await page.textContent('#run .day-label'), new RegExp('^Day ' + day));
    await back(page);
  }
  assert.equal(await page.evaluate(() => state.splits.next), 1);
  // new split days go after the other split days, the user's own day stays
  assert.deepEqual((await plan(page)).map(d => d.split), [undefined, 3, 2]);
  await browser.close();
});

test('same week: Start twice gives the same exercises; next week (clock) gives different rotating ones, main lift unchanged', async () => {
  const { browser, page } = await open();
  await page.click(startBtn);
  const ids = () => page.evaluate(() => state.plan[0].exercises.map(e => e.id));
  const first = await exNames(page, 1), firstIds = await ids();
  await back(page);
  await page.click(startBtn);
  assert.deepEqual(await exNames(page, 1), first);
  assert.deepEqual(await ids(), firstIds);       // not rebuilt
  await back(page);

  await page.clock.setSystemTime(new Date(NEXT_MONDAY));
  await page.click(startBtn);
  const second = await exNames(page, 1);
  assert.equal(second[0], 'Bench Press');
  second.slice(1).forEach((n, k) => assert.notEqual(n, first[k + 1]));
  await back(page);
  assert.match(await page.textContent('.split-label'), /Jan 11|11 Jan/);
  await browser.close();
});

test('Reroll changes rotating picks, keeps the main lift, and is refused with a banner while a set is ticked', async () => {
  const { browser, page, errors } = await open();
  await page.click(startBtn);
  const first = await exNames(page, 1);
  await back(page);
  await page.click(rerollBtn);
  const second = await exNames(page, 1);
  assert.equal(second[0], 'Bench Press');
  second.slice(1).forEach((n, k) => assert.notEqual(n, first[k + 1]));
  assert.deepEqual(await page.locator(`${card} li strong`).allTextContents(), second.slice(1));
  assert.ok(await page.isHidden('#run'));

  await page.click(startBtn);
  await tickFirst(page);
  await back(page);
  const snapshot = () => page.evaluate(() => JSON.stringify([state.plan, state.splits]));
  const before = await snapshot();
  await page.click(rerollBtn);
  assert.equal(await page.textContent('#toast'), 'Finish or abandon Day 1 first.');
  assert.ok(await page.isHidden('#run'));
  assert.equal(await snapshot(), before);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Start and Day N resume a run with ticked sets as it is, even in a new week', async () => {
  const { browser, page, errors } = await open();
  await page.click(startBtn);
  await tickFirst(page);
  const snapshot = () => page.evaluate(() => JSON.stringify([state.plan, state.splits]));
  const before = await snapshot();
  await back(page);
  for (const week of [MONDAY, NEXT_MONDAY]) {
    await page.clock.setSystemTime(new Date(week));
    for (const button of [startBtn, dayBtn(1)]) {
      await page.click(button);
      assert.ok(await page.isVisible('#run'));
      assert.equal(await page.locator('#run .monster').count(), 7);
      assert.equal(await snapshot(), before);
      await back(page);
    }
  }
  // another day can still be started, and leaves the ticked sets alone
  await page.click(dayBtn(2));
  assert.equal(await page.evaluate(() => Object.values(state.plan[0].session.sets)[0][0].done), true);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a run with nothing ticked does not block a new week', async () => {
  const { browser, page } = await open();
  await page.click(startBtn);
  await page.evaluate(() => { const d = state.plan[0]; updateSet(0, d.exercises[0].id, 0, 'reps', '5'); toggleLight(0); });
  await back(page);
  await page.clock.setSystemTime(new Date(NEXT_MONDAY));
  await page.click(startBtn);
  assert.deepEqual(await page.evaluate(() => [state.plan[0].session, state.plan[0].light]), [null, false]);
  await browser.close();
});

test('a deleted split dungeon is recreated by Start; other dungeons untouched', async () => {
  const { browser, page } = await open({ state: { plan: [{ name: 'Mine', exercises: [{ name: 'Squat' }] }] } });
  page.on('dialog', d => d.accept());
  await page.click(startBtn);
  await back(page);
  const mine = await page.evaluate(() => JSON.stringify(state.plan[0]));
  const first = await exNames(page, 1);
  await page.click('.dungeon-card[data-day="1"] >> text=Delete');
  assert.equal((await plan(page)).length, 1);
  await page.click(startBtn);
  assert.deepEqual(await exNames(page, 1), first);
  assert.equal(await page.evaluate(() => JSON.stringify(state.plan[0])), mine);
  // exercises added by hand stay for the rest of the week
  await back(page);
  await page.evaluate(() => state.plan[1].exercises.push(newExercise('Kickbacks')));
  await page.click(startBtn);
  assert.deepEqual(await exNames(page, 1), [...first, 'Kickbacks']);
  assert.equal(await page.evaluate(() => JSON.stringify(state.plan[0])), mine);
  await browser.close();
});

test('only one dungeon per split number: copies and bad values lose the mark', async () => {
  const day = (split, name) => ({ name, split, exercises: [] });
  const { browser, page } = await open({ state: { plan: [day(1, 'a'), day(1, 'b'), day(7, 'c'), day('2', 'd')] } });
  assert.deepEqual((await plan(page)).map(d => d.split), [1, undefined, undefined, undefined]);
  await page.evaluate(() => duplicateDay(0));
  assert.deepEqual((await plan(page)).map(d => d.split), [1, undefined, undefined, undefined, undefined]);
  await browser.close();
});

const swap = async (page, k, name) => {
  await page.evaluate(n => openLibrary('swap', 0, state.plan[0].exercises[n].id), k);
  await page.evaluate(n => pickFromLibrary(n), name);      // the sheet opens on alternatives only
};

test('swap inside a split day is kept for the week; next week regenerates it', async () => {
  const { browser, page, errors } = await open();
  await page.click(startBtn);
  const first = await exNames(page, 1);
  // one name outside the slot's pools (main lift) and one in a rotating slot
  await swap(page, 0, 'Decline Bench Press');
  await swap(page, 3, 'Leg Press');
  const mine = await exNames(page, 1);
  assert.deepEqual([mine[0], mine[3], mine.length], ['Decline Bench Press', 'Leg Press', 7]);
  await back(page);
  const ids = () => page.evaluate(() => state.plan[0].exercises.map(e => e.id));
  const before = await ids();
  await page.reload();
  await page.click(startBtn);
  assert.deepEqual(await exNames(page, 1), mine);
  assert.deepEqual(await ids(), before);       // not rebuilt
  assert.deepEqual(await page.evaluate(() => [state.splits.days[1].picks.main, state.splits.days[1].picks.delts]), ['Decline Bench Press', 'Leg Press']);
  // a deleted dungeon comes back with the swaps
  await back(page);
  await page.evaluate(() => { state.plan = []; });
  await page.click(dayBtn(1));
  assert.deepEqual(await exNames(page, 1), mine);
  await back(page);
  // Reroll keeps the main lift as the user left it
  await page.click(rerollBtn);
  const rerolled = await exNames(page, 1);
  assert.equal(rerolled[0], 'Decline Bench Press');
  assert.notEqual(rerolled[3], 'Leg Press');

  await page.clock.setSystemTime(new Date(NEXT_MONDAY));
  await page.click(startBtn);
  const second = await exNames(page, 1);
  assert.equal(second[0], 'Bench Press');
  assert.notEqual(second[3], 'Leg Press');
  assert.notDeepEqual(second, first);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a removed exercise stays out for the week, can be added back, and returns next week', async () => {
  const { browser, page, errors } = await open();
  page.on('dialog', d => d.accept());
  await page.click(startBtn);
  const first = await exNames(page, 1);
  const remove = k => page.evaluate(n => deleteExercise(0, state.plan[0].exercises[n].id), k);
  await remove(2);
  const short = first.filter((_, k) => k !== 2);
  await back(page);
  await page.click(startBtn);
  assert.deepEqual(await exNames(page, 1), short);
  await back(page);
  await page.reload();
  await page.click(dayBtn(1));
  assert.deepEqual(await exNames(page, 1), short);
  // adding it back by hand puts it back in its slot
  await page.evaluate(() => openLibrary('add', 0));
  await page.click(`.lib-item[data-name="${first[2]}"]`);
  await page.click('#libDone');
  await back(page);
  await page.click(startBtn);
  assert.deepEqual(await exNames(page, 1), [...short, first[2]]);   // where the user put it
  await remove(6);
  await back(page);
  await page.clock.setSystemTime(new Date(NEXT_MONDAY));
  await page.click(startBtn);
  assert.equal((await exNames(page, 1)).length, 7);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('history carries over: Last shows the previous Bench Press session on Day 1', async () => {
  const log = [{ date: '2026-12-28T12:00:00.000Z', day: 'Old', xp: 1, exercises: [
    { name: 'Bench Press', type: 'weight', sets: [{ weight: '135', reps: '8' }, { weight: '135', reps: '7' }] }] }];
  const { browser, page } = await open({ state: { log } });
  await page.click(startBtn);
  assert.match(await page.locator('#run .monster').first().textContent(), /Last[^]*135 \u00d7 8, 7/);
  await browser.close();
});

test('a stored pick that is not in its slot is redrawn alone; the others and rerolls are kept', async () => {
  const { browser, page } = await open();
  const r = await page.evaluate(() => {
    const good = { ...ensureSplitDay(1), };
    state.splits.days[1] = { weekStart: '2027-01-04', rerolls: 2, picks: { ...good, main: 'Squat', delts: 'Leg Press' } };
    delete state.splits.days[1].picks.core;
    const fixed = ensureSplitDay(1);
    return { good, fixed, entry: state.splits.days[1], slots: SPLITS[0].slots, again: ensureSplitDay(1) };
  });
  assert.equal(r.entry.rerolls, 2);
  assert.equal(r.fixed.main, 'Bench Press');
  for (const id of ['shoulders', 'chest2', 'triceps', 'cardio']) assert.equal(r.fixed[id], r.good[id], id);
  for (const s of r.slots.filter(s => !s.fixed)) assert.ok([...s.free, ...s.machine].includes(r.fixed[s.id]), s.id);
  assert.equal(new Set(Object.values(r.fixed)).size, 7);
  assert.deepEqual(r.again, r.fixed);
  await browser.close();
});

test('footer reads Workout RPG - Version 1.7; no sideways scroll at 320px; buttons \u226544px', async () => {
  const { browser, page, errors } = await open({ viewport: { width: 320, height: 640 } });
  assert.equal(await page.textContent('footer'), 'Workout RPG - Version 1.7');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(await fits());
  const boxes = await page.locator(`${card} button`).evaluateAll(bs => bs.map(b => b.getBoundingClientRect().toJSON()));
  assert.equal(boxes.length, 5);
  for (const b of boxes) assert.ok(b.width >= 44 && b.height >= 44);
  // compact: the dungeon list starts above the fold, and the picks are folded away
  assert.ok((await page.locator(card).boundingBox()).height <= 220);
  assert.ok(await page.isHidden(`${card} li`));
  const summary = await page.locator(`${card} summary`).boundingBox();
  assert.ok(summary.width >= 44 && summary.height >= 44);
  await page.click(`${card} summary`);
  assert.ok(await page.isVisible(`${card} li >> nth=0`));
  assert.ok(await fits());
  await page.click(startBtn);
  await back(page);
  assert.ok(await page.isVisible(`${card} li >> nth=0`));   // stays open over a redraw
  assert.ok(await fits());
  assert.deepEqual(errors, []);
  await browser.close();
});
