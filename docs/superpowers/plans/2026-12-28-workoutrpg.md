# Workout RPG Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a dark-fantasy dungeon game in one `index.html` that tracks real workouts. Each training day is a dungeon, each exercise a monster, ticked sets are hits, PRs are crits, finished workouts drop loot, and quests push for 3–4 workouts a week.

**Architecture:** One self-contained `index.html` in the `JPDC17/workoutrpg` repo: a `<style>` block plus one classic `<script>`, so every function is a global the tests can call through `page.evaluate`. The script is split into commented sections in this order: helpers, library, state and storage, workout core (ported), combat, progress, loot, quests, import, timer, rendering, start-up. Game rules are pure functions that take state and return values, and rendering only reads them. Tests are Playwright browser tests run with Node's built-in test runner.

**Tech Stack:** Plain HTML/CSS/JS, no build step, no libraries. Google Fonts Cinzel and Barlow with fallbacks. Tests use `node --test` and `playwright`, which are preinstalled: `require('playwright')` works from any directory and `chromium.launch()` needs no options. Never run `playwright install`.

**Spec:** `docs/superpowers/specs/2026-12-28-workoutrpg-design.md` (read it with this plan).

**Source to port from:** the workout app, Version 2.2. In this session it's at `/home/user/workout/backup/v2.2/index.html`; in the repo it's `JPDC17/workout`, `backup/v2.2/index.html`. It's referred to below as **OLD**.

## Global Constraints

- One file `index.html`, plain HTML/CSS/JS, no build step, no frameworks, no external JS. It must work offline; fonts are optional.
- `const APP_VERSION = "1.0";` is shown in the footer as `Workout RPG - Version 1.0`, and every later change bumps it by 0.1.
- Phone first: portrait, 320–430 px wide, no sideways scrolling, tap targets ≥ 44 px.
- Dark theme only. Palette: background `#0E0C0B`, cards `#1B1816`, blood red `#8E1B12`, ember `#C8462B`, gold `#C9A04A`, parchment text `#E8DCC0`. Rarity colours: common parchment-grey, magic `#6E8FE0`, rare `#E8C14A`, legendary `#E8742A`. Muscle groups: Push ember, Pull pale blue-grey, Legs moss green, Core blood red, Cardio gold.
- Fonts: headings Cinzel (fallback `Georgia, serif`); body and numbers Barlow (fallback system sans).
- Icons are inline SVG drawn by hand. No emoji in the UI.
- All content is original: no names, characters, art or wording from Diablo or any other game.
- Adding exercises is by tapping only; search is optional.
- Storage: a single localStorage key, `workoutRpg`. The old app's keys `workoutPlan`, `workoutLog` and `workoutBodyweight` are read only, never written.
- Speed: tick feedback starts within ~100 ms and every effect lasts under 400 ms using CSS only. There are no modal pop-ups during a run. Level-ups, loot and quest completions wait for the results screen; mid-run they appear only as a 1-second banner.
- Every random roll goes through `rng()` so tests can seed it.

## Review Focus

1. **Editing a set after a slay:** unticking a set or changing its numbers after a monster is slain should restore its health and remove SLAIN. There's a test in Task 4.
2. **The week rolls over on Monday in local time:** a workout at 23:59 on Sunday counts for the old week, and one at 00:01 on Monday for the new week. Bounties reset even if the app stays open overnight. There's a test in Task 7.
3. **Monster health is never 0:** a reps-only or timed exercise with no history and no weight still gets health above 0, so ticking an empty first set can't instantly slay it, and no division by zero happens. There's a test in Task 4.
4. **The inventory is full when loot drops:** with 40 items, new loot is salvaged into gold automatically, and the results screen says so. It's never silently lost. There's a test in Task 6.
5. **Imported old-app data with a workout in progress, or broken data:** a `session` mid-workout comes across as the run in progress, and broken data never stops the page loading. There's a test in Task 8.

---

### Task 1: Shell, state and storage

**Files:**
- Create: `index.html`, `CLAUDE.md`, `tests/helpers.js`, `tests/shell.test.js`, `.nojekyll`
- Modify: `README.md`

**Interfaces:**
- Produces:
  - `APP_VERSION` and `rng()`, which returns a number in [0, 1). `setSeed(n)` switches to the seeded mulberry32 generator, and `setSeed(null)` goes back to `Math.random`.
  - Globals `state` and `save()`, plus `cleanState(raw) -> State`, `loadState() -> State` and `setTab(name)`, where name is `"dungeons" | "quests" | "hero" | "chronicle"`.
  - Ported unchanged from OLD: `el, uid, num, plural, esc, todayStr, fmtDate, fmtDay, categoryOf, groupOf, isCardio, defaultType, defaultTime, parseTime, fmtDur, LIBRARY, GROUPS, TRACK_TYPES, TIME_EXERCISES, REPS_EXERCISES, TIME_OPTIONS, EFFORT_OPTIONS, DAY_MS`.
  - `toast(msg)`, which becomes the 1-second banner.
  - The State shape:
    `{ version, hero: {name, archetype, createdAt} | null, plan: Day[], log: Entry[], bodyweight: [{date, weight}], gold: number, bonusXp: number, inventory: Item[], equipped: {weapon,helm,chest,gloves,boots,amulet,ring: itemId|null}, quests: {weekStart, bounties: Bounty[], missedDungeonWeeks}, settings: {autoRecovery: true, lastPreset: 90, lastBackup, snoozeUntil, importedKeys: string[]} }`.
  - `Day`, `Entry`, `Item` and `Bounty` are defined in Tasks 2, 5, 6 and 7. In this task, `cleanState` copies those arrays through and only checks that they are arrays.
  - Test helper `openApp({ state?, seed?, viewport? }) -> { browser, page, errors }`. It loads `file://<repo>/index.html` on the iPhone 13 device profile with fresh storage. If `state` is given, it's written to `workoutRpg` before load. `errors` collects page errors.

- [ ] **Step 1: Write `tests/helpers.js` and the failing test `tests/shell.test.js`**

```js
test('shell loads with version, four tabs and no errors', async () => {
  const { browser, page, errors } = await openApp();
  assert.equal(await page.textContent('footer'), 'Workout RPG - Version 1.0');
  assert.deepEqual(await page.$$eval('nav.tabs button', b => b.map(x => x.dataset.tab)), ['dungeons','quests','hero','chronicle']);
  await page.click('nav.tabs [data-tab="hero"]');
  assert.ok(await page.isVisible('#tab-hero'));
  assert.ok(await page.isHidden('#tab-dungeons'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []); await browser.close();
});
test('broken storage loads as an empty state', async () => {
  const { browser, page } = await openApp({ rawStorage: '{"plan":"x","gold":-5,"inventory":{}' });
  assert.deepEqual(await page.evaluate(() => [state.plan.length, state.gold, state.inventory.length]), [0, 0, 0]);
  await browser.close();
});
test('seeded rng repeats', async () => {
  const { browser, page } = await openApp();
  const a = await page.evaluate(() => { setSeed(7); return [rng(), rng()]; });
  const b = await page.evaluate(() => { setSeed(7); return [rng(), rng()]; });
  assert.deepEqual(a, b); await browser.close();
});
```

`openApp` also accepts `rawStorage`, a string written to `workoutRpg` exactly as given.

- [ ] **Step 2: Run and confirm it fails**

Run `node --test tests/`. Expected: it FAILS because `index.html` doesn't exist.

- [ ] **Step 3: Create `index.html`**

- Add the palette as CSS custom properties, the fonts with fallbacks, the viewport meta with `viewport-fit=cover`, and a `<meta name="theme-color" content="#0E0C0B">`.
- Add a stone background (gradient and vignette), the four `<section id="tab-…">` panels, a fixed bottom area holding the `#recovery` bar placeholder above `<nav class="tabs">` (inline SVG icon and label per tab), the `#toast` banner, and the footer.
- Port the helpers listed above from OLD.
- Make `cleanState` accept any JSON. It defaults every field, clamps `gold`/`bonusXp` to ≥ 0, and ignores unknown fields.
- `save()` writes the whole `state` to `workoutRpg` inside try/catch.

Also add:
- `.nojekyll`.
- `CLAUDE.md` with the Global Constraints above, plus the rules from spec §8.
- `README.md` with a short description and how to run the tests.

- [ ] **Step 4: Run and confirm it passes**

Run `node --test tests/`. Expected: 3 tests PASS.

- [ ] **Step 5: Commit**

`git add index.html CLAUDE.md README.md .nojekyll tests && git commit -m "Workout RPG shell, state and storage"`

---

### Task 2: Dungeons: days, picker and dungeon cards

**Files:**
- Modify: `index.html`
- Test: `tests/dungeons.test.js`

**Interfaces:**
- Consumes: from Task 1, `state`, `save`, `esc`, `categoryOf`, `groupOf`, `LIBRARY`.
- Produces:
  - `Day = { id, name, collapsed, light: false, exercises: PlanExercise[], session: Session|null }`.
  - `PlanExercise` is OLD's `cleanPlanExercise` output: `{id, name, category, type, sets, repMin, repMax, timeMin, timeMax, rir, weight, notes}`.
  - `Session = { started, omen: string|null, sets: {[exId]: SetRow[]} }`, where `SetRow = {weight, reps, time, done}`.
  - Ported from OLD and adapted to `state.plan`: `cleanPlanExercise`, `cleanPlan`, `newExercise`, `addDay`, `renameDay`, `duplicateDay`, `deleteDay`, drag reordering (`dragStart`/`dragEnd`), the picker (`openLibrary(mode, dayIndex, exId?)`, `pickFromLibrary(name)`, `recentNames()`, with Recent / All / group chips, optional search, tap again to undo, no duplicates, swap).
  - `dungeonName(day) -> string`: deterministic from `day.id`, for example "The Ashen Crypt".
  - `renderDungeons()`.

- [ ] **Step 1: Write the failing tests**

```js
test('add a day shows a dungeon card with a generated name and the user name', ...)
  // fill #newDayName 'Monday · Push', Enter → one .dungeon-card; its .dungeon-name matches /^The [A-Z]\w+ [A-Z]\w+$/;
  // its .day-label text is 'Monday · Push'; reload → same dungeon name
test('picker adds by tapping, Recent tab, undo, no duplicate, swap keeps targets', ...)
  // same assertions as OLD's picker tests: 154 items under All; tap Bench Press twice → removed;
  // tapping an exercise already in the day → toast contains 'already in'; swap Bench Press → Alternatives chip active,
  // only 'Push - Chest' heading, picking Incline Bench Press keeps sets/repMin/repMax
test('days can be renamed, copied (new exercise ids), deleted and dragged', ...)
```

- [ ] **Step 2: Run and confirm they fail**

Run `node --test tests/dungeons.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement**

- Port the OLD code, renaming globals to `state.plan`.
- Each dungeon card shows: the dungeon name in Cinzel, the user's day name, the number of foes, a row of monster-family icons, the Light day state, and an "Enter dungeon" button that calls `openRun(dayIndex)` (Task 3; until then it can be a no-op).
- Build `dungeonName` by hashing `day.id` (FNV-1a) to pick from two lists of at least 20 original words each: adjectives × places.

- [ ] **Step 4: Run and confirm they pass**

Expected: PASS, and Task 1's tests still pass.

- [ ] **Step 5: Commit**

`git commit -am "Dungeons: days, picker and dungeon cards"`, after adding the test file.

---

### Task 3: Run screen and set logging

**Files:**
- Modify: `index.html`
- Test: `tests/run.test.js`

**Interfaces:**
- Consumes: from Task 2, `Day`, `PlanExercise` and `Session`.
- Produces:
  - `openRun(dayIndex)` and `closeRun()`. The run is a full-screen view inside `#tab-dungeons`. The tabs stay visible.
  - Ported from OLD, adapted to `state`: `lastSession(name)`, `bestSoFar`, `sessionPRs(name, sets) -> boolean[]`, `formatSets`, `overloadHint`, `suggestion`, `rowsFor`, `editableSets(dayIndex, exId)`, `updateSet`, `updateTime`, `toggleDone(dayIndex, exId, n)`, `addSetRow`, `removeSetRow`, `forType`, `hasData`.
  - `toggleLight(dayIndex)`, which flips `day.light`.
  - `abandonRun(dayIndex)`, which clears `day.session` after a confirm.
  - Each monster card has a "Plan" toggle that reveals OLD's planning fields: tracking type, effort, target sets, rep or time range, notes, swap, remove.

- [ ] **Step 1: Write the failing tests**

```js
test('tick fills last time and marks done; reps-only and time rows have no weight box', ...)
  // state with a log entry Bench Press 185×8×3 and Plank 45s; open run; tick empty set 1 → inputs 185 / 8;
  // Hanging Leg Raise row has 1 input; Plank row has min+sec inputs
test('Plan toggle hides planning fields by default and shows them on tap', ...)
test('Light day toggle persists on the day', ...)
test('session survives reload; Abandon run clears it after confirm', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

- Port OLD's exercise rendering into monster cards, with their game visuals added in Task 4.
- Keep the card of the set you just ticked in view after each render (`scrollIntoView({block:'nearest'})` only when it's off screen).

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "Run screen with set logging"`, after adding the test file.

---

### Task 4: Combat: health, damage, slay, crit and effects

**Files:**
- Modify: `index.html`
- Test: `tests/combat.test.js`

**Interfaces:**
- Consumes:
  - From Task 3: `rowsFor`, `forType`, `sessionPRs` and `lastSession`.
- Produces:
  - `setVolume(type, set) -> number`: weight × reps if weight > 0, else reps, else seconds. A set with no data gives 0.
  - `monsterHealth(ex, light) -> number`:
    - Normally it's the sum of `setVolume` over the first `ex.sets` sets of `lastSession(ex.name)`.
    - With no history, it's `ex.sets × base`, where base is: (repMax × weight) if the weight is set; repMax for the reps type or a weight exercise with no weight; timeMin for the time type.
    - `light` multiplies by 0.7.
    - The result is rounded up and never below 1.
  - `monsterState(day, ex) -> { health, damage, slain, crits: boolean[], boss }`:
    - Damage is the sum of `setVolume` over the ticked rows among the first `ex.sets` rows.
    - `slain` is `damage >= health`.
    - `crits` comes from `sessionPRs`.
    - `boss` is true for the last exercise of the day.
  - `monsterIdentity(ex) -> { family, name }`:
    - The family comes from the group: push → "Brute", pull → "Wraith", legs → "Golem", core → "Serpent", cardio → "Hound", custom → "Shade".
    - The name is an adjective picked deterministically from `ex.name` (FNV-1a), plus the family. Each family has at least 12 original adjectives.
  - `MONSTER_SVG[family]`: inline SVG markup, one per family.

- [ ] **Step 1: Write the failing tests**

```js
test('health = last session volume capped at target sets; light = 70%', async () => {
  // Bench Press, sets 3, last session 185×8, 185×8, 185×7, 135×10 →
  assert.equal(h, 185*8 + 185*8 + 185*7);           // 4th set ignored
  assert.equal(hLight, Math.ceil((185*23) * 0.7));
});
test('no history: reps-only and time exercises get health > 0', async () => {
  // Hanging Leg Raise sets 3 repMax 12 → 36; Plank sets 3 timeMin 30 → 90; Bench Press, no weight → 36
});
test('matching last time slays; extra sets add no damage; untick restores health', async () => {
  // tick 3 sets equal to last time → .monster.slain present and text 'SLAIN';
  // add a 4th set 500×20 with first set unticked → not slain (4th row beyond target deals no damage);
  // untick set 2 after slay → .monster.slain gone, health bar width > 0
});
test('PR set shows CRIT; boss is the last exercise', ...)
test('tick feedback: .dmg-float appears within 100ms and is removed within 600ms', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement the rules and the visuals**

Each monster card shows:
- the family SVG in its group colour, the monster name, and the exercise name underneath;
- a health bar (`.hp > i` width = remaining %), with the text `damage / health`;
- "Last: …" and the overload hint.

The boss card is bigger and has a gold frame.

On a tick:
- A `.dmg-float` span with the set's volume (or "CRIT 1,480") is added and removed on `animationend`.
- The bar animates over 250 ms.
- A crit adds `.shake` (300 ms).
- A slay stamps "SLAIN" (CSS transform).

Use CSS only and never wait on the animations. This keeps the speed rule from spec §8.

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "Combat: health, damage, slay, crit and effects"`, after adding the test file.

---

### Task 5: Clearing a dungeon: XP, levels, gold, stats and results

**Files:**
- Modify: `index.html`
- Test: `tests/progress.test.js`

**Interfaces:**
- Consumes: from Task 4, `monsterState` and `monsterIdentity`.
- Produces:
  - `Entry`:
    ```
    { id, date (ISO), day (user name), dungeon, light, imported: false,
      exercises: [{ name, type, category, sets: [{weight, reps, time, pr}], damage, health, slain, boss }],
      xp, gold, crits, loot: itemId[] }
    ```
    Pre-game workouts (imported) have `damage`/`health`/`slain` set to `null`.
  - `runRewards(day, mult = { xp: {strength:1, grip:1, vitality:1, endurance:1}, gold: 1 }, omen = null) -> { xp, gold, crits, slain, fullClear }`, using these rules:
    - +10 XP per ticked set and +25 per crit.
    - +30 per slain monster, or 45 for the boss.
    - +50 for the clear, plus another +50 if every monster is slain.
    - Gold: 5 per slain monster, plus 20 for the clear.
    - `mult` comes from gear: Task 6's `gearMultipliers(state)` has the same shape. Set XP uses its stat's multiplier; the other XP and all gold use `mult.gold`/the XP average as noted in Task 6. `omen` is applied in Task 7; ignore it until then.
  - `clearDungeon(dayIndex)`:
    - It refuses, with a banner, if no set is ticked.
    - Otherwise it builds the Entry, adds it to the front of `state.log`, adds its gold to `state.gold`, clears `day.session` and opens the results screen.
  - `levelFromXp(xp) -> { level, into, need }`: the XP needed for the next level is `100 + 50 × (level − 1)`, starting from level 1 with 0 XP.
  - `computeProgress(state) -> { xp, level, into, need, stats: {strength, grip, vitality, endurance}, workouts, sets, crits, streak, weekStart }`:
    - `xp` is the sum of `entry.xp` plus `state.bonusXp`.
    - Stats: +1 per logged set by group (push → strength, pull → grip, legs → vitality, core/cardio → endurance).
    - `streak` counts consecutive Monday–Sunday weeks (local time) with ≥ 3 entries, ending this week or last.
  - `weekStartOf(date) -> Date`: local Monday 00:00.
  - `deleteEntry(id)`: deletes after a confirm. XP, stats and streak recompute; gold, inventory and `bonusXp` are untouched.
  - The results screen (`#results`): monsters slain, crits, XP gained, the level-up line if the level went up, then the loot area (Task 6) and a "Return" button.
  - The hero strip on the Dungeons tab shows name, level, XP bar and gold.

- [ ] **Step 1: Write the failing tests**

```js
test('levelFromXp curve', async () => {
  // 0→{1,0,100}; 99→{1,99,100}; 100→{2,0,150}; 250→{3,0,200}; 449→{3,199,200}
});
test('rewards: 3 sets, 1 crit, 1 normal slay + boss slay, full clear', async () => {
  // fixture: two exercises with history, 2 ticked sets each (4 sets), one PR set, both slain, boss = second
  // assert xp === 4*10 + 25 + 30 + 45 + 50 + 50 (= 240) and gold === 5*2 + 20 (= 30), with mult all 1
});
test('clear dungeon writes the log entry, pays gold, shows results with level-up', ...)
test('deleting an entry lowers XP/level but keeps gold', ...)
test('streak counts weeks with 3+ workouts; week starts Monday local time', async () => {
  // entries at Sun 23:59 and Mon 00:01 land in different weeks (Review Focus 2)
});
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

Store `entry.xp` at clear time, so later changes to gear never change past XP.

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "Clearing dungeons: XP, levels, gold, stats and results"`, after adding the test file.

---

### Task 6: Loot and the Hero screen

**Files:**
- Modify: `index.html`
- Test: `tests/loot.test.js`

**Interfaces:**
- Consumes:
  - From Task 5: `runRewards` and `clearDungeon`, plus the results screen.
  - From Task 1: `rng`.
- Produces:
  - `Item = { id, slot, rarity: "common"|"magic"|"rare"|"legendary", name, bonuses: [{kind: "xp", stat} | {kind: "gold"}, pct], found (ISO) }`.
  - `lootRolls(rewards) -> number`: 1, plus 1 for a full clear, plus 1 if there were any crits (maximum 3).
  - `rollRarity(crits, act, forceMagic) -> rarity`:
    - Base weights: common 60, magic 28, rare 10, legendary 2.
    - Each crit moves 2 from common to rare, up to +10.
    - Each act completed (Task 7; use 0 until then) moves another 2 from common to rare.
    - `forceMagic` rerolls any common result as magic.
  - `makeItem(rarity) -> Item`: picks a slot at random and builds the name from original prefix, base-per-slot and suffix lists, each with at least 10 entries. It adds one bonus per tier above common: XP +3–8% for a random stat, or gold +5–10%.
  - `gearMultipliers(state) -> { xp: {strength, grip, vitality, endurance}, gold }`:
    - The XP bonus from all equipped items adds up to at most +25% in total.
    - Task 5's `runRewards` applies the per-stat XP multiplier to the set and crit XP of that stat's exercises, and the average of the four to the slay and clear XP; `gold` applies to all gold.
  - `addLoot(items) -> { kept: Item[], salvaged: Item[], goldGained }`: the inventory holds 40. Overflow is salvaged automatically (common 5, magic 15, rare 40, legendary 100 gold).
  - `equip(itemId)` and `salvage(itemId)`.
  - `buyChest()`: costs 150 gold and gives one item rolled with `forceMagic`. With less than 150 gold it refuses with a banner.
  - The results screen shows loot cards face down: tap one to flip it, or tap "Flip all". Each card's border uses its rarity colour.
  - `renderHero()` shows:
    - the archetype SVG portrait, name, title and level;
    - the four stats with bars;
    - seven gear slots;
    - the inventory grid, where tapping an item shows Equip and Salvage;
    - the Mystery Chest, and the Ledger (OLD's bodyweight log, ported).

- [ ] **Step 1: Write the failing tests**

```js
test('rarity distribution with seed matches weights within 2%', async () => {
  // setSeed(1); 20000 rolls of rollRarity(0,0,false) → common≈60, magic≈28, rare≈10, legendary≈2
});
test('crits shift weight to rare, capped at +10', ...)   // rollRarity(10,0) rare share ≈ 20%, not 30%
test('loot rolls: 1 + full clear + any crit, max 3', ...)
test('XP bonus from gear capped at 25%', ...)              // equip 7 items each +8% strength → multiplier 1.25
test('full inventory: loot auto-salvaged to gold and named on results screen', ...)  // Review Focus 4
test('equip, salvage and Mystery Chest (refuses below 150 gold)', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

In `clearDungeon`, call `lootRolls`, then `rollRarity` and `makeItem` for each roll, then `addLoot`. Store the item ids in `entry.loot`.

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "Loot and Hero screen"`, after adding the test file.

---

### Task 7: Quests: bounties, omens and campaign

**Files:**
- Modify: `index.html`
- Test: `tests/quests.test.js`

**Interfaces:**
- Consumes:
  - From Task 5: `computeProgress`, `weekStartOf` and `Entry`.
  - From Task 6: `rollRarity`, `makeItem` and `addLoot`.
  - `rng`.
- Produces:
  - `Bounty = { id, kind, group?, target, progress, done, paid, rerolled }`. The kinds are:
    - `"dungeons"` (always present; target 3, lowered by the miss rule below; bonus pay-out at one more than the target);
    - `"slay"` with a group;
    - `"crit"` with a group;
    - `"hold"` (total seconds in time exercises);
    - `"sets"`.
  - `ensureWeek(now)`: if `weekStartOf(now)` differs from `state.quests.weekStart`, it rolls three new bounties.
    - The first is always `dungeons`. The other two are drawn from kinds that fit the plan: group kinds only for groups in the plan, and `hold` only if the plan has a time exercise.
    - If the previous week's dungeons bounty wasn't done, `missedDungeonWeeks` goes up, otherwise it resets to 0. When it reaches 2, the target drops by 1 (never below 2) until it's met again.
    - It's called at start-up, when a run opens, and on `visibilitychange`.
  - `bountyProgress(bounty, entriesThisWeek) -> number`.
  - `payBounties()`: runs after each clear. For each newly done bounty it adds 100–200 XP to `state.bonusXp` (dungeons 150, others 100, the dungeons bonus at 4 gives +100) and 30 gold, then rolls one item with `forceMagic` into `addLoot`. It sets `paid`. Rewards are queued to the results screen.
  - `rerollBounty(id)`: costs 50 gold, once per bounty, and not for the dungeons bounty.
  - `OMENS`: at least 6 original omens, each `{ id, name, text, effect }`. Each effect is a pure function that adds bonus XP or gold to `runRewards`. Examples: Blood Moon (+50% XP on the last set of each exercise), Weakness (boss health ×0.5), Swift (+2 gold per rest started within 10 s), Greed (+50% gold).
  - `omenFor(day, dateStr) -> Omen`: deterministic from `day.id` and the date.
  - `CAMPAIGN`, five acts, each `{ name, boss, goal: (progress) => [have, need] }`:
    1. The Sunken Barrow: 8 workouts.
    2. The Weeping Halls: 150 sets.
    3. The Ember Forge: 10 crits.
    4. The Hollow Spire: streak ≥ 4.
    5. The Throne Below: 60 workouts and 25 crits, measured by the smaller of the two fractions.
  - `campaignState(progress) -> { act (0-based), torment, have, need, done }`: Torment rank *n* doubles every goal *n* times after act 5.
  - Act colours: `document.body.dataset.act = act + 1`. Each act sets a different CSS tint on the background vignette and frames, from the palette.
  - `renderQuests()`: bounty cards with progress bars and reroll, today's omen for each day, the campaign with the boss health bar (need − have) / need, and the streak.
  - The mid-run banner: after a tick that changes a bounty's progress, `toast("Bounty 2/3 · Slay leg monsters")`.

- [ ] **Step 1: Write the failing tests**

```js
test('new week rolls 3 bounties, first is dungeons, group kinds fit the plan', ...)
test('week resets at local Monday 00:00 even with the app left open', async () => {
  // page.clock.install at Sun 23:58, open app, runFor 3 min, dispatch visibilitychange → new weekStart (Review Focus 2)
});
test('dungeons target drops to 2 after two missed weeks and comes back after a met week', ...)
test('bounty pays once: bonusXp, gold and a magic+ item; reroll costs 50 and only once', ...)
test('omen is the same all day for a day and changes the next day', ...)
test('campaign: act advances at 8 workouts and body[data-act] changes; torment doubles goals after act 5', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

Wire the omen effects into `runRewards`, which in Task 5 gets an `omen` argument defaulting to none, and the acts completed into `rollRarity`.

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "Quests: bounties, omens and campaign"`, after adding the test file.

---

### Task 8: First run: hero creation and history import

**Files:**
- Modify: `index.html`
- Test: `tests/import.test.js`

**Interfaces:**
- Consumes:
  - From Task 2: `cleanPlan`.
  - From Task 5: `Entry`.
  - From Task 6: `makeItem` and `addLoot`.
  - From Task 7: `ensureWeek`.
- Produces:
  - `ARCHETYPES = { warden, reaver, hexblade }`, each `{ title, svg }`.
  - `createHero(name, archetype)`: sets `state.hero` and grants one starter common weapon.
  - The first-run screen (shown while `state.hero` is null) has a name input, the three archetype cards and "Begin". When old-app keys are found on this site, it also offers "Bring your training history?" with a yes/no choice.
  - `readOldApp() -> { plan, log, bodyweight } | null`: reads `workoutPlan`, `workoutLog` and `workoutBodyweight` through the ported OLD clean functions.
  - `syncFromOldApp() -> { added: number }`:
    - It turns old log entries into `Entry` objects with `imported: true`, `damage`/`health`/`slain` set to null, `xp` = 10 per set + 25 per PR + 50, `gold` 0 and `loot` [].
    - It skips entries whose `date|day` key is already in `settings.importedKeys`, and records the keys it adds.
    - On first import only, it also copies the plan (keeping old `session` objects as runs in progress) and the bodyweight log.
    - It's offered again under Settings as "Sync from the old app".
  - Import file: `importFile(json)` accepts this game's export, an OLD 2.x export (`{plan, log, bodyweight}`) and an OLD 1.0 array, all through the clean functions.

- [ ] **Step 1: Write the failing tests**

```js
test('first run creates the hero and grants a starter weapon', ...)
test('old-app history imports: level reflects past sets and PRs; plan and bodyweight copied', ...)
test('sync again adds only new old-app workouts', ...)
test('old-app session in progress comes across as a run in progress; broken old data is skipped', ...) // Review Focus 5
test('imports a 1.0 array file and a 2.x object file', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

The tests seed old keys with `page.addInitScript` before load.

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "First run: hero creation and history import"`, after adding the test file.

---

### Task 9: Recovery bar, Chronicle and Settings

**Files:**
- Modify: `index.html`, `README.md`
- Test: `tests/chronicle.test.js`

**Interfaces:**
- Consumes: from Task 5, `deleteEntry` and `computeProgress`; from Task 8, `importFile` and `syncFromOldApp`.
- Produces:
  - The recovery bar, ported from OLD's timer: `startTimer`, `togglePause`, `resetTimer`, with presets 30/60/90/120.
    - It sits above the tabs and must be no taller than 46 px.
    - It shows a draining "recovery" fill.
    - When time is up it turns ember and vibrates.
    - An "auto" toggle (`settings.autoRecovery`, default true) makes `toggleDone` start `settings.lastPreset` when a set is ticked done.
    - Tapping a preset sets `lastPreset`.
  - `renderChronicle()`:
    - Entries come newest first in `<details>`. Each shows the dungeon name and day, the date, the XP gained, crit stamps and loot names. Imported entries are tagged "Before the game".
    - Each entry has a delete button that calls `deleteEntry`.
  - Settings, at the bottom of the Chronicle tab:
    - the backup reminder (ported from OLD: 7 days, with snooze);
    - Export (`workout-rpg-YYYY-MM-DD.json`) and Import, using `importFile`;
    - Sync from the old app;
    - Reset everything, behind two confirms.

- [ ] **Step 1: Write the failing tests**

```js
test('auto-recovery starts lastPreset on tick and can be turned off', ...)
test('recovery bar is one row and ≤ 46px on iPhone SE', ...)
test('timer stays right after the phone sleeps (clock jump)', ...)   // as OLD's test
test('chronicle lists runs with crits and loot; delete recomputes level', ...)
test('export → reset → import round-trips the whole state', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

Update `README.md` with how to play.

- [ ] **Step 4: Run and confirm they pass, then commit**

`git commit -am "Recovery bar, Chronicle and Settings"`, after adding the test file.

---

### Task 10: Gym-speed and layout check

**Files:**
- Test: `tests/speed.test.js`
- Modify: `index.html`, only for fixes the tests find

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Write the tests**

```js
test('logging a 3-exercise workout takes ≤ 1 tap per set plus Clear', ...)
  // scripted: open run, tick 9 empty sets (auto-fill), Clear → results; count clicks = 9 + 2 (enter + clear) + taps to open cards (≤3)
test('no modal or overlay appears during a run (level-up and bounty only as banner)', ...)
test('no sideways scroll at 320, 390, 430 px; all buttons ≥ 44px tall except chips and the recovery bar', ...)
test('page is interactive in < 1s with 200 log entries (performance.now at DOMContentLoaded → first render)', ...)
test('no emoji characters in the rendered UI text', ...) // regex \p{Extended_Pictographic}
```

- [ ] **Step 2: Run them and fix any failures in `index.html`**

Run `node --test tests/`. Expected: all tests across all files PASS.

- [ ] **Step 3: Take screenshots for the user**

Using Playwright, take an iPhone 13 screenshot of each tab, the run screen mid-fight and the results screen with loot. Save them to the scratchpad, not the repo.

- [ ] **Step 4: Commit**

`git commit -am "Gym-speed and layout checks"`, after adding the test file.
