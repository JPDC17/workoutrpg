// Visible gear on the hero portrait (since 1.5); the pixel art stays still (animations removed in 1.6)
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const card = name => `.exercise[data-name="${name}"]`;
const BP = card('Bench Press');
const plan = [{ id: 'd1', name: 'Push', exercises: [{ id: 'bp', name: 'Bench Press', sets: 2, weight: '100', repMin: 5, repMax: 5 }] }];
const cap = s => s[0].toUpperCase() + s.slice(1);
const item = (id, slot, rarity) => ({ id, slot, rarity, name: cap(rarity) + ' ' + slot, bonuses: [], ilvl: 1 });

test('the hero portrait wears the equipped helm, chest and weapon in their rarity colours', async () => {
  const inventory = [item('h', 'helm', 'legendary'), item('c', 'chest', 'magic'), item('w', 'weapon', 'rare'), item('g', 'gloves', 'legendary')];
  const { browser, page, errors } = await openApp({ state: { plan, inventory, equipped: { helm: 'h' } } });
  const fills = () => page.$$eval('#heroSheet .portrait svg path', a => a.map(p => p.getAttribute('fill')));
  await page.click('[data-tab="hero"]');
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

test('the pixel art stays still: no looping or per-tick sprite animation, and no loot chest', async () => {
  const { browser, page, errors } = await openApp({ state: { plan }, seed: 3 });
  await page.click('text=Enter dungeon');
  await page.click(`${BP} .ex-title`);
  await page.click(`${BP} [aria-label="Set 1 done"]`);
  const moving = () => page.$$eval('svg.px, svg.px *', a => a.filter(n => getComputedStyle(n).animationName !== 'none').length);
  assert.equal(await moving(), 0);
  assert.ok(await page.locator(BP).evaluate(c => !c.classList.contains('hit')));
  await page.click(`${BP} [aria-label="Set 2 done"]`);
  await page.click('#run >> text=Clear dungeon');
  assert.equal(await page.locator('.loot-chest').count(), 0);
  assert.ok(await page.locator('#loot .loot-card').count() > 0);
  await page.click('[data-tab="hero"]');
  assert.equal(await moving(), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});
