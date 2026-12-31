# Weekly Splits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the user's 3-day split into Workout RPG and generate each day's exercises weekly. The main lift stays fixed, the other slots rotate, free weights come first, and the app tracks the next day.

**Architecture:** Add one new section, "splits", to the script in `index.html`, holding the slot data and pure generator functions that take state and return values. Generated workouts are written into one ordinary `Day` per split day, so combat, history, loot and quests all work as they already do. A Splits card on the Dungeons tab drives it.

**Tech Stack:** As before: one `index.html`, plain JS, Playwright tests run with `node --test tests/*.test.js`, using `openApp` from `tests/helpers.js`.

**Spec:** `docs/superpowers/specs/2026-12-28-weekly-splits-design.md`. The game's main spec is `docs/superpowers/specs/2026-12-28-workoutrpg-design.md`.

## Global Constraints

- Everything stays in `index.html`: no build step, no libraries. The dark-fantasy palette, the no-emoji rule and the ≥ 44 px tap targets from `CLAUDE.md` all apply.
- `APP_VERSION` becomes `"1.1"`, and the footer shows `Workout RPG - Version 1.1`.
- Every exercise name used in a pool must exist in `LIBRARY`. Its tracking type comes from `defaultType(name)`, except that cardio slots are always `time`.
- All randomness goes through a seeded generator derived from `(weekStart, day, rerolls)`. `rng()` must not be used for this, so that picks are reproducible.
- Generating or rerolling never touches a day that has a run in progress (`day.session` with any ticked set). It's refused with a banner.
- Old saves without `splits` load with defaults.

## Review Focus

1. **A week boundary in local time:** generating on Sunday 23:59 and again on Monday 00:01 gives different picks. Tested in Task 1.
2. **A split dungeon the user edited or deleted:** if the user removed it, Start recreates it; if they added exercises by hand, regenerating replaces only that day's exercises. Tested in Task 2.
3. **A run in progress:** Reroll or Start on a different day never wipes ticked sets. Tested in Task 2.
4. **Pool exhaustion:** when every free option is used or excluded, the slot falls back to a machine, never `undefined`. Tested in Task 1.
5. **Swap inside a split day:** swapping an exercise in a generated day keeps working, and the next week's generation replaces it again. Tested in Task 2.

---

### Task 1: Split data and generator

**Files:**
- Modify: `index.html` (new "splits" section after "quests"; `cleanState`)
- Test: `tests/splits.test.js`

**Interfaces:**
- Produces:
  - `SPLITS`: an array of three `{ day: 1|2|3, name, slots: Slot[] }`, with these names:
    - "Day 1 · Push + Core"
    - "Day 2 · Pull + Core"
    - "Day 3 · Legs + Core"
  - `Slot = { id, label, sets, repMin, repMax, timeMin?, timeMax?, note?, fixed?: name, free: string[], machine: string[], forceTime?: true }`.
  - The pools, verbatim, with `free` listed first and `machine` after it:

    **Day 1**
    - `main`, fixed **Bench Press**, 3 sets × 6–10 reps, note "Rest 2 min".
    - `shoulders`, 3 × 8–10:
      - free: Overhead Press, Dumbbell Shoulder Press, Arnold Press, Push Press, Seated Barbell Press
      - machine: Machine Shoulder Press
    - `chest2`, 3 × 8–12:
      - free: Incline Dumbbell Press, Incline Bench Press, Dumbbell Press, Decline Dumbbell Press, Landmine Press, Push-Ups
      - machine: Machine Chest Press, Smith Machine Bench Press
    - `delts`, 3 × 12–15:
      - free: Lateral Raise, Upright Row, Front Raise, Plate Front Raise
      - machine: Cable Lateral Raise, Machine Lateral Raise
    - `triceps`, 3 × 10–15:
      - free: Skull Crushers, Dumbbell Skull Crushers, Overhead Tricep Extension, Close-Grip Bench Press, Kickbacks, Diamond Push-Ups, Dips (Triceps), JM Press
      - machine: Tricep Pushdown, Rope Pushdown, Cable Overhead Extension

    **Day 2**
    - `main`, fixed **Barbell Row**, 3 × 6–10, note "Rest 2 min".
    - `vertical`, 3 × 8–12:
      - free: Pull-Ups, Chin-Ups, Neutral-Grip Pull-Ups
      - machine: Lat Pulldown, Close-Grip Lat Pulldown, Assisted Pull-Ups
    - `row2`, 3 × 10–12:
      - free: Dumbbell Row, Chest-Supported Row, Meadows Row, T-Bar Row, Inverted Row, Pendlay Row
      - machine: Seated Cable Row, Machine Row
    - `rear`, 3 × 12–15:
      - free: Reverse Fly, Dumbbell Shrugs, Barbell Shrugs, Farmer's Carry
      - machine: Face Pulls, Reverse Pec Deck, Cable Rear Delt Fly
    - `biceps`, 3 × 10–12:
      - free: Barbell Curl, EZ-Bar Curl, Dumbbell Curl, Alternating Dumbbell Curl, Hammer Curl, Incline Dumbbell Curl, Concentration Curl, Spider Curl, Reverse Curl, Preacher Curl
      - machine: Cable Curl, Bayesian Cable Curl

    **Day 3**
    - `main`, fixed **Squat**, 3 × 6–10, note "Rest 2 min".
    - `hinge`, 3 × 8–10:
      - free: Romanian Deadlift, Stiff-Leg Deadlift, Single-Leg Romanian Deadlift, Sumo Deadlift, Good Mornings
      - machine: none
    - `single`, 2 × 10–12, note "Reps per leg":
      - free: Walking Lunges, Reverse Lunges, Lunges, Bulgarian Split Squat, Step-Ups, Goblet Squat
      - machine: Leg Press, Hack Squat
    - `posterior`, 3 × 10–12:
      - free: Hip Thrust, Glute Bridge, Nordic Curl, Kettlebell Swing
      - machine: Lying Leg Curl, Seated Leg Curl, Cable Pull-Through
    - `calves`, 3 × 12–15:
      - free: Standing Calf Raise, Single-Leg Calf Raise, Tibialis Raise
      - machine: Seated Calf Raise, Leg Press Calf Raise

    **Every day**
    - `core`, 2 sets: 10–15 reps for reps-type exercises, 30–60 s for timed holds.
      - Day 1 free: Plank, Side Plank, Hollow Body Hold, Dead Bug, Russian Twist
      - Day 2 free: Hanging Leg Raise, Hanging Knee Raise, Lying Leg Raise, V-Ups, Sit-Ups, Bicycle Crunch, Ab Wheel
      - Day 3 free: Dead Bug, Bird Dog, Side Plank, Plank, Hollow Body Hold, Mountain Climbers, Copenhagen Plank
      - Day 2 machine: Cable Crunch, Pallof Press, Cable Woodchopper. Days 1 and 3 have no machine options.
    - `cardio`, 1 set, `forceTime`, 600–720 s:
      - free: Jump Rope, Battle Ropes, Burpees
      - machine: Incline Walk, Rowing Machine, Stationary Bike, Stair Climber, Elliptical
      - Jump Rope, Battle Ropes and Burpees get the note "Intervals: 40 s on, 20 s off".
  - `splitRng(weekStart, day, rerolls) -> () => number`: mulberry32 seeded from FNV-1a of `` `${weekStart}|${day}|${rerolls}` ``.
  - `pickSplit(day, weekStart, rerolls, avoid = {}) -> { [slotId]: name }`:
    - Fixed slots get their `fixed` name.
    - Other slots are filled in order. Each picks at random from the `free` names not already picked today and not in `avoid[slotId]`. If none are left, it picks from `machine` under the same exclusions. If those are exhausted too, it drops the `avoid` rule (free first, then machine). It never returns `undefined`.
    - `avoid[slotId]` is a list of names: last week's pick for that slot, plus the current pick when rerolling.
  - `splitExercises(day, picks) -> PlanExercise[]`: one exercise per slot, built with `cleanPlanExercise` from the slot's sets, rep range or time range, note and type. Cardio slots are always `time`.
  - State: `state.splits = { next: 1, days: { [day]: { weekStart, rerolls, picks } }, lastWeek: { [day]: picks } }`, via `cleanSplits(raw)`, which `cleanState` calls. A day's entry is `null` until it's generated.
  - `ensureSplitDay(day, now = new Date()) -> picks`:
    - If `days[day].weekStart` is this week (`localDay(weekStartOf(now))`), it returns the stored picks.
    - Otherwise it moves the old picks to `lastWeek[day]`, picks with `rerolls = 0` while avoiding last week's picks per slot, stores them and returns them.
  - `rerollSplitDay(day) -> picks`: increments `rerolls` and picks again, avoiding the current picks per slot.

- [ ] **Step 1: Write the failing tests**

```js
test('every pool name exists in LIBRARY; slots per day are 7; main lifts fixed', ...)
test('same week + day + rerolls gives the same picks; a different week gives different rotating picks', ...)
test('no exercise repeats within a day', ...) // run 50 weeks for each day
test('free first: over 50 weeks no machine is picked while a free option is left', ...)
test('avoid last week: a slot with ≥2 free options never repeats last week\'s pick', ...)
test('exhausted pool falls back to machine, then to ignoring avoid — never undefined', ...) // call pickSplit with avoid covering every free name
test('cardio slot is time type 600–720 s; interval note on jump rope/battle ropes/burpees', ...)
test('week rolls at local Monday 00:00 (Sunday 23:59 vs Monday 00:01)', ...) // timezoneId pinned
test('old save without splits loads with defaults', ...)
```

- [ ] **Step 2: Run and confirm they fail**

Run `node --test tests/splits.test.js`. Expected: FAIL.

- [ ] **Step 3: Implement the section and `cleanSplits`, then wire `cleanSplits` into `cleanState`**

- [ ] **Step 4: Run and confirm they pass**

Run `node --test tests/*.test.js`. Expected: all pass.

- [ ] **Step 5: Commit**

`git add index.html tests/splits.test.js && git commit -m "Weekly splits: slot pools and generator"`

---

### Task 2: Splits card, next day, reroll and version 1.1

**Files:**
- Modify: `index.html`, `README.md`, `CLAUDE.md`
- Test: `tests/splits-ui.test.js`

**Interfaces:**
- Consumes: from Task 1, `SPLITS`, `ensureSplitDay`, `rerollSplitDay`, `splitExercises` and `state.splits`; from the game, `openRun(dayIndex)`, `clearDungeon`, `save`, `render`/`renderDungeons` and `toast`.
- Produces:
  - Plan days gain an optional `split: 1|2|3`, kept by `cleanPlan`. There's at most one day per split number.
  - `splitDayIndex(day) -> number`: the index of the plan day with that split number. If there isn't one, it creates a day with the split's name, placed after the other split days or at the end, and returns its index.
  - `applySplit(day) -> boolean`:
    - If that plan day has a session with any ticked set, it refuses: `toast("Finish or abandon Day N first.")` and returns false.
    - Otherwise it sets the day's `exercises` from `splitExercises(day, ensureSplitDay(day))`, clears `session` and `light`, saves and returns true.
    - It's skipped when the day's exercise names already equal this week's picks in slot order, so the day isn't rebuilt needlessly.
  - `startSplit(day)`: calls `applySplit`, then `openRun(splitDayIndex(day))` if `applySplit` didn't refuse.
  - `rerollSplit(day)`: refuses on a run in progress, like `applySplit`. Otherwise it calls `rerollSplitDay`, re-applies and re-renders.
  - `clearDungeon` change: when the cleared day has `split: n`, set `state.splits.next = n % 3 + 1`.
  - The Splits card sits on the Dungeons tab between the bounty strip and the dungeon list. It shows:
    - "Next up: Day N · Name" with a **Start** button;
    - three buttons, "Day 1", "Day 2" and "Day 3", that call `startSplit`;
    - a **Reroll** button for the next day;
    - the next day's rotating picks as a short list, so you can see it before starting.
  - Each split dungeon card also shows a small "Split · Week of <date>" label.
  - `APP_VERSION = "1.1"`. README.md gets a short "Weekly splits" section. CLAUDE.md gets a line saying split pools live in `SPLITS`, put free weights first, and must use `LIBRARY` names.

- [ ] **Step 1: Write the failing tests**

```js
test('Splits card shows Next up: Day 1 on a fresh save; Start creates the Day 1 dungeon with 7 monsters and opens the run', ...)
test('clearing Day 1 makes Next up Day 2; clearing Day 3 wraps to Day 1', ...)
test('Day 2 / Day 3 buttons generate and open that day without changing next', ...)
test('same week: Start twice gives the same exercises; next week (clock) gives different rotating ones, main lift unchanged', ...)
test('Reroll changes rotating picks, keeps the main lift, and is refused with a banner while a set is ticked', ...)
test('a deleted split dungeon is recreated by Start; other dungeons untouched', ...)
test('swap inside a split day works; next week regenerates it', ...)
test('history carries over: Last shows the previous Bench Press session on Day 1', ...)
test('footer reads Workout RPG - Version 1.1; no sideways scroll at 320px; buttons ≥44px', ...)
```

- [ ] **Step 2: Run and confirm they fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run and confirm they pass**

Run the full suite: `node --test tests/*.test.js`. Update any existing test that asserts version 1.0 so it expects 1.1.

- [ ] **Step 5: Commit**

`git add index.html README.md CLAUDE.md tests && git commit -m "Weekly splits: Splits card, next day, reroll; version 1.1"`
