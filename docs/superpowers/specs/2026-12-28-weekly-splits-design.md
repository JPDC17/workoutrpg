# Weekly splits: design

Date: 2026-12-28 · Status: approved by the user in conversation

## Intent

Build the user's 3-day split into Workout RPG and have the app generate each day's exercises, so every week is a
little different while the user can still track progress. The app knows which day is next, and the user can also
choose Day 1, 2 or 3 directly.

## Decisions (the user's)

- The three split days are the ones from the conversation: Day 1 · Push + Core, Day 2 · Pull + Core, Day 3 · Legs + Core.
  Each ends with core and 10–12 minutes of cardio and fits in about an hour.
- Exercises are generated from pools, varying week to week.
- **Each day's main lift stays fixed**: Day 1 Bench Press, Day 2 Barbell Row, Day 3 Squat. The other slots rotate.
- Free weights, dumbbells, kettlebells and bodyweight first; machines and cables only when no free option is left.
- The app tracks the next day (Day 1 → 2 → 3 → 1). The user can also generate any of the three days.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Main lift fixed, accessories rotate | Progress, PRs and "beat last time" stay meaningful on the key lifts; plenty of variety elsewhere |
| B | Everything rotates | Most variety, but most monsters would have no history, so few PRs and slower progress tracking |

## Design

### Slots and pools

Each split day is an ordered list of **slots**. A slot has a label, sets, a rep range (or a time range), an optional
note, and two pools of library exercise names: `free` (free weights, dumbbells, kettlebells, bodyweight) and
`machine` (machines and cables), used only when every free option is ruled out.

| Day | Slots (sets × target) |
|---|---|
| 1 Push + Core | **Bench Press (fixed)** 3×6–10 · shoulder press 3×8–10 · chest accessory 3×8–12 · side delts 3×12–15 · triceps 3×10–15 · core 2 sets · cardio 1×10–12 min |
| 2 Pull + Core | **Barbell Row (fixed)** 3×6–10 · vertical pull 3×8–12 · row accessory 3×10–12 · rear delts / traps 3×12–15 · biceps 3×10–12 · core 2 sets · cardio 1×10–12 min |
| 3 Legs + Core | **Squat (fixed)** 3×6–10 · hinge 3×8–10 · single leg 2×10–12 · hamstrings / glutes 3×10–12 · calves 3×12–15 · core 2 sets · cardio 1×10–12 min |

Core slots use 10–15 reps for reps-type exercises and 30–60 s for timed holds. Cardio slots are always timed, at
10–12 minutes, with "Intervals: 40 s on, 20 s off" noted for jump rope, battle ropes and burpees.

### Generating a day

- Picks are deterministic for a week: seeded from the week start, the day number and a reroll count, so opening a day
  twice in a week gives the same workout, and it changes the next week.
- A slot never repeats an exercise already picked for another slot of the same day, and avoids the exercise that slot
  had last week when another option exists. Machines are used only when every free option is excluded.
- **Reroll** redraws the day's rotating slots (main lift unchanged), avoiding the current picks where possible.
- Generating fills the split day's dungeon: one `Day` in the plan per split day (marked with its split number), so the
  other dungeons are untouched. Generating or rerolling is refused while that day has a run in progress.

### Which day is next

- After a split day is cleared, "next" becomes the following day (3 wraps to 1). It starts at Day 1.
- A **Splits** card on the Dungeons tab shows "Next up: Day N · …" with a Start button (generates if needed and opens
  the run), the three days to pick from, and Reroll.

### Data

- New `state.splits`: `{ next, weekStart, days: { 1|2|3: { weekStart, rerolls, picks: {slotId: name} } }, lastWeek: {…} }`,
  cleaned like the rest of state; old saves load with defaults.
- History, PRs and loot work as for any dungeon (they follow exercise names).

### Other

- Version goes to **1.1** (first change after the initial build).
- Tests cover: fixed main lift, determinism within a week, change across weeks, no repeats within a day, avoiding last
  week's pick, machine fallback only when free options run out, reroll, next-day rotation, the Splits card, refusing
  to regenerate during a run, and loading old saves.
