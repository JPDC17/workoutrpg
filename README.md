# workoutrpg

A dark-fantasy dungeon game that tracks real workouts: each training day is a dungeon, each exercise a monster,
and every ticked set is a hit. It is one self-contained `index.html` (no build step), made for phones and served with
GitHub Pages. Data stays in your browser.

## How to play

1. Name your hero and pick a look. If the old workout app was used on this site, you can bring your history along.
2. On **Dungeons**, add a training day and tap **+ Add monster** to fill it with exercises.
   Each dungeon card previews its workout (every exercise with its sets × reps) and an estimate of how long it takes;
   tap an exercise there to see what you lifted last time. The hero card shows this week's cleared dungeons as pips.
3. **Enter dungeon**, open a monster and tick (&#10003;) each set you do. An empty tick fills in last time's numbers.
   Match last session's total to slay the monster; a personal record is a critical hit. Use **Light day** for deloads.
4. The bar above the tabs is your rest timer. Tap a time to start it; with **auto** on, every tick starts the last one.
   Tap the clock to pause or resume.
5. **Clear dungeon** to finish: XP, gold and loot.
6. **Quests** holds the weekly bounties, daily omens and the campaign (train 3 or more times a week to build a streak).
   **Hero** has your level, gear and bodyweight ledger.
7. **Chronicle** charts your heaviest set per session for each weighted lift and lists past workouts. Under **Settings** there you can export a backup (do this now and then: your data
   lives only in this browser), import a backup or an old-app file, sync from the old app, or reset everything.

## Weekly splits

The **Splits** card on **Dungeons** builds a 3-day split: Push + Core, Pull + Core and Legs + Core, each
ending in cardio. The main lift stays the same (Bench Press, Barbell Row, Squat) and the other exercises change
every week, free weights and bodyweight first. **Start** opens the next day, **Day 1/2/3** opens any of them, and
**Reroll** redraws the next day's rotating exercises. What you change in a split dungeon (swapped, removed or added
exercises, their order, sets, reps and weights) stays for the week; a new week or **Reroll** fills it afresh. A day with ticked sets is never refilled: **Start** resumes it, and Reroll waits until you clear or
abandon it.

## Tests

Browser tests use Node's built-in runner and Playwright:

```
node --test tests/*.test.js
```
