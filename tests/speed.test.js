// Gym speed and layout: taps, no modals mid-run, phone widths, load and tick latency.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const monster = name => `.exercise[data-name="${name}"]`;
const set = (w, r, pr = false, time = '') => ({ weight: w, reps: r, time, pr });
const DAY = 86400000;
const ago = days => new Date(Date.now() - days * DAY).toISOString();

const NAMES = ['Bench Press', 'Squat', 'Deadlift'];
const push = (extra = {}) => ({ id: 'd1', name: 'Push', exercises: NAMES.map((name, k) => ({ id: 'x' + k, name })), ...extra });

// n past workouts, one every other day, each with a handful of exercises
function history(n, names = ['Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row']) {
  return Array.from({ length: n }, (_, k) => ({
    id: 'log' + k, date: ago(2 * k + 1), day: 'Push', xp: 100, gold: 10,
    exercises: names.map(name => ({ name, type: 'weight', slain: true, sets: [set('100', '8'), set('100', '8'), set('100', '8'), set('100', '8')] }))
  }));
}

const tick = (page, name, n) => page.click(`${monster(name)} [aria-label="Set ${n} done"]`);
const openCard = (page, name) => page.click(`${monster(name)} .ex-title`);

test('logging a 3-exercise workout takes at most 1 tap per set plus Clear', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [push()], log: history(3) } });
  await page.evaluate(() => {
    window.taps = 0;
    addEventListener('click', e => { if (e.isTrusted) window.taps++; }, true);
  });
  await page.click('text=Enter dungeon');
  for (const name of NAMES) {
    await openCard(page, name);
    for (const n of [1, 2, 3]) await tick(page, name, n);      // empty sets fill themselves
  }
  await page.click('#run >> text=Clear dungeon');
  assert.ok(await page.isVisible('#results'));
  assert.equal(await page.evaluate(() => state.log[0].exercises.flatMap(e => e.sets).length), 9);
  assert.ok(await page.evaluate(() => window.taps) <= 9 + 2 + 3);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('no modal or overlay appears during a run; level-up and bounty only as a banner', async () => {
  const bounty = (kind, extra) => ({ id: kind, kind, target: 1, progress: 0, done: false, paid: false, rerolled: false, ...extra });
  const { browser, page, errors } = await openApp({
    quests: true, clock: '2027-01-06T12:00:00.000Z', timezoneId: 'UTC',
    state: {
      plan: [push()], bonusXp: 99,                              // one set away from level 2
      quests: { weekStart: '2027-01-04', missedDungeonWeeks: 0,
        bounties: [bounty('dungeons', { target: 3 }), bounty('slay', { group: 'push' }), bounty('sets', { target: 40 })] }
    }
  });
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
  await page.click('text=Enter dungeon');
  // Anything fixed to the screen apart from the bottom bars and the banner would be in the way
  const overlays = () => page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter(e => getComputedStyle(e).position === 'fixed' && e.checkVisibility() && !e.closest('.bottom') && e.id !== 'toast')
    .map(e => e.id || e.className));
  let banner = '';
  for (const name of NAMES) {
    await openCard(page, name);
    for (const n of [1, 2, 3]) {
      await tick(page, name, n);
      banner += await page.textContent('#toast') + '\n';
      assert.deepEqual(await overlays(), []);
      assert.ok(await page.isVisible('#run'));
      assert.ok(await page.isHidden('#results'));
      assert.doesNotMatch(await page.textContent('#run'), /Level up|Bounty complete/);
    }
  }
  assert.match(banner, /Bounty 1\/1 · Slay push monsters/);
  assert.equal(await page.$eval('#toast', t => getComputedStyle(t).pointerEvents), 'none');
  await page.clock.runFor(1100);
  assert.equal(await page.$eval('#toast', t => t.classList.contains('show')), false);
  assert.deepEqual(dialogs, []);
  await page.click('#run >> text=Clear dungeon');
  assert.match(await page.textContent('#results'), /Level up!/);
  assert.match(await page.textContent('#results'), /Bounty complete/);
  assert.deepEqual(errors, []);
  await browser.close();
});

// Everything on screen: state with long names, loot, history and a backup reminder
function crowded() {
  const item = (id, slot, rarity) => ({ id, slot, rarity, name: 'Emberforged Gauntlets of the Long Climb', bonuses: [{ kind: 'gold', pct: 5 }] });
  return {
    hero: { name: 'Wolfgang the Unbreakable', archetype: 'reaver' },
    plan: [push({ name: 'Monday Push and a very long day name' }), { id: 'd2', name: 'Core', exercises: [{ name: 'Plank' }, { name: 'Hanging Leg Raise' }] }],
    log: history(8), bodyweight: [{ date: '2026-12-01', weight: 181.5 }, { date: '2026-11-01', weight: 183 }],
    gold: 1234567, inventory: [item('a', 'gloves', 'legendary'), item('b', 'helm', 'rare')], equipped: { gloves: 'a' }
  };
}

// Visits every screen of the app, calling check(name) on each
async function tour(page, check) {
  await check('dungeons');
  await page.click('.dungeon-card .btn:has-text("+ Add monster") >> nth=0');
  await check('picker');
  await page.click('#libDone');
  await page.click('text=Enter dungeon >> nth=0');
  await openCard(page, 'Bench Press');
  await page.click(`${monster('Bench Press')} .plan-toggle`);
  await page.click(`${monster('Bench Press')} >> text=+ Set`);
  await tick(page, 'Bench Press', 1);
  await check('run');
  await page.click('#run >> text=Clear dungeon');
  await check('results');
  await page.click('#flipAll');
  await page.waitForTimeout(350);
  await check('results flipped');
  await page.click('#results >> text=Return');
  await page.click('nav.tabs [data-tab="quests"]');
  await check('quests');
  await page.click('nav.tabs [data-tab="hero"]');
  await page.click('.bag-item >> nth=0');
  await check('hero');
  await page.click('nav.tabs [data-tab="chronicle"]');
  await page.click('#chronicle summary >> nth=0');
  await check('chronicle');
}

for (const width of [320, 390, 430]) {
  test(`no sideways scroll and 44px buttons at ${width}px`, async () => {
    const { browser, page, errors } = await openApp({ viewport: { width, height: 700 }, quests: true, state: crowded() });
    await tour(page, async screen => {
      const found = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - innerWidth,
        outside: [...document.querySelectorAll('button, input, select, .card, summary')]
          .filter(e => e.checkVisibility() && !e.closest('.chips'))
          .filter(e => { const r = e.getBoundingClientRect(); return r.left < -.5 || r.right > innerWidth + .5; })
          .map(e => e.outerHTML.slice(0, 80)),
        low: [...document.querySelectorAll('button, summary')]
          .filter(e => e.checkVisibility() && !e.closest('.chips') && !e.closest('#recovery'))
          .filter(e => e.getBoundingClientRect().height < 43.5)
          .map(e => e.outerHTML.slice(0, 80))
      }));
      assert.deepEqual(found, { wide: 0, outside: [], low: [] }, screen);
    });
    assert.deepEqual(errors, []);
    await browser.close();
  });
}

test('the first-run screen fits 320px', async () => {
  const { browser, page, errors } = await openApp({ viewport: { width: 320, height: 640 }, state: { hero: null }, oldApp: { log: history(1) } });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320));
  const low = await page.$$eval('#firstRun button', els => els.filter(e => e.getBoundingClientRect().height < 44).length);
  assert.equal(low, 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('page is interactive in under 1s with 200 log entries', async () => {
  const { browser, page, errors } = await openApp({ quests: true, state: { plan: [push()], log: history(200) } });
  await page.reload();
  // The first render happens inside the page script, so it is done by DOMContentLoaded
  const ready = await page.evaluate(() => ({
    at: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,
    cards: document.querySelectorAll('#days .dungeon-card').length,
    entries: state.log.length
  }));
  assert.deepEqual([ready.cards, ready.entries], [1, 200]);
  assert.ok(ready.at < 1000, ready.at + ' ms');
  assert.deepEqual(errors, []);
  await browser.close();
});

// Ticks 8 sets on a busy run; returns the time from each tap to the next painted frame with the damage float.
// throttle: CPU slow-down factor, applied only to the ticking
async function tickTimes(entries, throttle = 1) {
  const names = ['Bench Press', 'Squat', 'Deadlift', 'Overhead Press', 'Barbell Row', 'Plank'];
  const days = ['d1', 'd2', 'd3', 'd4'].map(id => ({ id, name: id, exercises: names.map((name, k) => ({ id: id + k, name, sets: 4 })) }));
  days[0].session = { started: new Date().toISOString(), omen: 'blood-moon', sets: {} };
  const { browser, page, errors } = await openApp({ quests: true, state: { plan: days, log: history(entries) } });
  await page.click('text=Enter dungeon >> nth=0');
  for (const name of names) await openCard(page, name);
  assert.equal(await page.evaluate(() => [state.quests.bounties.length, runOmen(state.plan[0]).id].join()), '3,blood-moon');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const times = await page.evaluate(async () => {
    const out = [];
    for (let n = 0; n < 8; n++) {
      // The redraw replaces the buttons, so look again each time
      const button = document.querySelectorAll('#run .tick:not(.on)')[0];
      const from = performance.now();
      button.click();
      if (!document.querySelector('.dmg-float')) throw new Error('no float after tick ' + n);
      // Through the next frame, so style and layout are counted too
      await new Promise(done => requestAnimationFrame(() => setTimeout(done)));
      out.push(performance.now() - from);
      document.querySelectorAll('.dmg-float').forEach(f => f.remove());
    }
    return out;
  });
  assert.deepEqual(errors, []);
  await browser.close();
  return times;
}

for (const entries of [200, 1000]) {
  test(`the damage float shows within 100 ms of the tick with ${entries} log entries, bounties and an omen`, async t => {
    const times = await tickTimes(entries);
    t.diagnostic('tick to float (ms): ' + times.map(v => v.toFixed(1)).join(', '));
    assert.ok(Math.max(...times) <= 100, times.join(', '));
  });
}

// Reported only: a slow phone's speed depends too much on the machine running the tests
test('tick latency with 1000 log entries on a 4x throttled CPU (report only)', async t => {
  const times = await tickTimes(1000, 4);
  t.diagnostic('4x throttled tick to float (ms): ' + times.map(v => v.toFixed(1)).join(', '));
});

test('no emoji characters in the rendered UI text', async () => {
  const { browser, page, errors } = await openApp({ quests: true, state: crowded() });
  const emoji = async screen => {
    const found = await page.evaluate(() => {
      const attrs = [...document.querySelectorAll('[aria-label], [placeholder], [title], [value]')]
        .flatMap(e => ['aria-label', 'placeholder', 'title', 'value'].map(a => e.getAttribute(a) || ''));
      const text = [document.title, document.body.innerText, ...attrs].join('\n');
      return text.match(/\p{Extended_Pictographic}/gu);
    });
    assert.equal(found, null, screen);
  };
  await tour(page, emoji);
  assert.deepEqual(errors, []);
  await browser.close();
});

// ---------- Gym usability ----------
test('a run that is open when the page reloads opens again; Back, Clear and Abandon forget it', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [push()] } });
  const running = async () => { await page.reload(); return page.isVisible('#run'); };
  await page.click('text=Enter dungeon');
  await openCard(page, 'Bench Press');
  await tick(page, 'Bench Press', 1);
  assert.equal(await running(), true);
  assert.equal(await page.locator(`${monster('Bench Press')} .hp-text`).textContent(), '12 / 36');
  await page.click('#run >> text=Back');
  assert.equal(await running(), false);

  await page.click('text=Enter dungeon');
  page.once('dialog', d => d.accept());
  await page.click('text=Abandon run');
  assert.equal(await running(), false);

  await page.click('text=Enter dungeon');
  await openCard(page, 'Bench Press');
  await tick(page, 'Bench Press', 1);
  assert.equal(await running(), true);
  await page.click('#run >> text=Clear dungeon');
  assert.equal(await running(), false);
  assert.ok(await page.isVisible('#dungeonList'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a run ticked again after Abandon is remembered, and a stored day that is gone is ignored', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [push()] } });
  await page.click('text=Enter dungeon');
  await openCard(page, 'Bench Press');
  await tick(page, 'Bench Press', 1);
  page.once('dialog', d => d.accept());
  await page.click('text=Abandon run');
  await page.click('text=Enter dungeon');
  await openCard(page, 'Bench Press');
  await tick(page, 'Bench Press', 1);
  await page.reload();
  assert.ok(await page.isVisible('#run'));
  await page.evaluate(() => { state.plan = []; save(); });
  await page.reload();
  assert.ok(await page.isVisible('#dungeonList'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a due backup shows on the Dungeons tab, leads to Settings and can be snoozed', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [push()], log: history(2) } });
  const notice = page.locator('#backupNotice button');
  assert.equal(await notice.count(), 2);
  assert.match(await page.textContent('#backupNotice'), /Backup due/);
  assert.ok(await page.$eval('#backupNotice', e => e.getBoundingClientRect().height <= 64));
  await page.click('#backupNotice >> text=Backup due');
  assert.ok(await page.isVisible('#tab-chronicle'));
  assert.ok(await page.isVisible('#backupBanner'));
  await page.click('nav.tabs [data-tab="dungeons"]');
  await page.click('#backupNotice >> text=Later');
  assert.equal(await notice.count(), 0);
  assert.equal(await page.locator('#backupBanner').count(), 0);
  assert.ok(await page.evaluate(() => Date.parse(state.settings.snoozeUntil) > Date.now()));
  await page.reload();
  assert.equal(await notice.count(), 0);
  // Backing up from Settings clears it too
  await page.evaluate(() => { state.settings.snoozeUntil = null; renderDungeons(); });
  await page.click('nav.tabs [data-tab="chronicle"]');
  await page.click('#backupBanner >> text=Back up now');
  await page.click('nav.tabs [data-tab="dungeons"]');
  assert.equal(await notice.count(), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('no backup notice before there is anything to lose', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [push()] } });
  assert.equal(await page.locator('#backupNotice button').count(), 0);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('sets beyond the target float no damage, but a PR still shows CRIT', async () => {
  const { browser, page, errors } = await openApp({ state: { plan: [push()], log: history(1) } });
  await page.click('text=Enter dungeon');
  await openCard(page, 'Bench Press');
  const float = () => page.evaluate(() => [...document.querySelectorAll('.dmg-float')].map(f => f.textContent));
  const clickAndRead = n => page.evaluate(n => {
    document.querySelectorAll('.dmg-float').forEach(f => f.remove());
    document.querySelector(`.exercise[data-name="Bench Press"] [aria-label="Set ${n} done"]`).click();
    return [...document.querySelectorAll('.dmg-float')].map(f => f.textContent);
  }, n);
  assert.deepEqual(await clickAndRead(3), ['800']);                 // a target set
  await page.click(`${monster('Bench Press')} >> text=+ Set`);
  assert.deepEqual(await clickAndRead(4), ['+0']);                  // beyond the target: no damage
  await page.click(`${monster('Bench Press')} >> text=+ Set`);
  await page.fill(`${monster('Bench Press')} [aria-label="Set 5 weight"]`, '150');
  await page.fill(`${monster('Bench Press')} [aria-label="Set 5 reps"]`, '8');
  assert.deepEqual(await clickAndRead(5), ['CRIT']);                // beyond the target but a PR
  assert.deepEqual(errors, []);
  await browser.close();
});

test('Clear dungeon has its own row, well clear of Add monster and Abandon run', async () => {
  for (const width of [320, 430]) {
    const { browser, page, errors } = await openApp({ viewport: { width, height: 700 }, state: { plan: [push()] } });
    await page.click('text=Enter dungeon');
    const boxes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.run-actions button')]
      .map(b => [b.textContent.trim(), b.getBoundingClientRect().toJSON()])));
    const clear = boxes['Clear dungeon'];
    for (const other of ['+ Add monster', 'Abandon run']) {
      assert.ok(clear.top - boxes[other].bottom >= 32, other + ' ' + (clear.top - boxes[other].bottom));
    }
    assert.equal(Math.round(clear.width), Math.round(await page.$eval('.run-actions', e => e.getBoundingClientRect().width)));
    assert.deepEqual(errors, []);
    await browser.close();
  }
});
