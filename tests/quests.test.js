const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const open = opts => openApp({ quests: true, ...opts });
const card = name => `.exercise[data-name="${name}"]`;
const set = (w, r, pr = false) => ({ weight: w, reps: r, time: '', pr });
const ticked = (w, r) => ({ weight: w, reps: r, time: '', done: true });
const logged = (name, sets, extra = {}) => ({ name, type: 'weight', sets, ...extra });
const entry = (date, extra = {}) => ({
  date, day: 'Push', xp: 0, gold: 0, exercises: [logged('Bench Press', [set('100', '5')])], ...extra
});
const day = (id, names, extra = {}) => ({ id, name: id, exercises: names.map(n => ({ id: id + n, name: n, sets: 2 })), ...extra });
const bounty = (kind, extra = {}) => ({ id: kind + (extra.group || ''), kind, target: 3, progress: 0, done: false, paid: false, rerolled: false, ...extra });
// 2027-01-04 is a Monday
const WEEK = '2027-01-04';
const at = d => `${d}T12:00:00.000Z`;
const NOW = { clock: at('2027-01-06'), timezoneId: 'UTC' };
const quests = (bounties, extra = {}) => ({ weekStart: WEEK, bounties, missedDungeonWeeks: 0, ...extra });

test('new week rolls 3 bounties, first is dungeons, group kinds fit the plan', async () => {
  const { browser, page, errors } = await open({ ...NOW, seed: 1, state: { plan: [day('d1', ['Bench Press', 'Squat'])] } });
  const rolls = await page.evaluate(() => Array.from({ length: 40 }, () => {
    state.quests.weekStart = '';
    ensureWeek(new Date());
    return state.quests.bounties;
  }));
  const kinds = new Set();
  for (const b of rolls) {
    assert.equal(b.length, 3);
    assert.deepEqual([b[0].kind, b[0].target], ['dungeons', 3]);
    assert.equal(new Set(b.map(x => x.id)).size, 3);
    assert.equal(new Set(b.map(x => x.kind + x.group)).size, 3);
    for (const x of b.slice(1)) {
      kinds.add(x.kind);
      if (x.group) assert.ok(['push', 'legs'].includes(x.group), x.group);
      assert.ok(x.target > 0 && !x.done && !x.paid && !x.rerolled);
    }
  }
  assert.deepEqual([...kinds].sort(), ['crit', 'sets', 'slay']);   // no timed exercise, so no hold
  assert.equal(await page.evaluate(() => state.quests.weekStart), WEEK);
  const timed = await page.evaluate(() => {
    state.plan[0].exercises.push(newExercise('Plank'));
    return Array.from({ length: 40 }, () => { state.quests.weekStart = ''; ensureWeek(new Date()); return state.quests.bounties.map(b => b.kind); }).flat();
  });
  assert.ok(timed.includes('hold'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('with an empty plan only the dungeon count is set; the rest arrive once there are exercises', async () => {
  const { browser, page, errors } = await open({ ...NOW });
  assert.deepEqual(await page.evaluate(() => state.quests.bounties.map(b => b.kind)), ['dungeons']);
  const n = await page.evaluate(() => { state.plan = cleanPlan([{ exercises: [{ name: 'Squat' }] }]); ensureWeek(new Date()); return state.quests.bounties.length; });
  assert.equal(n, 3);
  await page.reload();
  assert.equal(await page.evaluate(() => state.quests.bounties.length), 3);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('week resets at local Monday 00:00 even with the app left open', async () => {
  const { browser, page, errors } = await open({
    clock: '2027-01-03T23:58:00-05:00', timezoneId: 'America/New_York',
    state: { plan: [day('d1', ['Bench Press'])], log: [entry('2027-01-04T04:59:00.000Z')] }
  });
  const view = () => page.evaluate(() => [state.quests.weekStart, liveProgress(state.quests.bounties[0])]);
  assert.deepEqual(await view(), ['2026-12-28', 1]);   // logged Sunday 23:59
  await page.clock.runFor('03:00');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.deepEqual(await view(), [WEEK, 0]);
  await page.evaluate(() => state.log.unshift({ ...state.log[0], id: 'mon', date: '2027-01-04T05:01:00.000Z' }));
  assert.deepEqual(await view(), [WEEK, 1]);           // Monday 00:01 counts for the new week
  assert.deepEqual(errors, []);
  await browser.close();
});

test('dungeons target drops to 2 after two missed weeks and comes back after a met week', async () => {
  const { browser, page, errors } = await open({ ...NOW, state: { plan: [day('d1', ['Bench Press'])] } });
  const roll = (monday, workouts = 0) => page.evaluate(([monday, workouts]) => {
    for (let n = 0; n < workouts; n++) state.log.unshift(cleanLog([{ date: new Date().toISOString() }])[0]);
    const [y, m, d] = monday.split('-').map(Number);
    ensureWeek(new Date(y, m - 1, d, 12));
    return [state.quests.missedDungeonWeeks, state.quests.bounties[0].target];
  }, [monday, workouts]);
  assert.deepEqual(await roll('2027-01-11'), [1, 3]);
  assert.deepEqual(await roll('2027-01-18'), [2, 2]);
  assert.deepEqual(await roll('2027-01-25'), [3, 2]);
  await page.clock.setSystemTime(new Date(at('2027-01-27')));
  assert.deepEqual(await roll('2027-02-01', 2), [0, 3]);   // met the lowered target
  assert.deepEqual(await roll('2027-02-22'), [3, 2]);      // weeks the app was never opened count as missed
  assert.deepEqual(errors, []);
  await browser.close();
});

test('bounty progress counts slays, crits, hold seconds and sets from the week', async () => {
  const { browser, page, errors } = await open();
  const got = await page.evaluate(() => {
    const entries = cleanLog([{ date: new Date().toISOString(), exercises: [
      { name: 'Squat', slain: true, sets: [{ weight: '100', reps: '5', pr: true }, { weight: '100', reps: '5' }] },
      { name: 'Bench Press', slain: false, sets: [{ weight: '100', reps: '5' }] },
      { name: 'Plank', type: 'time', slain: true, sets: [{ time: '60' }, { time: '1:30' }] }
    ] }]);
    return [['dungeons'], ['slay', 'legs'], ['slay', 'push'], ['crit', 'legs'], ['crit', 'push'], ['hold'], ['sets']]
      .map(([kind, group]) => bountyProgress({ kind, group }, entries));
  });
  assert.deepEqual(got, [1, 1, 0, 1, 0, 150, 5]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('bounty pays once: bonusXp, gold and a magic+ item; queued to the results screen', async () => {
  const session = { started: at('2027-01-06'), omen: null, sets: { d1Squat: [ticked('100', '12'), ticked('100', '12')] } };
  const { browser, page, errors } = await open({ ...NOW, seed: 4, state: {
    plan: [day('d1', ['Squat'], { session })],
    quests: quests([bounty('dungeons'), bounty('slay', { group: 'legs', target: 1 }), bounty('sets', { target: 40 })])
  } });
  await page.click('text=Enter dungeon');
  await page.click('#run >> text=Clear dungeon');
  const s = await page.evaluate(() => ({ xp: state.bonusXp, gold: state.gold, entry: state.log[0], inv: state.inventory, b: state.quests.bounties }));
  assert.equal(s.xp, 100);
  assert.equal(s.gold, s.entry.gold + 30);
  const extra = s.inv.filter(i => !s.entry.loot.includes(i.id));
  assert.equal(extra.length, 1);
  assert.notEqual(extra[0].rarity, 'common');
  assert.deepEqual(s.b.map(b => [b.paid, b.done, b.progress]), [[false, false, 1], [true, true, 1], [false, false, 2]]);
  assert.match(await page.textContent('#results'), /Bounty complete: Slay leg monsters/);
  assert.equal(await page.locator('#loot .loot-card').count(), s.inv.length);
  const again = await page.evaluate(() => [payBounties().messages.length, state.bonusXp, state.inventory.length]);
  assert.deepEqual(again, [0, 100, s.inv.length]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('dungeons bounty pays 150 at the target and 100 more at one over, once', async () => {
  const { browser, page, errors } = await open({ ...NOW, seed: 4, state: { quests: quests([bounty('dungeons')]) } });
  const got = await page.evaluate(() => [1, 2, 3, 4, 5].map(() => {
    state.log.unshift(cleanLog([{ date: new Date().toISOString() }])[0]);
    payBounties();
    return [state.bonusXp, state.gold, state.inventory.length];
  }));
  assert.deepEqual(got, [[0, 0, 0], [0, 0, 0], [150, 30, 1], [250, 30, 1], [250, 30, 1]]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('reroll costs 50, once per bounty, never the dungeon count', async () => {
  const { browser, page, errors } = await open({ ...NOW, seed: 2, state: {
    gold: 120, plan: [day('d1', ['Squat'])],
    quests: quests([bounty('dungeons'), bounty('slay', { group: 'legs', target: 2 }), bounty('sets', { target: 40 })])
  } });
  await page.click('nav [data-tab="quests"]');
  assert.equal(await page.locator('#tab-quests [data-bounty]').count(), 3);
  assert.equal(await page.locator('#tab-quests [data-bounty="dungeons"] button').count(), 0);
  await page.click('[data-bounty="slaylegs"] button');
  let s = await page.evaluate(() => ({ gold: state.gold, b: state.quests.bounties }));
  assert.equal(s.gold, 70);
  assert.deepEqual([s.b[1].kind, s.b[1].group, s.b[1].rerolled], ['crit', 'legs', true]);  // the only other fit
  assert.equal(await page.locator(`[data-bounty="${s.b[1].id}"] button`).count(), 0);
  s = await page.evaluate(() => { rerollBounty(state.quests.bounties[1].id); rerollBounty('dungeons'); return { gold: state.gold }; });
  assert.equal(s.gold, 70);
  await page.evaluate(() => { state.gold = 10; rerollBounty('sets'); });
  assert.match(await page.textContent('#toast'), /50 gold/);
  assert.deepEqual(await page.evaluate(() => [state.gold, state.quests.bounties[2].rerolled]), [10, false]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a tick that moves a bounty shows a banner; other ticks keep the set banner', async () => {
  const { browser, page, errors } = await open({ ...NOW, state: {
    plan: [day('d1', ['Squat', 'Bench Press'])],
    quests: quests([bounty('dungeons'), bounty('slay', { group: 'legs', target: 2 }), bounty('slay', { group: 'push', target: 2 })])
  } });
  await page.click('text=Enter dungeon');
  await page.click(`${card('Squat')} .ex-title`);
  await page.click(`${card('Squat')} [aria-label="Set 1 done"]`);
  assert.equal(await page.textContent('#toast'), 'Set 1 done.');
  await page.click(`${card('Squat')} [aria-label="Set 2 done"]`);
  assert.equal(await page.textContent('#toast'), 'Bounty 1/2 \u00b7 Slay leg monsters');
  assert.equal(await page.evaluate(() => state.quests.bounties[1].progress), 1);
  assert.equal(await page.evaluate(() => state.gold), 0);   // paid at the clear, not mid-run
  assert.deepEqual(errors, []);
  await browser.close();
});

test('omen is the same all day for a day and changes the next day', async () => {
  const { browser, page, errors } = await open({ ...NOW, state: { plan: [day('d1', ['Squat'])] } });
  const got = await page.evaluate(() => {
    const d = state.plan[0];
    return {
      same: omenFor(d, '2027-01-06').id === omenFor(d, '2027-01-06').id,
      week: ['06', '07', '08', '09', '10', '11', '12'].map(n => omenFor(d, '2027-01-' + n).id),
      today: omenFor(d, '2027-01-06').name,
      count: OMENS.length, ids: new Set(OMENS.map(o => o.id)).size
    };
  });
  assert.ok(got.same);
  got.week.slice(1).forEach((id, n) => assert.notEqual(id, got.week[n]));
  assert.ok(got.count >= 6 && got.ids === got.count);
  assert.ok((await page.textContent('#days')).includes(got.today));
  await page.click('text=Enter dungeon');
  assert.ok((await page.textContent('#run')).includes(got.today));
  await page.click(`${card('Squat')} .ex-title`);
  await page.click(`${card('Squat')} [aria-label="Set 1 done"]`);
  const stored = await page.evaluate(() => state.plan[0].session.omen);
  assert.equal(stored, got.week[0]);
  // The run keeps its omen after midnight
  await page.clock.setSystemTime(new Date(at('2027-01-07')));
  assert.equal(await page.evaluate(() => runOmen(state.plan[0]).id), got.week[0]);
  await page.click('nav [data-tab="quests"]');
  assert.ok((await page.textContent('#tab-quests')).includes(got.today));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('omen effects add rewards; weakness halves the boss health; swift rests are saved', async () => {
  const session = omen => ({ started: at('2027-01-06'), omen, swiftRests: 3, sets: { d1Squat: [ticked('100', '12'), ticked('100', '12')] } });
  const { browser, page, errors } = await open({ ...NOW, state: { plan: [day('d1', ['Squat'], { session: session('greed') })] } });
  const got = await page.evaluate(() => {
    const d = state.plan[0], base = runRewards(d);
    const by = id => { const r = runRewards(d, NO_GEAR, OMENS.find(o => o.id === id)); return [r.xp - base.xp, r.gold - base.gold]; };
    return { effects: Object.fromEntries(OMENS.map(o => [o.id, by(o.id)])), health: monsterState(d, d.exercises[0]).health };
  });
  assert.deepEqual(got.effects['blood-moon'], [5, 0]);
  assert.deepEqual(got.effects.swift, [0, 6]);
  assert.deepEqual(got.effects.greed, [0, 13]);   // 25 gold, half again, rounded
  for (const [id, [xp, gold]] of Object.entries(got.effects)) assert.ok(xp >= 0 && gold >= 0, id);
  const weak = await page.evaluate(() => { state.plan[0].session.omen = 'weakness'; return monsterState(state.plan[0], state.plan[0].exercises[0]).health; });
  assert.equal(weak, got.health / 2);
  assert.equal(await page.evaluate(() => cleanPlan(JSON.parse(JSON.stringify(state.plan)))[0].session.swiftRests), 3);
  assert.equal(await page.evaluate(() => cleanPlan([{ session: { sets: {}, swiftRests: 'x' } }])[0].session.swiftRests), 0);
  await page.evaluate(() => { state.plan[0].session.omen = 'greed'; openRun(0); clearDungeon(0); });
  assert.equal(await page.evaluate(() => state.log[0].gold), 38);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('campaign: act advances at 8 workouts and body[data-act] changes; descent doubles goals after act 5', async () => {
  const log = Array.from({ length: 7 }, () => entry('2026-10-05T10:00:00.000Z'));
  const { browser, page, errors } = await open({ ...NOW, state: { log } });
  const campaign = () => page.evaluate(() => campaignState(computeProgress(state)));
  assert.deepEqual(await campaign(), { act: 0, descent: 0, have: 7, need: 8, done: 0 });
  assert.equal(await page.getAttribute('body', 'data-act'), '1');
  const tint = () => page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--line'));
  const first = await tint();
  await page.evaluate(() => { state.log.push(state.log[0]); renderDungeons(); });
  assert.deepEqual(await campaign(), { act: 1, descent: 0, have: 8, need: 150, done: 1 });
  assert.equal(await page.getAttribute('body', 'data-act'), '2');
  assert.notEqual(await tint(), first);
  const got = await page.evaluate(() => {
    const p = extra => ({ workouts: 0, sets: 0, crits: 0, streak: 0, bestStreak: 0, ...extra });
    return [
      p({ workouts: 8, sets: 150, crits: 10, streak: 3, bestStreak: 3 }),
      p({ workouts: 8, sets: 150, crits: 10, streak: 0, bestStreak: 4 }),   // a broken streak keeps the act won
      p({ workouts: 30, sets: 150, crits: 20, bestStreak: 4 }),
      p({ workouts: 60, sets: 150, crits: 25, bestStreak: 4 }),
      p({ workouts: 960, sets: 1e6, crits: 1e4, bestStreak: 500 })
    ].map(campaignState);
  });
  assert.deepEqual(got[0], { act: 3, descent: 0, have: 3, need: 4, done: 3 });
  assert.equal(got[1].act, 4);
  assert.deepEqual([got[2].act, got[2].have, got[2].need], [4, 30, 60]);
  assert.deepEqual(got[3], { act: 1, descent: 1, have: 150, need: 300, done: 6 });
  assert.ok(got[4].descent >= 4 && got[4].done === got[4].descent * 5 + got[4].act);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('finished acts improve the loot roll for dungeons and chests', async () => {
  const log = Array.from({ length: 8 }, () => entry('2026-10-05T10:00:00.000Z'));
  const session = { started: at('2027-01-06'), sets: { d1Squat: [ticked('100', '12')] } };
  const { browser, page, errors } = await open({ ...NOW, state: { log, gold: 500, plan: [day('d1', ['Squat'], { session })] } });
  const acts = await page.evaluate(() => {
    const seen = [], real = rollRarity;
    window.rollRarity = (crits, act, force) => { seen.push(act); return real(crits, act, force); };
    state.quests.bounties = [];
    buyChest();
    clearDungeon(0);
    return seen;
  });
  assert.ok(acts.length >= 2 && acts.every(a => a === 1), String(acts));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('saved bounties are cleaned', async () => {
  const { browser, page, errors } = await open({ ...NOW, state: { quests: quests([
    bounty('dungeons'), null, 'x', { kind: 'nope' }, bounty('slay', { group: 'wings' }),
    bounty('sets', { target: 0 }), bounty('crit', { group: 'pull', progress: -2, paid: 'yes' })
  ]) } });
  const got = await page.evaluate(() => cleanState(JSON.parse(localStorage.getItem(STORAGE_KEY))).quests.bounties);
  assert.deepEqual(got.map(b => [b.kind, b.group, b.progress, b.paid]), [['dungeons', undefined, 0, false], ['crit', 'pull', 0, false]]);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('quests screen shows the campaign boss and streak and fits 320px', async () => {
  const { browser, page, errors } = await open({ ...NOW, viewport: { width: 320, height: 640 }, state: {
    gold: 200, plan: [day('d1', ['Squat', 'Plank'])], log: [entry(at('2027-01-05'))]
  } });
  await page.click('nav [data-tab="quests"]');
  const text = await page.textContent('#tab-quests');
  for (const want of [/The Sunken Barrow/, /1 \/ 8/, /Streak/, /Omen|omen/]) assert.match(text, want);
  assert.equal(await page.locator('#tab-quests .boss-hp > i').evaluate(i => i.style.width), '87.5%');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  for (const h of await page.locator('#tab-quests button').evaluateAll(bs => bs.map(b => b.getBoundingClientRect().height))) assert.ok(h >= 44);
  assert.deepEqual(errors, []);
  await browser.close();
});

test('home screen sums up the bounties, updates after ticks and clearing, and opens Quests', async () => {
  const { browser, page, errors } = await open({ ...NOW, viewport: { width: 320, height: 640 }, state: {
    plan: [day('d1', ['Squat'])],
    quests: quests([bounty('dungeons'), bounty('slay', { group: 'legs', target: 1 }), bounty('sets', { target: 40 })])
  } });
  const strip = page.locator('#bountyStrip button');
  const text = async () => (await strip.textContent()).replace(/\s+/g, ' ').trim();
  assert.equal(await text(), 'Bounties 0/3 \u00b7 0/1 \u00b7 0/40');
  assert.ok((await strip.boundingBox()).height >= 44);
  assert.ok((await strip.boundingBox()).y > (await page.locator('#heroStrip').boundingBox()).y);
  await page.click('text=Enter dungeon');
  await page.click(`${card('Squat')} .ex-title`);
  for (const n of [1, 2]) await page.click(`${card('Squat')} [aria-label="Set ${n} done"]`);
  await page.click('#run >> text=Back');
  assert.equal(await text(), 'Bounties 0/3 \u00b7 1/1 \u00b7 2/40');
  assert.equal(await strip.locator('.done').count(), 1);
  await page.click('text=Enter dungeon');
  await page.click('#run >> text=Clear dungeon');
  await page.click('#results >> text=Return');
  assert.equal(await text(), 'Bounties 1/3 \u00b7 1/1 \u00b7 2/40');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await strip.click();
  assert.ok(await page.isVisible('#tab-quests'));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a PR banner is never replaced, and the set count only interrupts at tens and when done', async () => {
  const history = entry('2026-12-14T10:00:00.000Z', { exercises: [logged('Squat', [set('100', '5')])] });
  const { browser, page, errors } = await open({ ...NOW, state: {
    log: [history], plan: [{ id: 'd1', name: 'd1', exercises: [{ id: 'sq', name: 'Squat', sets: 12 }] }],
    quests: quests([bounty('dungeons'), bounty('sets', { target: 40 }), bounty('crit', { group: 'legs', target: 1 })])
  } });
  await page.click('text=Enter dungeon');
  await page.click(`${card('Squat')} .ex-title`);
  const tick = async (n, weight) => {
    await page.fill(`${card('Squat')} [aria-label="Set ${n} weight"]`, weight);
    await page.click(`${card('Squat')} [aria-label="Set ${n} done"]`);
    return page.textContent('#toast');
  };
  assert.equal(await tick(1, '120'), 'New PR on Squat!');   // moves the crit and set bounties
  assert.equal(await tick(2, '90'), 'Set 2 done.');
  for (let n = 3; n <= 9; n++) await tick(n, '90');
  assert.equal(await tick(10, '90'), 'Bounty 10/40 \u00b7 Tick sets');
  assert.equal(await tick(11, '90'), 'Set 11 done.');
  await page.evaluate(() => { state.quests.bounties[1].target = 12; });
  assert.equal(await tick(12, '90'), 'Bounty 12/12 \u00b7 Tick sets');
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a dungeon on a fixed weekday does not keep rolling the same omen, and no two days running match', async () => {
  const { browser, page, errors } = await open({ ...NOW });
  const got = await page.evaluate(() => ['d1', 'd2', 'd3', 'e7abc', 'x'].map(id => {
    const omens = Array.from({ length: 70 }, (_, n) => {
      const date = new Date(Date.UTC(2027, 0, 4 + n)).toISOString().slice(0, 10);
      return omenFor({ id }, date).id;
    });
    return {
      weekly: new Set(omens.filter((_, n) => n % 7 === 0)).size,
      repeats: omens.filter((o, n) => n && o === omens[n - 1]).length,
      kinds: new Set(omens).size
    };
  }));
  for (const d of got) {
    assert.ok(d.weekly >= 3, JSON.stringify(got));
    assert.equal(d.repeats, 0);
    assert.equal(d.kinds, 7);
  }
  assert.deepEqual(errors, []);
  await browser.close();
});

test('results show every bounty with its progress, finished ones marked', async () => {
  const session = { started: at('2027-01-06'), sets: { d1Squat: [ticked('100', '12'), ticked('100', '12')] } };
  const { browser, page, errors } = await open({ ...NOW, viewport: { width: 320, height: 640 }, state: {
    plan: [day('d1', ['Squat'], { session })],
    quests: quests([bounty('dungeons'), bounty('slay', { group: 'legs', target: 1 }), bounty('sets', { target: 40 })])
  } });
  await page.click('text=Enter dungeon');
  await page.click('#run >> text=Clear dungeon');
  const rows = await page.locator('#results [data-quest]').evaluateAll(els =>
    els.map(e => [e.textContent.replace(/\s+/g, ' ').trim(), e.classList.contains('done')]));
  assert.deepEqual(rows, [['Clear dungeons 1/3', false], ['Slay leg monsters 1/1', true], ['Tick sets 2/40', false]]);
  assert.match(await page.textContent('#results'), /Bounty complete: Slay leg monsters/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('the act loot bonus stops at five acts, however many Descent ranks are beaten', async () => {
  // 60 workouts of 3 PR sets, three in each of 20 weeks: enough for all five acts and beyond
  const log = Array.from({ length: 60 }, (_, n) => entry(new Date(Date.UTC(2026, 6, 6 + 7 * Math.floor(n / 3), 10)).toISOString(),
    { exercises: [logged('Bench Press', [1, 2, 3].map(() => set('100', '5', true)))] }));
  const session = { started: at('2027-01-06'), sets: { d1Squat: [ticked('100', '12')] } };
  const { browser, page, errors } = await open({ ...NOW, state: {
    log, gold: 500, plan: [day('d1', ['Squat'], { session })], quests: quests([bounty('dungeons', { target: 1 })])
  } });
  const got = await page.evaluate(() => {
    const seen = [], real = rollRarity;
    window.rollRarity = (crits, act, force) => { seen.push(act); return real(crits, act, force); };
    const beaten = campaignState(computeProgress(state)).done;
    buyChest();
    clearDungeon(0);
    return { beaten, seen };
  });
  assert.ok(got.beaten > 5, String(got.beaten));
  assert.ok(got.seen.length >= 3 && got.seen.every(a => a === 5), String(got.seen));
  assert.deepEqual(errors, []);
  await browser.close();
});

test('a week that moves backwards does not roll, so nothing is paid twice', async () => {
  const { browser, page, errors } = await open({ ...NOW, state: {
    log: [entry(at('2027-01-05'))], quests: quests([bounty('dungeons', { target: 1 })])
  } });
  const got = await page.evaluate(() => {
    payBounties();
    const paid = [state.bonusXp, state.gold, state.inventory.length];
    const snapshot = JSON.stringify(state.quests);
    const changed = ensureWeek(new Date('2026-12-30T12:00:00Z'));
    const same = JSON.stringify(state.quests) === snapshot;
    ensureWeek(new Date());
    payBounties();
    return { changed, same, paid, after: [state.bonusXp, state.gold, state.inventory.length] };
  });
  assert.deepEqual([got.changed, got.same], [false, true]);
  assert.deepEqual(got.after, got.paid);
  assert.deepEqual(errors, []);
  await browser.close();
});
