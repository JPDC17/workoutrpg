# Workout RPG: design

Date: 2026-12-28 · Status: draft for approval

## 1. Intent

Turn the existing workout tracker (repo `JPDC17/workout`, file `index.html`, Version 2.2) into a dark-fantasy
action-RPG-style game in the spirit of Diablo-like games: dungeons, monsters, loot drops, levelling and quests,
driven entirely by real workouts. The point is motivation: training should feel like progress in a game you want to
come back to 3–4 days a week.

The game must stay **fast enough to log sets in the gym, between lifts**. Logging speed beats spectacle every time.

The game is **original**: its own names, monsters, items and art. Nothing copied from Diablo or any other game
(no names, characters, art, music, UI or lore).

## 2. Goals, non-goals, anti-goals

**Goals**
- Logging a set takes the same one or two taps as the old app (tick ✓, empty tick fills last time's numbers).
- Every tick gives instant game feedback (damage, monster health) without blocking the next tap.
- Real progress maps to game progress: beating last session kills the monster, a PR is a critical hit, consistency
  advances the campaign.
- Quests nudge the user toward 3–4 workouts a week.
- Existing workout history carries over, so the hero starts at a level that reflects past training.

**Non-goals (for this version)**
- An animated fight scene or game engine (option B/C, see §4). May come later.
- Multiplayer, accounts, servers, cloud sync, notifications, sound.
- Real-time combat or anything that needs attention mid-set.

**Anti-goals (would make it a failure even if it works)**
- Logging gets slower or needs more taps than the old app.
- Pop-ups, animations or level-up screens that interrupt a workout in progress.
- Punishing missed days harshly (losing gear, levels or long streaks for one bad week).
- Rewards that push unsafe training (e.g. bounties for maxing out, or "lift heavier" pressure that ignores the plan).
- Pay-to-win, grind-for-grind's-sake, or anything that needs the internet to work.

## 3. Constraints

- One self-contained `index.html` (plain HTML/CSS/JS, no build step, no frameworks), hosted on GitHub Pages from the
  `JPDC17/workoutrpg` repository. Works offline; Google Fonts are optional with system fallbacks.
- Phone first (portrait, one hand, 320–430 px wide), also usable on desktop.
- Data lives in the browser (localStorage) with export/import to a `.json` file for backups.
- The user does not want to type to add exercises: adding is by tapping (search is optional only).
- Versioning: the app shows its version in the footer; it starts at **1.0** and goes up by 0.1 with every change
  (same rule as the old app; the starting number is my call).

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | One page reusing the workout app's code; the fight is shown with fast CSS effects (health bars, floating damage numbers, crit shake, loot cards flipping) and simple hand-made SVG icons | Fastest and lightest; keeps one-tap logging; looks more like a slick card game than an animated action game |
| B | A plus a small animated canvas fight scene at the top (hero swings at the monster on each tick) | Much more game feel, roughly double the work, more battery, can pull attention mid-set |
| C | A game engine (e.g. Phaser) with sprites, particles and sound | Most game-like; build tooling, bigger download, hardest to keep one-tap fast; overkill |

The user picked **A**. B's scene can be added later.

## 5. What carries over from the workout app (Version 2.2)

Reuse the code and behaviour of `JPDC17/workout/index.html` (a frozen copy is in that repo at `backup/v2.2/`):

- Exercise library (154 exercises, grouped Push / Pull / Legs / Core / Cardio by body part), `TIME_EXERCISES` /
  `REPS_EXERCISES` and the three tracking types (`weight` = weight × reps, `reps` = reps only, `time` = seconds).
- Days with exercises, target sets, rep/time ranges and effort (RIR/RPE) picked from lists; drag to reorder; copy,
  rename, delete, collapse.
- Per-set logging with ✓, "empty tick fills last time's numbers", `lastSession`, `suggestion`, PR detection
  (`sessionPRs`: best estimated 1RM, most reps, longest time), progressive-overload hint, Finish workout.
- Exercise picker: Recent tab, group chips, optional search, tap again to undo, no accidental duplicates, Swap with
  alternatives from the same muscle group.
- Rest timer that survives the phone locking, bodyweight log, backup reminder, export/import, and the `clean*`
  pattern (everything loaded or imported is validated and cleaned first).

The old app's colours, layout and wording are replaced by the game's.

## 6. The game

### 6.1 Words used in the game (what each real thing becomes)

| Real thing | In the game |
|---|---|
| Training day | **Dungeon** (gets a generated name, e.g. "The Ashen Crypt"; the user's own day name stays visible) |
| Exercise in a day | **Monster** (the last exercise of the day is the dungeon's **boss**) |
| Ticking a set | A **hit**, with floating damage |
| Beating last session's total for an exercise | **Slaying** the monster |
| PR set | **Critical hit** |
| Finish workout | **Clearing** the dungeon → loot |
| Rest timer | **Recovery** bar |
| Workout log | **Chronicle** |
| Bodyweight log | **Ledger** (on the Hero screen) |

### 6.2 Monsters and damage

- **Volume of a set** in the exercise's own unit: weight × reps if weight > 0, else reps, else seconds (time type).
- **Monster health** = total volume of that exercise's last logged session, counting at most its first *target
  sets* sets. With no history: target sets × (top of rep range, or bottom of time range) × planned weight if any.
- Each ticked set deals its volume as damage. Only the first *target sets* ticked sets deal damage; extra sets still
  earn set XP and stats but no damage, so adding sets can't buy a slay (my call). When damage dealt ≥ health the
  monster is **slain**: matching last time counts (my call), overkill is shown. Unticking takes the damage back.
- **Light day**: a per-run toggle on the dungeon screen for deloads and easy days. It sets every monster's health to
  70% of normal, so following an easier plan still slays; crits still count (my call).
- If the workout is finished with the monster still alive it **flees, wounded**: still counts sets and XP, just no
  slay bonus. Never a penalty.
- A PR set is a **critical hit**: same damage, but shown as CRIT with a short shake and extra XP.
- Monster look: each muscle group is a monster family with its own SVG silhouette and colour
  (Push = Brutes, Pull = Wraiths, Legs = Golems, Core = Serpents, Cardio = Hounds). The name is an adjective + family,
  picked deterministically from the exercise name (e.g. "Bench Press · Ashen Brute"), so it stays the same every time.
- The boss gets a bigger card and 1.5× slay XP.

### 6.3 XP, levels, gold and stats

- XP: **10 per set**, **+25 per crit**, **+30 per slain monster** (×1.5 for the boss), **+50 per cleared dungeon**,
  **+50 full-clear bonus** (every monster slain). Quest rewards on top.
- Level curve: XP needed for the next level = 100 + 50 × (current level − 1). No level cap.
- Gold: 5 per slain monster, 20 per cleared dungeon, plus quest rewards. Spent on rerolling a bounty (50) and the
  Mystery Chest (150, one random item, magic or better).
- Four stats, +1 point for every ticked set in that group: **Strength** (Push), **Grip** (Pull), **Vitality** (Legs),
  **Endurance** (Core and Cardio). Shown on the Hero screen as numbers with a small bar. Stats are a picture of how the
  user trains, not a mechanic that changes damage.

### 6.4 Loot

- On clearing a dungeon: 1 roll, +1 for a full clear, +1 if any crit happened (max 3). Each completed bounty gives one
  guaranteed magic-or-better item.
- Rarity chances per roll: common 60%, magic 28%, rare 10%, legendary 2%. Each crit in the run moves 2 points from
  common to rare (capped at +10).
- Item = slot (weapon, helm, chest, gloves, boots, amulet, ring) + generated name from original prefix / base /
  suffix lists (e.g. "Grim Iron Gauntlets of the Mule") + one bonus per rarity tier above common:
  +X% XP from one stat's sets, +X% gold. Total XP bonus from all equipped gear is capped at +25%.
- One item per slot can be equipped. The inventory holds 40; extras can be **salvaged** for gold (common 5, magic 15,
  rare 40, legendary 100). Gear is never lost otherwise.
- Loot is revealed after Finish as cards that flip over (tap to flip, or "flip all"), then a summary. Nothing during
  the workout.

### 6.5 Quests

Target: the user wants to train **3–4 days a week**.

1. **Weekly bounties**: three new ones every Monday (local time), drawn from a template pool and fitted to the
   user's plan (group-specific bounties only for groups their days contain). Examples: "Clear 3 dungeons" (always
   one of the three, with a bonus reward for a 4th), "Slay 2 leg monsters", "Land a crit on any pull exercise",
   "Hold planks for 3:00 in total", "Tick 40 sets". Reward: XP (100–200) + gold + one guaranteed magic-or-better item.
   Unfinished bounties just expire. One reroll per bounty per week for gold. If the user misses the dungeon-count
   bounty two weeks running, its target drops by one (never below 2) until they hit it again.
2. **Dungeon omens**: one random optional modifier per dungeon per calendar day, shown when the day is opened.
   Examples: "Blood Moon: +50% XP on the last set of each exercise", "Weakness: the boss takes double damage",
   "Swift: start every rest within 10 s for +gold", "Greed: +50% gold". Omens only add bonuses, never penalties.
3. **Campaign**: five acts, each ending in a boss whose health bar is progress toward a real milestone. Beating it
   unlocks the next act's name, colour tint and a better loot chance (+2% rare per act).
   - Act I, The Sunken Barrow: complete 8 workouts
   - Act II, The Weeping Halls: tick 150 sets
   - Act III, The Ember Forge: land 10 crits (PRs)
   - Act IV, The Hollow Spire: a 4-week streak (a week counts with 3+ workouts)
   - Act V, The Throne Below: 60 workouts and 25 crits in total
   After Act V the campaign loops with "Torment" ranks that double the milestones (my call).
- **Streak** = consecutive Monday-to-Sunday weeks with 3+ workouts. Breaking it only resets the streak number.

Quest progress updates by itself as sets are ticked. A small banner ("Bounty 2/3 · Slay leg monsters") shows for about
one second and never takes focus.

### 6.6 Hero

- On first run the user names the hero and picks one of three original archetypes (Warden, Reaver, Hexblade). The
  archetype only changes the portrait and title (cosmetic, my call).
- Existing history: if the old app's data is on the same site (it is: both apps are on jpdc17.github.io, so they share
  browser storage), offer "Bring your training history?" on first run. It copies the old plan, log and bodyweight
  (old keys `workoutPlan`, `workoutLog`, `workoutBodyweight`, read only, never written) and replays the log for
  starting XP, level, stats, streak and campaign progress (sets, crits from saved PR flags, workouts; no loot for the
  past, except one starter item). Also offered under Settings, and old-app export files can be imported.
- The import is repeatable (my call): "Sync from the old app" in Settings brings in only old-app workouts not seen
  before (matched by date and day name), so it works whether the old app is retired or still used for a while. The
  old app is not changed.

## 7. Screens (phone)

Bottom tab bar with four tabs, plus the recovery (rest timer) bar just above it. Dark theme only (my call: it is a
dark-fantasy game; light mode can come later).

```
┌──────────────────────────────┐
│ KAEL the Warden   Lv 7  ◆ 320│  hero strip: name, level, gold
│ ███████████░░░░  XP 410/400  │  XP bar
├──────────────────────────────┤
│ BOUNTIES  2/3 · 1/2 · 0/1    │  tap → Quests
│ ┌──────────────────────────┐ │
│ │ THE ASHEN CRYPT          │ │  dungeon card
│ │ Monday · Push  · 5 foes  │ │
│ │ Omen: Blood Moon         │ │
│ │ [ Enter dungeon ]        │ │
│ └──────────────────────────┘ │
│  + Add day                   │
├──────────────────────────────┤
│ 1:30  30 60 90 2m  ⏸ ↺ auto │  recovery bar
│ Dungeons  Quests  Hero  Chron│  tabs
└──────────────────────────────┘
```

1. **Dungeons** (home): hero strip, bounty summary, list of days as dungeon cards, add/reorder/copy/delete days.
2. **Dungeon run** (opened from a card): monster cards in order. Tapping a monster opens its set rows (same as the old
   app: weight × reps / reps / time, ✓ to tick, + Set). The monster card shows a health bar, damage dealt / health,
   "Last: 185 × 8, 8, 7" and the overload hint. Ticking a set: damage number floats up (~400 ms), the bar drops,
   crit shakes the card; slaying shows "SLAIN" stamped on it. Bottom: "+ Add monster" (opens the exercise picker),
   "Clear dungeon" (Finish workout), "Abandon run" (clear today's sets). Planning fields (sets, ranges, effort,
   tracking type, notes, swap, remove) sit behind a "Plan" toggle on each monster so the run screen stays clean.
3. **Quests**: weekly bounties with progress and rerolls, today's omens, campaign acts with boss bars, streak.
4. **Hero**: portrait, level, stats, equipped gear slots, inventory grid with rarity borders (tap to equip /
   salvage), Ledger (bodyweight), Mystery Chest.
5. **Chronicle**: workout history (newest first, per-set detail, crits marked), plus Settings: backup reminder,
   export/import (including old-app files), auto-recovery toggle, reset.

After "Clear dungeon": a results screen: monsters slain, crits, XP gained (level-up shown here, not mid-run), bounty
progress, then loot cards. One tap back to Dungeons.

## 8. Speed rules (in the gym)

- One-tap set logging stays as in the old app; feedback starts within ~100 ms; all effects are under 400 ms and never
  block input (CSS only, no waiting).
- No modal pop-ups during a run. Level-ups, loot and quest completions are queued to the results screen; mid-run they
  are only a one-second banner.
- **Auto-recovery**: ticking a set starts the rest timer with the last-used preset. On by default (my call), can be
  switched off in the recovery bar.
- Big tap targets (≥ 44 px), works one-handed; the run screen keeps the current monster in view after each tick.
- The page must open and be usable in under a second on a mid-range phone; no heavy images (SVG and CSS only).

## 9. Look and feel

- Palette: dark fantasy, chosen by the user over the old app's construction palette (exact colours my call, original): near-black `#0E0C0B` background, stone `#1B1816` cards, blood red `#8E1B12`,
  ember `#C8462B`, gold `#C9A04A`, parchment `#E8DCC0` text. Rarity colours: common parchment-grey, magic blue
  `#6E8FE0`, rare gold-yellow `#E8C14A`, legendary ember-orange `#E8742A`.
- Muscle group colours on monsters: Push ember, Pull pale blue-grey, Legs moss green, Core blood red, Cardio gold.
- Fonts: a gothic/engraved serif for headings (Cinzel from Google Fonts, fallback Georgia/serif) and Barlow for body
  and numbers (fallback system sans).
- Texture via CSS only: subtle vignette, stone-grain gradient, thin gold frame lines on cards.
- Hand-made inline SVG icons for monster families, gear slots and UI. No emoji in the UI.

## 10. Data

- New storage keys (never touch the old app's keys except to read them once for import): one `workoutRpg` object
  holding `version`, `hero`, `plan`, `log`, `bodyweight`, `inventory`, `equipped`, `quests`, `campaign`,
  `settings`. Loaded and saved through `clean*` functions, like the old app.
- The log keeps the old app's per-set format (`weight`, `reps`, `time`, `pr`) plus per-run game results (damage,
  slain, crits, XP, loot) so history and stats can be recomputed.
- Export/import one `.json` file with everything; import also accepts old workout-app exports (1.0 arrays and
  2.x objects).
- What is derived and what is kept (my call): XP, level, stats, streak and campaign progress are **recomputed from
  the log**, so deleting a wrong Chronicle entry corrects them (this can lower a level; it is the user fixing a
  mistake, so it is allowed). Gold, inventory, equipped gear and quest rewards already paid are kept in their own
  ledger and are **never taken back**. Deleting entries stays allowed, with a confirm.

## 11. Testing and delivery

- Automated browser tests (Playwright, phone viewport) in the style of the old app's: logging, damage/slay/crit
  rules, XP and level maths, loot rolls (seeded random), bounties and their weekly reset, campaign progress,
  history import, export/import, layout without sideways scrolling.
- Work happens on branch `claude/workoutrpg` in `JPDC17/workoutrpg`. Pushing it and choosing the branch GitHub Pages
  serves from need the user's OK; the user switches Pages on in the repo settings.
- The repo gets its own `CLAUDE.md` with the rules above (palette, versioning, no typing to add exercises,
  speed rules, original content only).

## 12. Left to the builder

Exact name lists (dungeons, monster adjectives, item prefixes/bases/suffixes, omen and bounty wording), SVG artwork,
exact animation timings within the 400 ms limit, bounty template pool beyond the examples, inventory/equip UI details,
and file-internal code structure.

## 13. Calls I made (for the user to check)

Starting version 1.0; dark theme only (no light mode, unlike the old app); archetypes cosmetic; auto-recovery on by default; the palette and fonts in §9;
the XP, gold, loot and campaign numbers in §6; matching last session counts as a slay, only target sets deal damage, and the Light day toggle (§6.2); log-derived progress with gold and loot never taken back (§10); repeatable sync from the old app (§6.6); Torment loop after Act V; planning fields behind a "Plan" toggle on the
run screen.
