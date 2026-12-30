const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

test('shell loads with version, four tabs and no errors', async () => {
  const { browser, page, errors } = await openApp();
  assert.equal(await page.textContent('footer'), 'Workout RPG - Version 1.5');
  assert.deepEqual(await page.$$eval('nav.tabs button', b => b.map(x => x.dataset.tab)), ['dungeons', 'quests', 'hero', 'chronicle']);
  await page.click('nav.tabs [data-tab="hero"]');
  assert.ok(await page.isVisible('#tab-hero'));
  assert.ok(await page.isHidden('#tab-dungeons'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('broken storage loads as an empty state', async () => {
  const { browser, page, errors } = await openApp({ rawStorage: '{"plan":"x","gold":-5,"inventory":{}' });
  assert.deepEqual(await page.evaluate(() => [state.plan.length, state.gold, state.inventory.length]), [0, 0, 0]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('seeded rng repeats', async () => {
  const { browser, page } = await openApp();
  const a = await page.evaluate(() => { setSeed(7); return [rng(), rng()]; });
  const b = await page.evaluate(() => { setSeed(7); return [rng(), rng()]; });
  assert.deepEqual(a, b);
  assert.ok(a.every(n => n >= 0 && n < 1));
  assert.notEqual(a[0], a[1]);
  await browser.close();
});

test('cleanState defaults and repairs every field', async () => {
  const { browser, page, errors } = await openApp();
  const [empty, fixed] = await page.evaluate(() => [
    [null, 7, 'x', []].map(cleanState),
    cleanState({
      gold: -5, bonusXp: 'lots', plan: 'x', log: {}, junk: 1,
      hero: { name: 'Kael', archetype: 'wizard' },
      inventory: [{ id: 'i1', slot: 'weapon', name: 'Maul' }],
      equipped: { weapon: 'i1', helm: 5, cape: 'i2' },
      quests: { bounties: 'x', missedDungeonWeeks: -2 },
      settings: { autoRecovery: false, lastPreset: 'x', importedKeys: ['a', 3] }
    })
  ]);
  const noGear = { weapon: null, helm: null, chest: null, gloves: null, boots: null, amulet: null, ring: null };
  for (const s of empty) {
    assert.deepEqual(s, {
      version: '1.5', hero: null, plan: [], log: [], bodyweight: [], gold: 0, bonusXp: 0, inventory: [],
      equipped: noGear,
      quests: { weekStart: '', bounties: [], missedDungeonWeeks: 0 },
      splits: { next: 1, days: { 1: null, 2: null, 3: null }, lastWeek: { 1: null, 2: null, 3: null } },
      settings: { autoRecovery: true, lastPreset: 90, lastBackup: null, snoozeUntil: null, importedKeys: [], openRun: null }
    });
  }
  assert.deepEqual([fixed.gold, fixed.bonusXp, fixed.plan, fixed.log, 'junk' in fixed], [0, 0, [], [], false]);
  assert.deepEqual([fixed.hero.name, fixed.hero.archetype], ['Kael', 'warden']);
  assert.deepEqual(fixed.equipped, { ...noGear, weapon: 'i1' });
  assert.deepEqual(fixed.quests, { weekStart: '', bounties: [], missedDungeonWeeks: 0 });
  assert.deepEqual([fixed.settings.autoRecovery, fixed.settings.lastPreset, fixed.settings.importedKeys], [false, 90, ['a']]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('save writes the state and a reload reads it back; old app keys are untouched', async () => {
  const { browser, page } = await openApp({ state: { gold: 12 } });
  await page.evaluate(() => {
    localStorage.setItem('workoutPlan', 'old');
    state.gold += 3;
    save();
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(() => [state.gold, state.hero.name, localStorage.getItem('workoutPlan')]), [15, 'Tester', 'old']);
  await browser.close();
});

test('toast is a one second banner', async () => {
  const { browser, page } = await openApp();
  await page.evaluate(() => toast('Bounty 1/3'));
  assert.equal(await page.textContent('#toast'), 'Bounty 1/3');
  assert.ok(await page.isVisible('#toast'));
  await page.waitForSelector('#toast', { state: 'hidden', timeout: 2000 });
  await browser.close();
});

test('fits a 320px screen with tap-sized tabs', async () => {
  const { browser, page } = await openApp({ viewport: { width: 320, height: 640 } });
  for (const tab of ['dungeons', 'quests', 'hero', 'chronicle']) {
    await page.click(`nav.tabs [data-tab="${tab}"]`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, tab);
    const box = await page.locator(`nav.tabs [data-tab="${tab}"]`).boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, tab);
  }
  await browser.close();
});
