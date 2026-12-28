// A split dungeon is rebuilt only when what it was filled from changes (week, rerolls, picks, removed slots).
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const MONDAY = '2027-01-04T12:00:00.000Z';
const NEXT_MONDAY = '2027-01-11T12:00:00.000Z';
const open = (opts = {}) => openApp({ clock: MONDAY, timezoneId: 'UTC', ...opts });

const card = '#splitCard';
const startBtn = `${card} button:text-is("Start")`;
const rerollBtn = `${card} button:text-is("Reroll")`;
const back = page => page.click('#run >> text=Back');
const exercises = page => page.evaluate(() => state.plan[0].exercises.map(e =>
  ({ id: e.id, name: e.name, sets: e.sets, repMin: e.repMin, weight: e.weight })));
const names = async page => (await exercises(page)).map(e => e.name);
const editSecond = page => page.evaluate(() => {
  const id = state.plan[0].exercises[1].id;
  updatePlan(0, id, 'sets', '5');
  updatePlan(0, id, 'repMin', '4');
  state.plan[0].exercises[1].weight = '95';
  save();
});
const addByHand = async (page, name) => {
  await page.evaluate(() => openLibrary('add', 0));
  await page.evaluate(n => pickFromLibrary(n), name);
  await page.click('#libDone');
};

test('edited sets and a hand-added exercise survive Start and Day N in the same week, over a reload', async () => {
  const { browser, page, errors } = await open();
  await page.click(startBtn);
  await editSecond(page);
  await addByHand(page, 'Cable Fly');
  const mine = await exercises(page);
  assert.equal(mine.length, 8);
  await back(page);
  await page.click(startBtn);
  assert.deepEqual(await exercises(page), mine);
  await back(page);
  await page.reload();
  await page.click(`${card} button:text-is("Day 1")`);
  assert.deepEqual(await exercises(page), mine);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a dragged order and edits survive Start', async () => {
  const { browser, page, errors } = await open();
  await page.click(startBtn);
  await editSecond(page);
  const before = await names(page);
  const handle = await page.locator('#run .monster .handle').nth(1).boundingBox();
  const target = await page.locator('#run .monster').nth(0).boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, target.y + 2, { steps: 8 });
  await page.clock.runFor(100);
  await page.mouse.up();
  await page.clock.runFor(500);
  const mine = await exercises(page);
  assert.deepEqual(mine.slice(0, 2).map(e => e.name), [before[1], before[0]]);
  await back(page);
  await page.click(startBtn);
  assert.deepEqual(await exercises(page), mine);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('swapping, removing and adding back do not wipe other edits', async () => {
  const { browser, page, errors } = await open();
  page.on('dialog', d => d.accept());
  await page.click(startBtn);
  await editSecond(page);
  await addByHand(page, 'Cable Fly');
  await page.evaluate(() => { openLibrary('swap', 0, state.plan[0].exercises[3].id); pickFromLibrary('Leg Press'); });
  const removed = (await names(page))[2];
  await page.evaluate(() => deleteExercise(0, state.plan[0].exercises[2].id));
  for (const step of ['removed', 'added back']) {
    if (step === 'added back') await addByHand(page, removed);
    const mine = await exercises(page);
    await back(page);
    await page.click(startBtn);
    assert.deepEqual(await exercises(page), mine, step);
  }
  assert.deepEqual(errors, []);
  await browser.close();
});

for (const [what, change] of [
  ['the next week', async page => { await page.clock.setSystemTime(new Date(NEXT_MONDAY)); }],
  ['Reroll', async page => { await page.click(rerollBtn); }]
]) {
  test(what + ' regenerates the day, dropping hand edits', async () => {
    const { browser, page } = await open();
    await page.click(startBtn);
    await editSecond(page);
    await addByHand(page, 'Cable Fly');
    await back(page);
    await change(page);
    await page.click(startBtn);
    const now = await exercises(page);
    assert.equal(now.length, 7);
    assert.ok(!now.some(e => e.name === 'Cable Fly'));
    assert.deepEqual([now[1].sets, now[1].weight], [3, '']);
    await browser.close();
  });
}

test('a copy of a split dungeon carries no fill record', async () => {
  const { browser, page } = await open();
  await page.click(startBtn);
  await back(page);
  const r = await page.evaluate(() => { duplicateDay(0); return state.plan.map(d => typeof d.filled); });
  assert.deepEqual(r, ['string', 'undefined']);
  await browser.close();
});

test('Reroll says what it rolled', async () => {
  const { browser, page } = await open({ viewport: { width: 320, height: 640 } });
  await page.click(rerollBtn);
  const [a, b] = await page.locator(`${card} li strong`).allTextContents();
  assert.equal(await page.textContent('#toast'), `Rerolled Day 1: ${a}, ${b}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await browser.close();
});

test('stored picks that are not strings are dropped', async () => {
  const picks = { main: 'Bench Press', shoulders: 7, chest2: { a: 1 }, delts: ['Front Raise'], triceps: true, core: '' };
  const { browser, page, errors } = await open({ state: { splits: {
    days: { 1: { weekStart: '2027-01-04', rerolls: 0, picks } }, lastWeek: { 2: picks } } } });
  const r = await page.evaluate(() => [state.splits.days[1].picks, state.splits.lastWeek[2]]);
  assert.deepEqual(r, [{ main: 'Bench Press' }, { main: 'Bench Press' }]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the card is headed Splits', async () => {
  const { browser, page } = await open();
  assert.equal(await page.textContent(`${card} h2`), 'Splits');
  await browser.close();
});
