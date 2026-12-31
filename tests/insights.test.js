// Version 1.4: tidy time targets, workout length, weekly pips, progress charts, last-time previews
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const DAY = 86400000;
const ago = days => new Date(Date.now() - days * DAY).toISOString();
const set = (weight, reps) => ({ weight: String(weight), reps: String(reps), time: '', pr: false });
const entry = (days, exercises, extra = {}) => ({ id: 'e' + days + Math.random(), date: ago(days), day: 'Push', xp: 10, gold: 1, exercises, ...extra });
const lift = (name, weight, reps = 8) => ({ name, type: 'weight', slain: true, sets: [set(weight, reps), set(weight - 5, reps)] });

test('time targets read as one range: 10\u201312 min, 30s\u20131:00, 10 min', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [] } });
  const r = await page.evaluate(() => [
    targetText({ type: 'time', timeMin: 600, timeMax: 720 }),
    targetText({ type: 'time', timeMin: 30, timeMax: 60 }),
    targetText({ type: 'time', timeMin: 600, timeMax: 600 }),
    targetText({ type: 'weight', repMin: 8, repMax: 12 })]);
  assert.deepEqual(r, ['10\u201312 min', '30s\u20131:00', '10 min', '8\u201312']);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('each dungeon card shows an estimated workout length, rounded to 5 minutes', async () => {
  const plan = [{ name: 'Mix', exercises: [{ name: 'Bench Press', sets: 3, repMin: 8, repMax: 12 }, { name: 'Squat', sets: 3, repMin: 8, repMax: 12 }] }, { name: 'Empty', exercises: [] }];
  const { browser, page, errors } = await openApp({ state: { plan } });
  // 2 x (60 s setup + 3 x 10 reps x 4 s) + 5 rests x 90 s = 810 s = 13.5 min -> 15
  assert.equal(await page.evaluate(() => estimateMinutes(state.plan[0])), 15);
  assert.equal(await page.textContent('.dungeon-card[data-day="0"] .foe-time'), '~15 min');
  assert.equal(await page.locator('.dungeon-card[data-day="1"] .foe-time').count(), 0);
  // Longer rests make it longer: 360 s + 5 x 180 s = 21 min -> 20
  await page.evaluate(() => { state.settings.lastPreset = 180; renderDungeons(); });
  assert.equal(await page.textContent('.dungeon-card[data-day="0"] .foe-time'), '~20 min');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the hero card shows this week\u2019s dungeons as pips: the bounty target plus one bonus pip', async () => {
  const log = [entry(0, [lift('Bench Press', 100)]), entry(8, [lift('Bench Press', 100)])];
  const { browser, page, errors } = await openApp({ state: { plan: [], log }, quests: true });
  const target = await page.evaluate(() => state.quests.bounties.find(b => b.kind === 'dungeons').target);
  assert.equal(await page.locator('#heroStrip .pip').count(), target + 1);
  assert.equal(await page.locator('#heroStrip .pip.on').count(), 1);
  assert.equal(await page.locator('#heroStrip .pip.bonus').count(), 1);
  assert.match(await page.getAttribute('#heroStrip .week', 'aria-label'), new RegExp(`1 of ${target} dungeons`));
  assert.match(await page.textContent('#heroStrip .week-note'), new RegExp(`${target - 1} more`));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the Chronicle charts the heaviest set of each session for a lift, picked by tapping', async () => {
  const log = [entry(1, [lift('Bench Press', 110), lift('Squat', 140)]), entry(4, [lift('Bench Press', 105)]), entry(7, [lift('Bench Press', 100), lift('Squat', 135)]),
    entry(9, [{ name: 'Plank', type: 'time', slain: true, sets: [{ weight: '', reps: '', time: '60', pr: false }] }])];
  const { browser, page, errors } = await openApp({ state: { plan: [], log }, viewport: { width: 320, height: 700 } });
  await page.click('nav.tabs [data-tab="chronicle"]');
  assert.deepEqual(await page.$$eval('#progress [data-lift]', a => a.map(x => x.dataset.lift)), ['Bench Press', 'Squat']);
  assert.equal(await page.getAttribute('#progress [data-lift="Bench Press"]', 'aria-pressed'), 'true');
  assert.equal(await page.locator('#progress circle.pt').count(), 3);
  assert.equal(await page.textContent('#progress .end-label'), '110');
  assert.deepEqual(await page.$$eval('#progress tbody tr', a => a.map(r => r.cells[1].textContent)), ['110 \u00d7 8', '105 \u00d7 8', '100 \u00d7 8']);
  await page.click('#progress .hit >> nth=0');
  assert.match(await page.textContent('#progress .chart-tip'), /100 \u00d7 8/);
  await page.click('#progress [data-lift="Squat"]');
  assert.equal(await page.locator('#progress circle.pt').count(), 2);
  assert.equal(await page.textContent('#progress .end-label'), '140');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the Chronicle chart has a friendly empty state', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [] } });
  await page.click('nav.tabs [data-tab="chronicle"]');
  assert.match(await page.textContent('#progress'), /Clear a dungeon with a weighted lift/);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('tapping a preview row shows what was lifted last time, without entering the dungeon', async () => {
  const plan = [{ id: 'd1', name: 'Push', exercises: [{ id: 'a', name: 'Bench Press' }, { id: 'b', name: 'Overhead Press' }] }];
  const { browser, page, errors } = await openApp({ state: { plan, log: [entry(2, [lift('Bench Press', 100)])] } });
  const row = n => `.foe-preview li:nth-child(${n}) .foe-row`;
  assert.equal(await page.locator('.foe-last').count(), 0);
  await page.click(row(1));
  assert.equal(await page.getAttribute(row(1), 'aria-expanded'), 'true');
  assert.match(await page.textContent('.foe-preview li:nth-child(1) .foe-last'), /Last time .*: 100 \u00d7 8, 95 \u00d7 8|Last time .*100/);
  await page.click(row(2));
  assert.equal(await page.textContent('.foe-preview li:nth-child(2) .foe-last'), 'No history yet');
  await page.click(row(1));
  assert.equal(await page.locator('.foe-preview li:nth-child(1) .foe-last').count(), 0);
  assert.equal(await page.isVisible('#run'), false);
  assert.deepEqual(errors, []);
  await browser.close();
});
