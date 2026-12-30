// Version 1.5: living pixel art (idle, hit, slain, loot chest) and visible gear on the hero portrait
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = name => `.exercise[data-name="${name}"]`;
const BP = card('Bench Press');
const plan = [{ id: 'd1', name: 'Push', exercises: [{ id: 'bp', name: 'Bench Press', sets: 2, weight: '100', repMin: 5, repMax: 5 }] }];
const item = (id, slot, rarity) => ({ id, slot, rarity, name: cap(rarity) + ' ' + slot, bonuses: [], ilvl: 1 });
const cap = s => s[0].toUpperCase() + s.slice(1);

test('idle sprites carry two frames: the second is drawn from the first, and only one shows at a time', async () => {
  const { browser, page, errors } = await openApp({ state: { plan } });
  const r = await page.evaluate(() => {
    const names = ['brute', 'wraith', 'golem', 'serpent', 'hound', 'shade', 'warden', 'reaver', 'hexknight'];
    return names.map(n => { const b = idleRows(n); return [b.length, b.every(row => row.length === 16), b.join() !== PIXEL_ART[n].rows.join()]; });
  });
  assert.ok(r.every(([len, w, differs]) => len === 16 && w && differs));
  await page.click('text=Enter dungeon');
  const svg = `${BP} .foe-icon svg`;
  assert.ok(await page.locator(svg).evaluate(s => s.classList.contains('idle')));
  assert.equal(await page.locator(`${svg} > g.fa`).count(), 1);
  assert.equal(await page.locator(`${svg} > g.fb`).count(), 1);
  assert.equal(await page.locator(`${svg} > g.fx-flash`).count(), 1);
  assert.equal(await page.locator(`${svg} > g.fx-c3`).count(), 1);
  assert.equal(await page.locator(`${svg} > g.fa`).evaluate(g => getComputedStyle(g).animationName), 'idleA');
  assert.equal(await page.locator(`${svg} > g.fx-flash`).evaluate(g => getComputedStyle(g).opacity), '0');
  // The dungeon list stays still
  await page.click('#run >> text=Back');
  assert.equal(await page.locator('.foe-preview svg.idle').count(), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('ticking a set flashes the monster; slaying it plays the crumble, then it stops moving', async () => {
  const { browser, page, errors } = await openApp({ state: { plan } });
  await page.click('text=Enter dungeon');
  await page.click(`${BP} .ex-title`);
  await page.click(`${BP} [aria-label="Set 1 done"]`);
  assert.ok(await page.locator(BP).evaluate(c => c.classList.contains('hit')));
  assert.equal(await page.locator(`${BP} .fx-flash`).evaluate(g => getComputedStyle(g).animationName), 'show');
  await page.click(`${BP} [aria-label="Set 2 done"]`);
  assert.ok(await page.locator(BP).evaluate(c => c.classList.contains('fx-slay')));
  assert.equal(await page.locator(`${BP} .fx-c2`).evaluate(g => getComputedStyle(g).animationDelay), '0.18s');
  assert.equal(await page.locator(`${BP} .foe-icon svg > g.fa`).evaluate(g => getComputedStyle(g).animationName), 'hide');
  assert.equal(await page.locator(`${BP} .foe-icon`).evaluate(i => getComputedStyle(i).opacity), '1');
  await page.waitForTimeout(450);
  assert.ok(await page.locator(BP).evaluate(c => !c.classList.contains('hit') && !c.classList.contains('fx-slay')));
  assert.equal(await page.locator(`${BP} .foe-icon svg > g.fa`).evaluate(g => getComputedStyle(g).animationName), 'none');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('with reduced motion on, nothing loops', async () => {
  const { browser, page, errors } = await openApp({ state: { plan } });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('text=Enter dungeon');
  assert.equal(await page.locator(`${BP} .foe-icon svg > g.fa`).evaluate(g => getComputedStyle(g).animationName), 'none');
  assert.equal(await page.locator(`${BP} .foe-icon svg > g.fb`).evaluate(g => getComputedStyle(g).opacity), '0');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the hero portrait wears the equipped helm, chest and weapon in their rarity colours', async () => {
  const inventory = [item('h', 'helm', 'legendary'), item('c', 'chest', 'magic'), item('w', 'weapon', 'rare'), item('g', 'gloves', 'legendary')];
  const { browser, page, errors } = await openApp({ state: { plan, inventory, equipped: { helm: 'h' } } });
  const fills = () => page.$$eval('#heroSheet .portrait svg > g.fa path', a => a.map(p => p.getAttribute('fill')));
  await page.click('[data-tab="hero"]');
  assert.ok(await page.locator('#heroSheet .portrait svg').evaluate(s => s.classList.contains('idle')));
  let f = await fills();
  assert.ok(f.includes('#E8742A'));            // legendary helm, mid tone
  assert.ok(!f.includes('#3E5BA8'));           // no magic chest yet
  await page.evaluate(() => { state.equipped.chest = 'c'; state.equipped.weapon = 'w'; renderHero(); });
  f = await fills();
  assert.ok(f.includes('#3E5BA8'));            // magic chest takes the deeper half: mid -> dark
  assert.ok(f.includes('#E8C14A'));            // rare weapon
  // Nothing equipped: the drawn colours
  await page.evaluate(() => { state.equipped = { weapon: null, helm: null, chest: null, gloves: null, boots: null, amulet: null, ring: null }; renderHero(); });
  f = await fills();
  assert.deepEqual(f.sort(), (await page.evaluate(() => [...new DOMParser().parseFromString(pixelSvg('warden'), 'image/svg+xml').querySelectorAll('path')].map(p => p.getAttribute('fill')))).sort());
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the results screen opens a loot chest in the best item\u2019s colour; tapping it flips every card', async () => {
  const { browser, page, errors } = await openApp({ state: { plan }, seed: 3 });
  await page.click('text=Enter dungeon');
  await page.click(`${BP} .ex-title`);
  await page.click(`${BP} [aria-label="Set 1 done"]`);
  await page.click(`${BP} [aria-label="Set 2 done"]`);
  await page.click('#run >> text=Clear dungeon');
  const best = await page.evaluate(() => { const order = ['common', 'magic', 'rare', 'legendary']; return state.inventory.map(i => i.rarity).sort((a, b) => order.indexOf(b) - order.indexOf(a))[0]; });
  assert.ok(await page.locator(`#loot .loot-chest.r-${best}`).isVisible());
  assert.equal(await page.locator('#loot .loot-chest svg > g.cc').count(), 1);
  await page.click('#loot .loot-chest');
  assert.equal(await page.locator('#loot .loot-card.flipped').count(), await page.locator('#loot .loot-card').count());
  assert.ok(await page.locator('#loot .loot-chest').evaluate(c => c.classList.contains('opened')));
  assert.deepEqual(errors, []);
  await browser.close();
});
