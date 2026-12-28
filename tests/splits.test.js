const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const WEEK = '2027-01-04'; // a Monday

test('every pool name exists in LIBRARY; slots per day are 7; main lifts fixed', async () => {
  const { browser, page, errors } = await openApp();
  const r = await page.evaluate(() => {
    const all = Object.values(LIBRARY).flat();
    return {
      missing: SPLITS.flatMap(s => s.slots.flatMap(x => [x.fixed, ...x.free, ...x.machine].filter(Boolean))).filter(n => !all.includes(n)),
      days: SPLITS.map(s => [s.day, s.name, s.slots.length, s.slots[0].fixed, s.slots.map(x => x.id).join()])
    };
  });
  assert.deepEqual(r.missing, []);
  assert.deepEqual(r.days, [
    [1, 'Day 1 \u00b7 Push + Core', 7, 'Bench Press', 'main,shoulders,chest2,delts,triceps,core,cardio'],
    [2, 'Day 2 \u00b7 Pull + Core', 7, 'Barbell Row', 'main,vertical,row2,rear,biceps,core,cardio'],
    [3, 'Day 3 \u00b7 Legs + Core', 7, 'Squat', 'main,hinge,single,posterior,calves,core,cardio']
  ]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('same week + day + rerolls gives the same picks; a different week gives different rotating picks', async () => {
  const { browser, page } = await openApp();
  const r = await page.evaluate(week => [1, 2, 3].map(d => ({
    a: pickSplit(d, week, 0), b: pickSplit(d, week, 0),
    next: pickSplit(d, '2027-01-11', 0), rerolled: pickSplit(d, week, 1)
  })), WEEK);
  for (const x of r) {
    assert.deepEqual(x.a, x.b);
    assert.notDeepEqual(x.a, x.next);
    assert.notDeepEqual(x.a, x.rerolled);
    assert.equal(x.a.main, x.next.main);
  }
  await browser.close();
});

// 50 consecutive weeks of each day, each avoiding the one before
const fiftyWeeks = () => [1, 2, 3].map(d => {
  const weeks = [];
  let avoid = {};
  for (let n = 0; n < 50; n++) {
    const date = new Date(2027, 0, 4 + 7 * n, 12);
    const picks = pickSplit(d, localDay(date), 0, avoid);
    weeks.push(picks);
    avoid = Object.fromEntries(Object.entries(picks).map(([k, v]) => [k, [v]]));
  }
  return { slots: SPLITS[d - 1].slots, weeks };
});

test('no exercise repeats within a day', async () => {
  const { browser, page } = await openApp();
  for (const { weeks } of await page.evaluate(fiftyWeeks)) {
    for (const p of weeks) {
      assert.equal(Object.keys(p).length, 7);
      assert.equal(new Set(Object.values(p)).size, 7, JSON.stringify(p));
    }
  }
  await browser.close();
});

test('free first: over 50 weeks no machine is picked while a free option is left', async () => {
  const { browser, page } = await openApp();
  for (const { slots, weeks } of await page.evaluate(fiftyWeeks)) {
    for (const p of weeks) for (const s of slots) assert.ok(!s.machine.includes(p[s.id]), s.id + ' ' + p[s.id]);
  }
  await browser.close();
});

test("avoid last week: a slot with 2 or more free options never repeats last week's pick", async () => {
  const { browser, page } = await openApp();
  for (const { slots, weeks } of await page.evaluate(fiftyWeeks)) {
    for (let n = 1; n < weeks.length; n++) {
      for (const s of slots.filter(s => s.free.length >= 2)) assert.notEqual(weeks[n][s.id], weeks[n - 1][s.id], s.id);
    }
  }
  await browser.close();
});

test('exhausted pool falls back to machine, then to ignoring avoid, never undefined', async () => {
  const { browser, page } = await openApp();
  const r = await page.evaluate(week => [1, 2, 3].map(d => {
    const slots = SPLITS[d - 1].slots;
    const noFree = Object.fromEntries(slots.map(s => [s.id, s.free]));
    const nothing = Object.fromEntries(slots.map(s => [s.id, [...s.free, ...s.machine]]));
    return { slots, noFree: pickSplit(d, week, 0, noFree), nothing: pickSplit(d, week, 0, nothing) };
  }), WEEK);
  for (const { slots, noFree, nothing } of r) {
    for (const s of slots.filter(s => !s.fixed)) {
      // with no machine pool there is nothing to fall back to, so the avoid rule is dropped
      assert.ok((s.machine.length ? s.machine : s.free).includes(noFree[s.id]), s.id + ' ' + noFree[s.id]);
      assert.ok(s.free.includes(nothing[s.id]), s.id + ' ' + nothing[s.id]);
    }
  }
  await browser.close();
});

test('cardio slot is time type 600-720 s; interval note on jump rope, battle ropes, burpees', async () => {
  const { browser, page } = await openApp();
  const r = await page.evaluate(() => {
    const picks = pickSplit(1, '2027-01-04', 0);
    const last = name => splitExercises(1, { ...picks, cardio: name })[6];
    const core = name => splitExercises(1, { ...picks, core: name })[5];
    return {
      cardio: ['Jump Rope', 'Battle Ropes', 'Burpees', 'Incline Walk'].map(last),
      all: splitExercises(1, picks), hold: core('Plank'), reps: core('Dead Bug'),
      single: splitExercises(3, pickSplit(3, '2027-01-04', 0))[2]
    };
  });
  for (const c of r.cardio) assert.deepEqual([c.type, c.sets, c.timeMin, c.timeMax], ['time', 1, 600, 720]);
  assert.deepEqual(r.cardio.map(c => c.notes), ['Intervals: 40 s on, 20 s off', 'Intervals: 40 s on, 20 s off', 'Intervals: 40 s on, 20 s off', '']);
  assert.equal(r.all.length, 7);
  const main = r.all[0];
  assert.deepEqual([main.name, main.type, main.sets, main.repMin, main.repMax, main.notes], ['Bench Press', 'weight', 3, 6, 10, 'Rest 2 min']);
  assert.deepEqual([r.hold.type, r.hold.sets, r.hold.timeMin, r.hold.timeMax], ['time', 2, 30, 60]);
  assert.deepEqual([r.reps.type, r.reps.sets, r.reps.repMin, r.reps.repMax], ['reps', 2, 10, 15]);
  assert.deepEqual([r.single.sets, r.single.repMin, r.single.repMax, r.single.notes], [2, 10, 12, 'Reps per leg']);
  await browser.close();
});

test('week rolls at local Monday 00:00 (Sunday 23:59 vs Monday 00:01)', async () => {
  const { browser, page } = await openApp({ timezoneId: 'Australia/Sydney' });
  const r = await page.evaluate(() => {
    const sunday = ensureSplitDay(1, new Date(2027, 0, 10, 23, 59));
    const again = ensureSplitDay(1, new Date(2027, 0, 4, 0, 1));
    const before = state.splits.days[1];
    const monday = ensureSplitDay(1, new Date(2027, 0, 11, 0, 1));
    return { sunday, again, before, monday, after: state.splits.days[1], last: state.splits.lastWeek[1],
      stored: JSON.parse(localStorage.getItem(STORAGE_KEY)).splits };
  });
  assert.deepEqual(r.again, r.sunday);
  assert.equal(r.before.weekStart, '2027-01-04');
  assert.equal(r.after.weekStart, '2027-01-11');
  assert.deepEqual(r.last, r.sunday);
  assert.notDeepEqual(r.monday, r.sunday);
  assert.deepEqual(r.stored.days[1].picks, r.monday);
  await browser.close();
});

test('reroll keeps the main lift and avoids the current picks, and survives a reload', async () => {
  const { browser, page } = await openApp();
  const r = await page.evaluate(() => {
    const first = ensureSplitDay(2), second = rerollSplitDay(2);
    return { first, second, entry: state.splits.days[2], free: SPLITS[1].slots };
  });
  assert.equal(r.second.main, 'Barbell Row');
  for (const s of r.free.filter(s => !s.fixed)) assert.notEqual(r.second[s.id], r.first[s.id], s.id);
  assert.equal(r.entry.rerolls, 1);
  await page.reload();
  assert.deepEqual(await page.evaluate(() => [state.splits.days[2], ensureSplitDay(2)]), [r.entry, r.second]);
  await browser.close();
});

test('old save without splits loads with defaults; bad data is cleaned', async () => {
  const { browser, page, errors } = await openApp();
  const empty = { next: 1, days: { 1: null, 2: null, 3: null }, lastWeek: { 1: null, 2: null, 3: null } };
  assert.deepEqual(await page.evaluate(() => state.splits), empty);
  assert.deepEqual(await page.evaluate(() => cleanState({ splits: { next: 7, days: { 1: { weekStart: 'x', picks: {} }, 2: 5 }, lastWeek: [1] } }).splits), empty);
  assert.deepEqual(errors, []);
  await browser.close();
});
