const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = i => `.dungeon-card[data-day="${i}"]`;
const names = page => page.evaluate(() => state.plan.map(d => d.name));
const exNames = (page, i = 0) => page.evaluate(n => state.plan[n].exercises.map(e => e.name), i);
const item = name => `.lib-item[data-name="${name}"]`;

async function addDay(page, name) {
  await page.fill('#newDayName', name);
  await page.press('#newDayName', 'Enter');
}

test('add a day shows a dungeon card with a generated name and the user name', async () => {
  const { browser, page, errors } = await openApp();
  await addDay(page, 'Monday · Push');
  assert.equal(await page.locator('.dungeon-card').count(), 1);
  const name = await page.textContent('.dungeon-name');
  assert.match(name, /^The [A-Z]\w+ [A-Z]\w+$/);
  assert.equal(await page.textContent('.day-label'), 'Monday · Push');
  assert.match(await page.textContent('.foes'), /0 foes/);
  assert.equal(await page.inputValue('#newDayName'), '');
  await page.reload();
  assert.equal(await page.textContent('.dungeon-name'), name);
  assert.equal(await page.textContent('.day-label'), 'Monday · Push');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('dungeon names come from the day id and the word lists are large and single words', async () => {
  const { browser, page } = await openApp();
  const r = await page.evaluate(() => ({
    same: dungeonName({ id: 'abc' }) === dungeonName({ id: 'abc' }),
    distinct: new Set(Array.from({ length: 200 }, (_, n) => dungeonName({ id: 'd' + n }))).size,
    adj: new Set(DUNGEON_ADJECTIVES).size, places: new Set(DUNGEON_PLACES).size,
    words: DUNGEON_ADJECTIVES.concat(DUNGEON_PLACES).every(w => /^[A-Z]\w+$/.test(w))
  }));
  assert.ok(r.same && r.words);
  assert.ok(r.distinct > 100 && r.adj >= 20 && r.places >= 20);
  await browser.close();
});

test('a card shows foes, family icons, light day and calls openRun', async () => {
  const plan = [{ name: 'Mix', light: true, exercises: [{ name: 'Bench Press' }, { name: 'Squat' }, { name: 'My Lift' }] }];
  const { browser, page, errors } = await openApp({ state: { plan } });
  assert.match(await page.textContent('.foes'), /3 foes/);
  assert.equal(await page.locator('.light-badge').count(), 1);
  assert.deepEqual(await page.$$eval('.foe-icons .foe-icon', a => a.map(x => x.dataset.group)), ['push', 'legs', 'custom']);
  assert.equal(await page.locator('.foe-icons svg').count(), 3);
  await page.evaluate(() => { window.openRun = i => { window.ran = i; }; });
  await page.click('text=Enter dungeon');
  assert.equal(await page.evaluate(() => window.ran), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('picker adds by tapping, undo, no duplicate, closes on Done, Escape and backdrop', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [{ name: 'Push', exercises: [] }] } });
  await page.click('text=+ Add monster');
  assert.ok(await page.isVisible('#sheet'));
  assert.equal(await page.locator('#libChips button.on').textContent(), 'All');
  assert.equal(await page.locator('#libList .lib-item').count(), 154);

  await page.click(item('Bench Press'));
  assert.deepEqual(await exNames(page), ['Bench Press']);
  assert.match(await page.textContent('#libDone'), /1 added/);
  await page.click(item('Bench Press'));
  assert.deepEqual(await exNames(page), []);

  await page.click(item('Bench Press'));
  await page.click('#libDone');
  assert.ok(await page.isHidden('#sheet'));
  await page.click('text=+ Add monster');
  await page.click(item('Bench Press'));
  assert.match(await page.textContent('#toast'), /already in/);
  assert.deepEqual(await exNames(page), ['Bench Press']);

  await page.fill('#libSearch', 'calf');
  assert.equal(await page.locator('#libList .lib-item').count(), 4); // "Legs - Calves" minus Tibialis, plus Leg Press Calf Raise
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#sheet'));
  await page.click('text=+ Add monster');
  assert.equal(await page.inputValue('#libSearch'), '');
  await page.mouse.click(5, 5);
  assert.ok(await page.isHidden('#sheet'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('picker opens on Recent when there is history', async () => {
  const log = [null, { date: '2026-12-21', exercises: [{ name: 'Squat' }, { name: 'My Lift' }] }, { date: '2026-12-14', exercises: [{ name: 'Bench Press' }, { name: 'Squat' }] }];
  const { browser, page, errors } = await openApp({ state: { plan: [{ name: 'Legs' }], log } });
  await page.click('text=+ Add monster');
  assert.equal(await page.locator('#libChips button.on').textContent(), 'Recent');
  assert.deepEqual(await page.$$eval('#libList .lib-item', a => a.map(x => x.dataset.name)), ['Squat', 'Bench Press']);
  await page.click('#libChips button:has-text("Legs")');
  assert.ok((await page.$$eval('#libList h3', a => a.map(x => x.textContent))).every(h => h.startsWith('Legs')));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('swap offers alternatives from the same muscle group and keeps targets', async () => {
  const ex = { id: 'x1', name: 'Bench Press', sets: 5, repMin: 4, repMax: 6, rir: 'RIR 1', notes: 'slow' };
  const session = { started: '2026-12-28T10:00:00.000Z', sets: { x1: [{ weight: '135', reps: '5', done: true }] } };
  const { browser, page, errors } = await openApp({ state: { plan: [{ name: 'Push', exercises: [ex], session }] } });
  await page.evaluate(() => openLibrary('swap', 0, 'x1'));
  assert.equal(await page.textContent('#sheetTitle'), 'Swap Bench Press');
  assert.equal(await page.locator('#libChips button.on').textContent(), 'Alternatives');
  assert.deepEqual(await page.$$eval('#libList h3', a => a.map(x => x.textContent)), ['Push - Chest']);
  assert.equal(await page.locator(item('Bench Press')).count(), 0);
  await page.click(item('Incline Bench Press'));
  assert.ok(await page.isHidden('#sheet'));
  const after = await page.evaluate(() => state.plan[0]);
  const e = after.exercises[0];
  assert.deepEqual([e.id, e.name, e.sets, e.repMin, e.repMax, e.rir, e.notes], ['x1', 'Incline Bench Press', 5, 4, 6, 'RIR 1', 'slow']);
  assert.deepEqual(after.session.sets, {});
  assert.deepEqual(errors, []);
  await browser.close();
});

test('swap refuses an exercise that is already in the day', async () => {
  const exercises = [{ id: 'x1', name: 'Bench Press' }, { id: 'x2', name: 'Incline Bench Press' }];
  const session = { started: '2026-12-28T10:00:00.000Z', sets: { x1: [{ weight: '135', reps: '5', done: true }] } };
  const { browser, page, errors } = await openApp({ state: { plan: [{ name: 'Push', exercises, session }] } });
  await page.evaluate(() => openLibrary('swap', 0, 'x1'));
  const before = await page.evaluate(() => JSON.stringify(state.plan));
  await page.click(item('Incline Bench Press'));
  assert.match(await page.textContent('#toast'), /already in/);
  assert.ok(await page.isVisible('#sheet'));
  assert.equal(await page.evaluate(() => JSON.stringify(state.plan)), before);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('days can be renamed, copied (new exercise ids), collapsed and deleted', async () => {
  const session = { started: '2026-12-28T10:00:00.000Z', sets: {} };
  const plan = [{ name: 'Push', exercises: [{ name: 'Bench Press' }], session }];
  const { browser, page, errors } = await openApp({ state: { plan } });

  page.once('dialog', d => d.accept('  Chest day  '));
  await page.click(`${card(0)} >> text=Rename`);
  assert.deepEqual(await names(page), ['Chest day']);

  await page.click(`${card(0)} >> text=Copy`);
  assert.deepEqual(await names(page), ['Chest day', 'Chest day (copy)']);
  const [a, b] = await page.evaluate(() => state.plan);
  assert.notEqual(a.id, b.id);
  assert.notEqual(a.exercises[0].id, b.exercises[0].id);
  assert.equal(b.session, null);

  await page.click(`${card(0)} .day-title`);
  assert.equal(await page.locator(`${card(0)} >> text=Rename`).count(), 0);
  assert.ok(await page.isVisible(`${card(0)} >> text=Enter dungeon`));
  await page.reload();
  assert.equal(await page.evaluate(() => state.plan[0].collapsed), true);

  page.once('dialog', d => d.dismiss());
  await page.click(`${card(1)} >> text=Delete`);
  assert.equal((await names(page)).length, 2);
  page.once('dialog', d => d.accept());
  await page.click(`${card(1)} >> text=Delete`);
  assert.deepEqual(await names(page), ['Chest day']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('days can be dragged into a new order and it is saved', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [{ name: 'A' }, { name: 'B' }] } });
  const handle = await page.locator(`${card(0)} .handle`).boundingBox();
  const target = await page.locator(card(1)).boundingBox();
  const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + target.height + 20, { steps: 8 });
  await page.mouse.up();
  assert.deepEqual(await names(page), ['B', 'A']);
  assert.equal(await page.evaluate(() => document.body.classList.contains('is-dragging')), false);
  await page.reload();
  assert.deepEqual(await page.$$eval('.day-label', a => a.map(x => x.textContent)), ['B', 'A']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('saved days are validated: ids, names, exercises and session', async () => {
  const { browser, page, errors } = await openApp();
  const plan = await page.evaluate(() => cleanState({ plan: [
    null, 5,
    { exercises: [null, {}, { id: 'a', name: 'Squat', reps: 5 }], session: { sets: { a: [{ reps: 5, done: 1 }], zz: [] } } },
    { id: 'same', name: 'Two', light: true, exercises: [{ id: 'a', name: 'Plank' }], session: { omen: 'blood', sets: {} } },
    { id: 'same', name: 'Three', exercises: 'x', session: 'x' }
  ] }).plan);
  assert.equal(plan.length, 3);
  assert.deepEqual(plan.map(d => d.name), ['Day 1', 'Two', 'Three']);
  assert.equal(new Set(plan.map(d => d.id)).size, 3);
  assert.ok(plan.every(d => d.id));
  assert.deepEqual(Object.keys(plan[0]), ['id', 'name', 'collapsed', 'light', 'exercises', 'session']);
  assert.deepEqual([plan[0].light, plan[1].light, plan[2].exercises, plan[2].session], [false, true, [], null]);
  assert.deepEqual([plan[0].exercises.length, plan[0].exercises[0].repMin], [1, 5]);
  assert.notEqual(plan[1].exercises[0].id, 'a');
  assert.deepEqual(plan[0].session.sets, { a: [{ weight: '', reps: '5', time: '', done: true }] });
  assert.equal(typeof plan[0].session.started, 'string');
  assert.deepEqual([plan[0].session.omen, plan[1].session.omen], [null, 'blood']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('cards and picker fit a 320px screen with 44px tap targets', async () => {
  const plan = [{ name: 'Averyveryveryveryveryveryveryverylongdayname', light: true,
    exercises: ['Bench Press', 'Squat', 'Plank', 'Treadmill', 'Barbell Row', 'Deadlift', 'Chest Fly', 'Lunges', 'Crunches'].map(name => ({ name })) }];
  const { browser, page, errors } = await openApp({ state: { plan }, viewport: { width: 320, height: 568 } });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const small = sel => page.$$eval(sel, a => a.map(x => x.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length);
  assert.ok(await fits());
  assert.equal(await small('#tab-dungeons button, #tab-dungeons input'), 0);
  await page.click('text=+ Add monster');
  assert.ok(await fits());
  assert.equal(await small('#sheet button, #sheet input'), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a dungeon card previews its workout: each foe shows the exercise and its target, even when the card is collapsed', async () => {
  const plan = [{ name: 'Mix', collapsed: true, exercises: [
    { name: 'Bench Press', sets: 4, repMin: 6, repMax: 8 }, { name: 'Plank', type: 'time', sets: 3, timeMin: 30, timeMax: 60 }, { name: 'My Lift' }] }];
  const { browser, page, errors } = await openApp({ state: { plan }, viewport: { width: 320, height: 700 } });
  const rows = await page.$$eval('.foe-preview li', a => a.map(x => [x.querySelector('.foe-ex').textContent, x.querySelector('.foe-target').textContent]));
  const expected = await page.evaluate(() => state.plan[0].exercises.map(e => [e.name, e.sets + ' \u00d7 ' + targetText(e)]));
  assert.deepEqual(rows, expected);
  assert.equal(rows[0][1], '4 \u00d7 6\u20138');
  assert.equal(await page.locator('.foe-preview .foe-icon svg').count(), 3);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await browser.close();
});
