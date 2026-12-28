const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { openApp } = require('./helpers');

const START = '2027-01-06T12:00:00.000Z';
const bench = (extra = {}) => ({ id: 'd1', name: 'Push', exercises: [{ id: 'b', name: 'Bench Press', sets: 3, weight: '100' }], ...extra });
const tick = n => `.exercise[data-name="Bench Press"] [aria-label="Set ${n} done"]`;
const enter = async page => { await page.evaluate(() => openRun(0)); await page.click('.exercise .ex-title'); };
const shown = page => page.textContent('#timerDisplay');
const entry = (id, date, xp, extra = {}) => ({
  id, date, day: 'Push', dungeon: 'The Ashen Crypt', xp, gold: 0, imported: false,
  exercises: [{ name: 'Bench Press', type: 'weight', sets: [{ weight: '100', reps: '8', time: '', pr: false }] }], ...extra
});
const item = { id: 'i1', slot: 'ring', rarity: 'rare', name: 'Grim Band of the Dawn Shift', bonuses: [] };
// Answers confirm() boxes in turn (the last answer repeats) and records what was asked
function answer(page, ...answers) {
  const asked = [];
  page.on('dialog', d => {
    asked.push(d.message());
    const yes = answers.length > 1 ? answers.shift() : answers[0];
    yes ? d.accept() : d.dismiss();
  });
  return asked;
}

test('auto-recovery starts lastPreset on tick and can be turned off', async () => {
  const { browser, page, errors } = await openApp({ clock: START, state: { plan: [bench()] } });
  assert.equal(await shown(page), '0:00');
  await enter(page);
  await page.click(tick(1));
  assert.equal(await shown(page), '1:30');
  await page.clock.runFor(5000);
  assert.equal(await shown(page), '1:25');
  await page.click(tick(1));                                  // unticking starts nothing
  assert.equal(await shown(page), '1:25');
  await page.click('#recovery button:has-text("60s")');
  assert.equal(await shown(page), '1:00');
  assert.equal(await page.evaluate(() => state.settings.lastPreset), 60);
  await page.click(tick(2));
  assert.equal(await shown(page), '1:00');

  await page.click('#autoBtn');
  assert.equal(await page.getAttribute('#autoBtn', 'aria-pressed'), 'false');
  await page.click('#recovery [aria-label="Reset"]');
  await page.click(tick(3));
  assert.equal(await shown(page), '0:00');
  await page.reload();
  assert.deepEqual(await page.evaluate(() => [state.settings.autoRecovery, state.settings.lastPreset]), [false, 60]);
  assert.equal(await page.getAttribute('#autoBtn', 'aria-pressed'), 'false');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('pause holds the time; at zero the bar turns ember and vibrates', async () => {
  const { browser, page, errors } = await openApp({ clock: START });
  await page.evaluate(() => { window.buzz = []; navigator.vibrate = p => window.buzz.push(p); });
  await page.click('#recovery button:has-text("30s")');
  await page.clock.runFor(10000);
  await page.click('#pauseBtn');
  assert.equal(await page.getAttribute('#pauseBtn', 'aria-label'), 'Resume');
  await page.clock.runFor(60000);
  assert.equal(await shown(page), '0:20');
  const fill = () => page.$eval('#recoveryFill', e => parseFloat(e.style.width));
  assert.ok(Math.abs(await fill() - 66.7) < 1);
  await page.click('#pauseBtn');
  await page.clock.runFor(21000);
  assert.equal(await shown(page), '0:00');
  assert.equal(await fill(), 0);
  assert.ok(await page.$eval('#recovery', e => e.classList.contains('done')));
  assert.equal(await page.evaluate(() => window.buzz.length), 1);
  await page.click('#recovery [aria-label="Reset"]');
  assert.equal(await page.$eval('#recovery', e => e.classList.contains('done')), false);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('timer stays right after the phone sleeps (clock jump)', async () => {
  const { browser, page, errors } = await openApp({ clock: START });
  await page.click('#recovery button:has-text("2m")');
  await page.clock.setSystemTime(new Date(Date.parse(START) + 70000));
  await page.clock.runFor(300);
  assert.equal(await shown(page), '0:50');
  await page.clock.setSystemTime(new Date(Date.parse(START) + 600000));
  await page.clock.runFor(300);
  assert.equal(await shown(page), '0:00');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('recovery bar is one row and ≤ 46px on iPhone SE', async () => {
  const many = ['Bench Press', 'Squat', 'Deadlift', 'Plank', 'Crunches', 'Barbell Row'].map((name, k) => ({ id: 'x' + k, name }));
  const { browser, page, errors } = await openApp({ viewport: { width: 320, height: 568 }, state: { plan: [bench({ exercises: many })] } });
  const bar = await page.$eval('#recovery', e => ({
    height: e.getBoundingClientRect().height,
    buttons: [...e.querySelectorAll('button')].map(b => b.getBoundingClientRect()).map(r => [r.top, r.width, r.height])
  }));
  assert.ok(bar.height > 0 && bar.height <= 46, String(bar.height));
  assert.equal(bar.buttons.length, 7);
  assert.equal(new Set(bar.buttons.map(b => b[0])).size, 1);
  for (const [, width, height] of bar.buttons) assert.ok(width >= 44 && height >= 44, width + 'x' + height);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  // The last things on each screen can be scrolled clear of both bars
  const clear = selector => page.evaluate(s => {
    scrollTo(0, document.body.scrollHeight);
    const all = [...document.querySelectorAll(s)].filter(e => e.offsetParent);
    const last = all[all.length - 1]; // the footer's padding is the room left for the bars
    return last.getBoundingClientRect().bottom - (last.tagName === 'FOOTER' ? parseFloat(getComputedStyle(last).paddingBottom) : 0) <= document.querySelector('.bottom').getBoundingClientRect().top;
  }, selector);
  assert.ok(await clear('footer'));
  await page.evaluate(() => openRun(0));
  assert.ok(await clear('.run-actions .btn'));
  await page.click('nav.tabs [data-tab="chronicle"]');
  assert.ok(await clear('#settings .btn'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a rest started within 10 s of a tick counts once towards the Swift omen', async () => {
  const { browser, page, errors } = await openApp({ quests: true, clock: START, state: { plan: [bench()] } });
  const swift = () => page.evaluate(() => state.plan[0].session.swiftRests);
  await enter(page);
  await page.click(tick(1));                                    // auto-recovery
  assert.equal(await swift(), 1);
  await page.click('#recovery button:has-text("90s")');         // same tick: not again
  assert.equal(await swift(), 1);
  await page.click(tick(1));
  await page.click(tick(1));                                    // re-ticking can't farm it
  assert.equal(await swift(), 1);

  await page.click('#autoBtn');
  await page.click(tick(2));
  assert.equal(await swift(), 1);
  await page.clock.runFor(8000);
  await page.click('#recovery button:has-text("60s")');
  await page.click('#recovery button:has-text("60s")');
  assert.equal(await swift(), 2);
  await page.click(tick(3));
  await page.clock.runFor(11000);
  await page.click('#recovery button:has-text("60s")');         // too late
  assert.equal(await swift(), 2);
  await page.reload();
  assert.equal(await swift(), 2);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('chronicle lists runs with crits and loot; delete recomputes level', async () => {
  const log = [
    entry('old', '2026-12-01T18:00:00.000Z', 80, { imported: true, dungeon: '', day: 'Monday' }),
    entry('new', '2027-01-05T18:00:00.000Z', 90, {
      loot: ['i1', 'gone'], crits: 1,
      exercises: [{ name: 'Bench Press', type: 'weight', sets: [{ weight: '105', reps: '8', time: '', pr: true }] }]
    })
  ];
  const { browser, page, errors } = await openApp({ state: { log, inventory: [item], gold: 25 } });
  await page.click('nav.tabs [data-tab="chronicle"]');
  const entries = page.locator('#chronicle details');
  assert.equal(await entries.count(), 2);
  const first = await entries.nth(0).locator('summary').textContent();
  for (const want of [/The Ashen Crypt/, /Push/, /2027/, /\+90 XP/, /1 CRIT/, /Grim Band of the Dawn Shift/, /1 salvaged item/]) assert.match(first, want);
  assert.doesNotMatch(first, /Before the game/);
  const second = await entries.nth(1).textContent();
  assert.match(second, /Monday/);
  assert.match(second, /Before the game/);
  await entries.nth(0).locator('summary').click();
  assert.match(await entries.nth(0).textContent(), /105 × 8.*CRIT/);

  assert.equal(await page.evaluate(() => computeProgress(state).level), 2);
  answer(page, false, true);
  await entries.nth(0).locator('button:has-text("Delete")').click();
  assert.equal(await entries.count(), 2);
  await entries.nth(0).locator('button:has-text("Delete")').click();
  assert.equal(await entries.count(), 1);
  assert.deepEqual(await page.evaluate(() => [computeProgress(state).level, state.gold, state.inventory.length]), [1, 25, 1]);
  assert.match(await page.textContent('#heroStrip'), /Lv 1/);
  assert.deepEqual(errors, []);
  await browser.close();
});

const fullState = () => ({
  plan: [bench()], log: [entry('new', '2027-01-05T18:00:00.000Z', 90, { loot: ['i1'] })], inventory: [item],
  equipped: { ring: 'i1' }, gold: 77, bonusXp: 40, bodyweight: [{ date: '2027-01-01', weight: 180 }]
});

test('export → reset → import round-trips the whole state', async () => {
  const { browser, page, errors } = await openApp({ state: fullState() });
  await page.click('nav.tabs [data-tab="chronicle"]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#settings button:has-text("Export")')]);
  assert.match(download.suggestedFilename(), /^workout-rpg-\d{4}-\d{2}-\d{2}\.json$/);
  const json = fs.readFileSync(await download.path(), 'utf8');
  const before = await page.evaluate(() => state);
  assert.deepEqual(JSON.parse(json), before);

  const asked = answer(page, true, false, true, true, false, true);
  const reset = () => page.click('#settings button:has-text("Reset everything")');
  await reset();                                     // yes, then no
  assert.equal(await page.evaluate(() => state.gold), 77);
  await reset();                                     // yes, yes
  assert.equal(asked.length, 4);
  assert.deepEqual(await page.evaluate(() => [state.hero, state.gold, state.log.length, state.plan.length]), [null, 0, 0, 0]);
  assert.ok(await page.isVisible('#firstRun'));
  assert.ok(await page.isHidden('nav.tabs'));
  await page.reload();
  assert.ok(await page.isVisible('#firstRun'));

  await page.fill('#heroName', 'Other');
  await page.click('#firstRun button:has-text("Begin")');
  await page.click('nav.tabs [data-tab="chronicle"]');
  const pick = () => page.setInputFiles('#importInput', { name: 'save.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await pick();                                      // refused: nothing is replaced
  await page.waitForFunction(() => el('importInput').value === '');
  assert.equal(await page.evaluate(() => state.hero.name), 'Other');
  assert.equal(asked.length, 5);
  assert.match(asked[4], /Replace everything/);
  await pick();
  await page.waitForFunction(() => state.hero.name === 'Tester');
  assert.deepEqual(await page.evaluate(() => state), before);
  assert.match(await page.textContent('#toast'), /Save loaded/);
  assert.equal(await page.locator('#chronicle details').count(), 1);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('importing an old-app file adds to what is here without asking', async () => {
  const { browser, page, errors } = await openApp({ state: fullState() });
  const asked = answer(page, false);
  await page.click('nav.tabs [data-tab="chronicle"]');
  const old = { log: [{ date: '2025-03-10T18:00:00.000Z', day: 'Monday', exercises: [{ name: 'Squat', sets: 2, reps: 5, weight: 100 }] }], plan: [] };
  await page.setInputFiles('#importInput', { name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
  await page.waitForFunction(() => state.log.length === 2);
  assert.deepEqual(asked, []);
  assert.match(await page.textContent('#settings'), /Added 1 workout\./);
  assert.match(await page.textContent('#chronicle'), /Before the game/);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Settings syncs from the old app and says how many workouts were added', async () => {
  const oldApp = { log: [{ date: '2025-03-10T18:00:00.000Z', day: 'Monday', exercises: [{ name: 'Squat', sets: 2, reps: 5, weight: 100 }] }] };
  const { browser, page, errors } = await openApp({ oldApp });
  await page.click('nav.tabs [data-tab="chronicle"]');
  const sync = () => page.click('#settings button:has-text("Sync from the old app")');
  await sync();
  assert.match(await page.textContent('#settings'), /Added 1 workout from the old app/);
  assert.equal(await page.locator('#chronicle details').count(), 1);
  await sync();
  assert.match(await page.textContent('#settings'), /Added 0 workouts from the old app/);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('backup reminder shows after 7 days and can be snoozed', async () => {
  const { browser, page, errors } = await openApp({ clock: START, state: fullState() });
  await page.click('nav.tabs [data-tab="chronicle"]');
  const due = () => page.locator('#backupBanner').count();
  const backedUp = days => page.evaluate(n => {
    state.settings.lastBackup = new Date(Date.now() - n * DAY_MS).toISOString();
    state.settings.snoozeUntil = null;
    renderChronicle();
  }, days);
  assert.equal(await due(), 1);                        // never backed up
  await backedUp(6);
  assert.equal(await due(), 0);
  await backedUp(8);
  assert.match(await page.textContent('#backupBanner'), /8 days/);
  await page.click('#backupBanner button:has-text("Remind me later")');
  assert.equal(await due(), 0);
  await page.clock.setSystemTime(new Date(Date.parse(START) + 4 * 86400000));
  await page.evaluate(() => renderChronicle());
  assert.equal(await due(), 1);
  await page.evaluate(() => { state.log = []; state.bodyweight = []; renderChronicle(); });
  assert.equal(await due(), 0);                        // nothing to lose yet
  assert.deepEqual(errors, []);
  await browser.close();
});
