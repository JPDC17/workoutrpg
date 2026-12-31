// The boss (the last monster of a dungeon) is drawn from its own 32 x 32 crowned sprite (since 1.8)
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const ex = (id, name, category) => ({ id, name, category, sets: 1, weight: '50', repMin: 5, repMax: 5 });
const plan = [{ id: 'd1', name: 'Mix', exercises: [ex('a', 'Bench Press', 'Push - Chest'), ex('b', 'Barbell Row', 'Pull - Back'), ex('c', 'Squat', 'Legs - Quads')] }];

test('only the boss card shows the 32 x 32 crowned art, at 64 px with square pixels', async () => {
  const { browser, page, errors } = await openApp({ state: { plan } });
  await page.click('text=Enter dungeon');
  const icons = await page.$$eval('#run .monster', cards => cards.map(c => {
    const svg = c.querySelector('.foe-icon svg'), box = svg.getBoundingClientRect();
    return { boss: c.classList.contains('boss'), viewBox: svg.getAttribute('viewBox'), w: box.width, h: box.height, fills: [...svg.querySelectorAll('path')].map(p => p.getAttribute('fill')) };
  }));
  assert.deepEqual(icons.map(i => i.boss), [false, false, true]);
  assert.deepEqual(icons.map(i => i.viewBox), ['0 0 16 16', '0 0 16 16', '0 0 32 32']);
  assert.equal(icons[2].w, 64); assert.equal(icons[2].h, 64);
  assert.ok(icons[2].fills.includes('#A3241A'));            // the crown's ruby
  assert.ok(!icons[0].fills.includes('#A3241A'));
  const all = await page.evaluate(() => Object.keys(BOSS_ART).map(k => [k, BOSS_ART[k].rows.length, BOSS_ART[k].rows.every(r => r.length === 32)]));
  assert.deepEqual(all.map(a => a[0]).sort(), ['brute', 'golem', 'hound', 'serpent', 'shade', 'wraith']);
  for (const [k, h, w] of all) assert.ok(h === 32 && w, k);
  assert.deepEqual(errors, []);
  await browser.close();
});
