const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = name => `.exercise[data-name="${name}"]`;
const VALUES = { common: 5, magic: 15, rare: 40, legendary: 100 };
const SLOTS = ['weapon', 'helm', 'chest', 'gloves', 'boots', 'amulet', 'ring'];
const item = (id, slot = 'helm', rarity = 'common', bonuses = [], name = 'Plain Cap ' + id) =>
  ({ id, slot, rarity, name, bonuses, found: '2026-12-01T10:00:00.000Z' });
const xp = (stat, pct) => ({ kind: 'xp', stat, pct });
const gold = pct => ({ kind: 'gold', pct });
const pack = n => Array.from({ length: n }, (_, i) => item('p' + i));

const plan = [{ id: 'd1', name: 'Push', exercises: [{ id: 'bp', name: 'Bench Press', sets: 1, weight: '100', repMin: 5, repMax: 5 }] }];

// Clears the one-monster dungeon with a full clear: two loot rolls
async function clearOnce(page) {
  await page.click('text=Enter dungeon');
  await page.click(`${card('Bench Press')} .ex-title`);
  await page.click(`${card('Bench Press')} [aria-label="Set 1 done"]`);
  await page.click('#run >> text=Clear dungeon');
}
const heroTab = page => page.click('[data-tab="hero"]');
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function shares(page, args, n = 20000) {
  return page.evaluate(([args, n]) => {
    setSeed(1);
    const c = { common: 0, magic: 0, rare: 0, legendary: 0 };
    for (let k = 0; k < n; k++) c[rollRarity(...args)]++;
    return Object.fromEntries(Object.entries(c).map(([r, v]) => [r, v / n * 100]));
  }, [args, n]);
}
const near = (got, want) => {
  for (const r in want) assert.ok(Math.abs(got[r] - want[r]) < 2, `${r}: ${got[r]} not near ${want[r]}`);
};

test('rarity distribution with seed matches weights within 2%', async () => {
  const { browser, page, errors } = await openApp();
  near(await shares(page, [0, 0, false]), { common: 60, magic: 28, rare: 10, legendary: 2 });
  assert.deepEqual(errors, []);
  await browser.close();
});

test('crits shift weight to rare, capped at +10; acts add more; forceMagic never gives common', async () => {
  const { browser, page, errors } = await openApp();
  near(await shares(page, [2, 0, false]), { common: 56, magic: 28, rare: 14, legendary: 2 });
  near(await shares(page, [10, 0, false]), { common: 50, magic: 28, rare: 20, legendary: 2 });
  near(await shares(page, [10, 3, false]), { common: 44, magic: 28, rare: 26, legendary: 2 });
  near(await shares(page, [0, 500, false]), { common: 0, magic: 28, rare: 70, legendary: 2 });
  const forced = await shares(page, [0, 0, true]);
  assert.equal(forced.common, 0);
  near(forced, { magic: 88, rare: 10, legendary: 2 });
  assert.deepEqual(errors, []);
  await browser.close();
});

test('loot rolls: 1 + full clear + any crit, max 3', async () => {
  const { browser, page, errors } = await openApp();
  const got = await page.evaluate(() => [
    { fullClear: false, crits: 0 }, { fullClear: true, crits: 0 }, { fullClear: false, crits: 4 }, { fullClear: true, crits: 4 }
  ].map(lootRolls));
  assert.deepEqual(got, [1, 2, 2, 3]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('makeItem: slot, name from large lists, one bonus per tier in range', async () => {
  const { browser, page, errors } = await openApp({ seed: 5 });
  const r = await page.evaluate(() => ({
    items: ['common', 'magic', 'rare', 'legendary'].flatMap(q => Array.from({ length: 200 }, () => makeItem(q))),
    lists: [LOOT_PREFIXES.length, LOOT_SUFFIXES.length, ...SLOTS.map(s => LOOT_BASES[s].length)]
  }));
  assert.ok(r.lists.every(n => n >= 10), String(r.lists));
  const tiers = { common: 0, magic: 1, rare: 2, legendary: 3 };
  for (const i of r.items) {
    assert.ok(i.id && SLOTS.includes(i.slot) && i.name && !isNaN(new Date(i.found)));
    assert.equal(i.bonuses.length, tiers[i.rarity]);
    for (const b of i.bonuses) {
      const [lo, hi] = b.kind === 'xp' ? [3, 8] : [5, 10];
      assert.ok(Number.isInteger(b.pct) && b.pct >= lo && b.pct <= hi, JSON.stringify(b));
      if (b.kind === 'xp') assert.ok(['strength', 'grip', 'vitality', 'endurance'].includes(b.stat));
    }
  }
  assert.deepEqual([...new Set(r.items.map(i => i.slot))].sort(), [...SLOTS].sort());
  assert.deepEqual(errors, []);
  await browser.close();
});

test('XP bonus from gear capped at 25% in total; only equipped items count', async () => {
  const inventory = SLOTS.map((s, n) => item('i' + n, s, 'magic', [xp('strength', 8)])).concat(item('spare', 'helm', 'magic', [gold(9)]));
  const equipped = Object.fromEntries(SLOTS.map((s, n) => [s, 'i' + n]));
  const { browser, page, errors } = await openApp({ state: { inventory, equipped } });
  const capped = await page.evaluate(() => gearMultipliers(state));
  assert.deepEqual(capped, { xp: { strength: 1.25, grip: 1, vitality: 1, endurance: 1 }, gold: 1 });
  const mixed = await page.evaluate(() => {
    state.inventory = ['strength', 'grip', 'vitality', 'endurance'].map((stat, n) =>
      ({ id: 'm' + n, slot: SLOTS[n], rarity: 'magic', name: 'x', bonuses: [{ kind: 'xp', stat, pct: 10 }] }))
      .concat({ id: 'g', slot: 'ring', rarity: 'rare', name: 'g', bonuses: [{ kind: 'gold', pct: 10 }, { kind: 'gold', pct: 5 }] });
    state.equipped = { weapon: 'm0', helm: 'm1', chest: 'm2', gloves: 'm3', ring: 'g' };
    return gearMultipliers(state);
  });
  const sum = Object.values(mixed.xp).reduce((a, b) => a + b - 1, 0);
  assert.ok(Math.abs(sum - 0.25) < 1e-9, String(sum));
  assert.ok(Math.abs(mixed.gold - 1.15) < 1e-9);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('saved items are cleaned and equipped ids must match an item of that slot', async () => {
  const { browser, page, errors } = await openApp();
  const got = await page.evaluate(() => cleanState({
    inventory: [
      { id: 'a', slot: 'helm', rarity: 'rare', name: 'Cap', bonuses: [{ kind: 'xp', stat: 'grip', pct: 4 }, { kind: 'xp', stat: 'luck', pct: 4 }, { kind: 'gold', pct: -1 }, 'x'] },
      { id: 'a', slot: 'ring', rarity: 'shiny', name: 'Band' },
      { id: 'b', slot: 'cape', name: 'No' }, null, 'x', { slot: 'boots' }
    ],
    equipped: { helm: 'a', ring: 'a', boots: 'gone' }
  }));
  assert.equal(got.inventory.length, 2);
  assert.deepEqual(got.inventory[0].bonuses, [{ kind: 'xp', stat: 'grip', pct: 4 }]);
  assert.deepEqual([got.inventory[1].rarity, got.inventory[1].bonuses], ['common', []]);
  assert.notEqual(got.inventory[1].id, 'a');
  assert.deepEqual([got.equipped.helm, got.equipped.ring, got.equipped.boots], ['a', null, null]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('clearing drops loot: face-down cards, tap to flip, flip all, ids in the log entry', async () => {
  const { browser, page, errors } = await openApp({ state: { plan }, seed: 3, viewport: { width: 320, height: 640 } });
  await clearOnce(page);
  const s = await page.evaluate(() => ({ loot: state.log[0].loot, inv: state.inventory }));
  assert.equal(s.inv.length, 2);
  assert.deepEqual(s.loot, s.inv.map(i => i.id));
  const cards = page.locator('#loot .loot-card');
  assert.equal(await cards.count(), 2);
  assert.equal(await page.locator('#loot .loot-card.flipped').count(), 0);
  assert.ok(!(await page.innerText('#loot')).includes(s.inv[0].name));
  await cards.nth(0).click();
  assert.equal(await page.locator('#loot .loot-card.flipped').count(), 1);
  assert.ok((await cards.nth(0).innerText()).includes(s.inv[0].name));
  await page.click('#loot >> text=Flip all');
  assert.equal(await page.locator('#loot .loot-card.flipped').count(), 2);
  assert.ok(await page.isHidden('#flipAll'));
  const colour = { common: 'rgb(184, 174, 154)', magic: 'rgb(110, 143, 224)', rare: 'rgb(232, 193, 74)', legendary: 'rgb(232, 116, 42)' };
  assert.equal(await cards.nth(1).evaluate(c => getComputedStyle(c).borderTopColor), colour[s.inv[1].rarity]);
  assert.equal(await fits(page), true);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('equipped gear raises the rewards of a cleared dungeon', async () => {
  const state = { plan, inventory: [item('g', 'ring', 'magic', [gold(10)])], equipped: { ring: 'g' } };
  const { browser, page, errors } = await openApp({ state });
  await clearOnce(page);
  assert.equal(await page.evaluate(() => state.log[0].gold), Math.round(25 * 1.1));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('full inventory: loot auto-salvaged to gold and named on results screen', async () => {
  const { browser, page, errors } = await openApp({ state: { plan, inventory: pack(40) }, seed: 3, viewport: { width: 320, height: 640 } });
  await page.evaluate(() => { const make = makeItem; window.made = []; makeItem = r => { const i = make(r); made.push(i); return i; }; });
  await clearOnce(page);
  const s = await page.evaluate(() => ({ made, n: state.inventory.length, gold: state.gold, entry: state.log[0] }));
  const worth = s.made.reduce((n, i) => n + VALUES[i.rarity], 0);
  assert.equal(s.made.length, 2);
  assert.equal(s.n, 40);
  assert.equal(s.gold, s.entry.gold + worth);
  const shown = await page.innerText('#loot');
  assert.match(shown, /pack is full/i);
  for (const i of s.made) assert.ok(shown.includes(i.name), i.name);
  assert.ok(shown.includes(`+${worth} gold`), shown);
  assert.equal(await page.locator('#loot .loot-card').count(), 0);
  assert.equal(await fits(page), true);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('addLoot fills the last free place and salvages the rest', async () => {
  const { browser, page, errors } = await openApp({ state: { inventory: pack(39) } });
  const r = await page.evaluate(() => {
    const r = addLoot(['rare', 'legendary', 'magic'].map(makeItem));
    return { kept: r.kept.map(i => i.rarity), salvaged: r.salvaged.map(i => i.rarity), goldGained: r.goldGained, gold: state.gold, n: state.inventory.length };
  });
  assert.deepEqual(r, { kept: ['rare'], salvaged: ['legendary', 'magic'], goldGained: 115, gold: 115, n: 40 });
  assert.deepEqual(errors, []);
  await browser.close();
});

test('equip, salvage and Mystery Chest (refuses below 150 gold)', async () => {
  const state = { gold: 149, inventory: [item('a', 'helm', 'common', [], 'Dull Cap'), item('b', 'ring', 'magic', [xp('grip', 5)], 'Old Band')] };
  const { browser, page, errors } = await openApp({ state, seed: 2, viewport: { width: 320, height: 640 } });
  await heroTab(page);
  assert.equal(await page.locator('#tab-hero .gear-slot').count(), 7);
  assert.equal(await page.locator('#tab-hero .stat').count(), 4);
  for (const part of [/Tester/, /Warden/, /Level 1/]) assert.match(await page.textContent('#heroSheet'), part);
  assert.equal(await page.locator('#heroSheet .portrait svg').count(), 1);

  await page.click('#tab-hero >> text=Mystery Chest');
  assert.match(await page.textContent('#toast'), /150 gold/);
  assert.deepEqual(await page.evaluate(() => [state.gold, state.inventory.length]), [149, 2]);

  await page.click('.bag-item[data-item="b"]');
  assert.match(await page.textContent('.item-detail'), /Old Band.*\+5% Grip XP/s);
  assert.equal(await fits(page), true);
  await page.click('.item-detail >> text=Equip');
  assert.equal(await page.evaluate(() => state.equipped.ring), 'b');
  assert.match(await page.textContent('.gear-slot[data-slot="ring"]'), /Old Band/);

  await page.click('.bag-item[data-item="a"]');
  await page.click('.item-detail >> text=Salvage');
  assert.deepEqual(await page.evaluate(() => [state.gold, state.inventory.map(i => i.id)]), [154, ['b']]);

  await page.click('#tab-hero >> text=Mystery Chest');
  const s = await page.evaluate(() => ({ gold: state.gold, inv: state.inventory }));
  assert.equal(s.gold, 4);
  assert.equal(s.inv.length, 2);
  assert.notEqual(s.inv[1].rarity, 'common');
  assert.ok((await page.textContent('.item-detail')).includes(s.inv[1].name));
  await page.click('[data-tab="dungeons"]');
  assert.match(await page.textContent('#heroStrip'), /4/);

  await page.reload();
  assert.deepEqual(await page.evaluate(() => [state.gold, state.equipped.ring, state.inventory.length]), [4, 'b', 2]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('salvaging rare gear asks first and unequips it; a full pack refuses the chest', async () => {
  const state = { gold: 200, inventory: pack(39).concat(item('r', 'weapon', 'rare', [], 'Keen Blade')), equipped: { weapon: 'r' } };
  const { browser, page, errors } = await openApp({ state });
  await heroTab(page);
  await page.click('#tab-hero >> text=Mystery Chest');
  assert.match(await page.textContent('#toast'), /full/);
  assert.equal(await page.evaluate(() => state.gold), 200);
  await page.click('.gear-slot[data-slot="weapon"]');
  const view = () => page.evaluate(() => [state.gold, state.inventory.length, state.equipped.weapon]);
  page.once('dialog', d => d.dismiss());
  await page.click('.item-detail >> text=Salvage');
  assert.deepEqual(await view(), [200, 40, 'r']);
  page.once('dialog', d => d.accept());
  await page.click('.item-detail >> text=Salvage');
  assert.deepEqual(await view(), [240, 39, null]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Ledger: bodyweight is added, replaced for the same day, deleted and kept', async () => {
  const { browser, page, errors } = await openApp({ state: { bodyweight: [{ date: '2026-12-01', weight: 180 }, { date: 'x', weight: 1 }] }, viewport: { width: 320, height: 640 } });
  await heroTab(page);
  await page.click('#tab-hero >> text=Add');
  assert.match(await page.textContent('#toast'), /Enter your bodyweight/);
  const add = async (date, w) => {
    await page.fill('#bwDate', date);
    await page.fill('#bwWeight', w);
    await page.click('#tab-hero >> text=Add');
  };
  await add('2026-12-08', '178');
  await add('2026-12-08', '177.5');
  assert.deepEqual(await page.evaluate(() => state.bodyweight), [{ date: '2026-12-08', weight: 177.5 }, { date: '2026-12-01', weight: 180 }]);
  assert.match(await page.textContent('#bodyweight'), /−2\.5 lbs/);
  assert.equal(await fits(page), true);
  page.once('dialog', d => d.accept());
  await page.click('#bodyweight [aria-label="Delete entry"] >> nth=0');
  await page.reload();
  assert.deepEqual(await page.evaluate(() => state.bodyweight), [{ date: '2026-12-01', weight: 180 }]);
  assert.deepEqual(errors, []);
  await browser.close();
});
