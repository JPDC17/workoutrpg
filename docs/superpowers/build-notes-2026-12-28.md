# Workout RPG build notes (2026-12-28)

Decisions made during the build and small follow-ups left for later. The spec and plan are in this folder.

## Rulings made during the build

## Rulings
- R1: Task 8's first-run screen shows while `state.hero` is null, which would block every earlier task's tests. Ruling: `openApp()` (Task 1) seeds a default hero `{name:'Tester', archetype:'warden'}` when no `state`/`rawStorage` is passed, and merges a default hero into a passed `state` unless it sets `hero: null` explicitly. — keeps tests 1–7 independent of Task 8 — cost if wrong: helper tweak.
- Ruling R3: openApp serves index.html from a routed http origin (http://app.test/index.html via context.route) instead of file:// — conflicts with brief wording "file://<repo>/index.html"; spec is silent; reliable reload tests are needed by Tasks 2/3 — cost if wrong: helper change only.
- Ruling R4: APP_VERSION stays 1.0 for the whole initial build (Tasks 1–10 are one release); 0.1 bumps start with the first change after release — spec says starts at 1.0 — cost if wrong: one-line change.
- Ruling R5: Task 8 replaces the existing ARCHETYPES array with the object `{warden, reaver, hexblade}` from its interface and updates every use (e.g. cleanHero validation via Object.keys(ARCHETYPES)); it reuses Task 6's PORTRAIT_SVG for the svg — avoids a duplicate const — cost if wrong: rename.
- Ruling R6: the act loot bonus applies to the Mystery Chest too (spec §6.5 "better loot chance (+2% rare per act)" is general) — Task 7 wires act into both clearDungeon and buyChest — cost if wrong: one argument.
- Ruling R7: Swift omen reads day.session.swiftRests (default 0, kept by the session cleaner), +2 gold each; Task 9's timer increments it when a rest starts within 10 s of a tick — timer doesn't exist yet — cost if wrong: small wiring change.
- Ruling R8: spec §7 item 1 home-screen bounty summary (e.g. "BOUNTIES 2/3 · 1/2 · 0/1", tap → Quests tab) has no plan task — added to Task 7 (it owns quest rendering) before review — cost if wrong: small UI block.
- Ruling R9: a PR ("New PR") toast must never be replaced by a bounty banner; the "sets" bounty banner shows only at every 10 sets and on completion — banner spam on every tick fights the speed rule — cost if wrong: banner tweak.
- Ruling R10: the act loot bonus counts at most 5 acts (spec §6.5.3 "+2% rare per act" across five acts; Torment ranks don't stack it) — cost if wrong: one min().
- Ruling R11: ensureWeek ignores a week that moves backwards (timezone travel/clock change) so bounties can't be paid twice — cost if wrong: one guard.
- Ruling R2 (amended): Task 5's cleanLog already accepts OLD-format entries; Task 8 may reuse it (and the existing bodyweight cleaner) instead of separate cleanOld* functions, as long as imported entries get imported:true, null damage/health/slain, xp = 10/set + 25/PR + 50, gold 0, loot [].
- Ruling R12: Task 10 ("gym-speed") also takes these gym-usability deferred minors: (a) reopen the run in progress after a reload (Task 3 minor), (b) tick latency measured with 200 log entries incl. bounty work (Task 7 ⚠️), (c) a small "backup due" banner on the Dungeons tab when the reminder is due (Task 9 minor 5), (d) mute the damage float for sets beyond target (Task 4 minor), (e) separate "Clear dungeon" from Add/Abandon so a mis-tap is unlikely (Task 5 minor) — spec §8 speed/usability is the authority — cost if wrong: small UI changes.
- Ruling R13: Light day resets after each run (cleared in clearDungeon after the entry is written and in abandonRun) — spec §6.2 "per-run toggle" overrides the plan's Day.light storage — cost if wrong: one line.
- Ruling R14: monster health uses the last NON-light session as its baseline (falls back to the last session if all are light), so easy days don't compound 70% of 70% — reasonable expectation; spec silent — cost if wrong: small change in lastSession use.
- Ruling R15: rename "Torment" ranks to "Descent" and the "Hexblade" archetype to "Hexknight" (id stays `hexblade` for saved data) — spec §1 original-content rule beats the spec's own example names — cost if wrong: two strings.
- Final: parked — 4x-throttled tick latency at 1000 entries 128–256 ms — Ruling: real but deferred; 1000 entries ≈ 5 years of training, unthrottled is 29–74 ms, and the remaining cost is serialising/writing the whole save on each tick; next step if it matters is a debounced save — cost if wrong: sluggish ticks for very long histories on slow phones.

## Deferred minor issues

- Task 1: minor (deferred): broken-storage test string is invalid JSON (only parse-failure path); repair covered by cleanState test.
- Task 1: minor (deferred): loadState overwrites unparseable storage on next save; consider keeping a copy under a backup key.
- Task 1: minor (deferred): helpers.js:33 comment still mentions file:// flakiness (rationale wording).
- Task 2: minor (deferred): cleanPlan drops session sets when a duplicate exercise id is regenerated (damaged data only).
- Task 2: minor (deferred): Core #8E1B12 icons ~2:1 contrast on cards — Task 4 icon work should add a lighter outline.
- Task 2: minor (deferred): picker sheet has no focus management (aria-modal without focus move/trap/return).
- Task 3: minor (deferred): no test for keepInView (index.html:1003).
- Task 3: minor (deferred): no tests for overloadHint/hint tag, updatePlan range clamping, empty-row trimming.
- Task 3: minor (deferred): updateSet/updateTime don't re-render (stale PR badge) — carried into Task 4 dispatch.
- Task 3: minor (deferred): open run + unfolded cards not restored after reload (gym tab eviction) — consider in Task 10.
- Task 4: minor (deferred): extra sets beyond target still float a damage number though no damage (UX ambiguity) — suppress/mute float when n >= ex.sets.
- Task 4: minor (deferred): tests don't assert fx-slay, .shake removal, or Light day via UI toggle.
- Task 4: minor (deferred): 'damage / health' and SLAIN markup duplicated in renderMonster and refreshCombat.
- Task 5: minor (deferred): clearDungeon tests lack crits/light/time/reps-only/ticked-then-emptied cases.
- Task 5: minor (deferred): runRewards and clearDungeon walk exercises separately (crits vs saved pr could drift; Task 7 omens).
- Task 5: minor (deferred): Clear dungeon button sits between Add monster and Abandon; mis-tap can't be undone until Task 9 — separate it.
- Task 6: minor (deferred): artSvg duplicates monsterSvg.
- Task 6: minor (deferred): .item-detail has no scroll-margin for the fixed bottom bars (buyChest scrollIntoView).
- Task 6: minor (deferred): pickItem/equip rebuild #heroSheet, focus drops to body.
- Task 7: minor (deferred): Torment goals partly met on arrival (cumulative doubled goals) — spec's own call; mention to user.
- Task 7: minor (deferred): "Today's omens" can show a carried-over run's omen from yesterday.
- Task 7: minor (deferred): helpers default quests:false — Task 8/9 briefs must pass quests:true where relevant.
- Task 7: minor (deferred): liveProgress uses new Date() not caller's now; updateBounties before the reps early-return in toggleDone.
- Task 7: minor (deferred): while clock is behind q.weekStart, payBounties can pay newer bounties from the rolled-back week's entries (each still once) — skip payment when weekStartOf(now) < q.weekStart.
- Task 8: minor (deferred): matching day with its own session silently discards incoming run.
- Task 8: minor (deferred): days match on exact names only → edited day appended as second "Monday".
- Task 8: minor (deferred): FIRST_SYNC set when any old key is readable; unreadable plan never copied later.
- Task 8: minor (deferred): importFile try wraps mutation + render; narrow it to parse/clean.
- Task 8: minor (deferred): own-export restore test checks only gold and hero name.
- Task 9: minor (deferred): countSwiftRest cap comment overstates; count never lowered on untick.
- Task 9: minor (deferred): failed import leaves previous "Save loaded." note.
- Task 9: minor (deferred): round-trip fixture lacks session/importedKeys/settings/log game fields.
- Task 9: minor (deferred): no test for visibilitychange tick.
- Task 10: minor (deferred): first tick ~121 ms at 4x CPU throttle; startRest/unlockAudio in the same handler blocks paint — consider setTimeout (check iOS audio unlock).
- Task 10: minor (deferred): wall-clock timing tests may flake under parallel node --test.
- Task 10: minor (deferred): "level-up and bounty only as a banner" test name overstates; backup-notice scroll untested.
- Final: minor (deferred): perWeek/totals caches keyed only by log version, not timezone offset — streak can read 0 after a timezone change until reload.
- Final: minor (deferred): cleanLog now drops entries dated before 1970 or from 2100 on.
- Final: minor (deferred): Swift omen effectively pays +2 gold per set when auto-recovery is on (tell user).
- Final: minor (deferred): Descent rank 1 opens with Acts I–III already beaten (cumulative goals) (tell user).
- Final: minor (deferred): rest timer countdown not saved across reloads; no Unequip action.

## Weekly splits (Version 1.1)

### Rulings

| Plan vs spec | "Next up" Reroll: spec says Reroll on the card; plan Reroll for next day only | Ruling S1 below |
## Rulings
- Task 1: minor (deferred): stored picks not validated against pools (Ruling S3: Task 2 validates each stored pick in ensureSplitDay against fixed/free/machine and redraws only invalid slots, keeping rerolls).
- Ruling S4: Start / Day N on a split day with ticked sets resumes that run (opens it) instead of refusing; only Reroll is refused — refusing a resume is unhelpful mid-workout — cost if wrong: small.
- Ruling S5: swapping (or removing) an exercise in a split dungeon updates that slot's stored pick for the week, so Start/Day N in the same week keeps the user's change; next week regenerates as usual — cost if wrong: small.
- Ruling S6: keep the Splits card compact on phones (picks shown as one short line or behind a "Show" toggle) so the dungeon list stays near the fold — cost if wrong: layout tweak.
- Ruling S7: a split dungeon is (re)built only when what it was filled from changes (week, rerolls, picks, removed slots) — record that fill signature on the plan day; hand-added exercises, order and per-exercise edits survive Start within the same fill — cost if wrong: one comparison.

### Deferred minor issues

- Task 1: minor (deferred): stored picks not validated against pools (Ruling S3: Task 2 validates each stored pick in ensureSplitDay against fixed/free/machine and redraws only invalid slots, keeping rerolls).
- Task 1: minor (deferred): same-week redraw resets rerolls (covered by S3).
- Task 1: minor (deferred): clock/timezone moving back a week regenerates the day.
- Task 2: minor (deferred): applySplit "already filled" check is order-sensitive — reordering a split dungeon then Start rebuilds it and discards set/rep/weight edits.
- Task 2: minor (deferred): adding one exercise by hand rebuilds the whole day, resetting edits on other exercises.
- Task 2: minor (deferred): README names a "Weekly split" card title the card doesn't show.
- Task 2: minor (deferred): card fold lists this week's picks while last week's run is still open.
- Final: minor (deferred): tests/splits-ui.test.js:243-249 comment contradicts assertion; add an assert that removed is empty after add-back.
- Final: minor (deferred): Reroll and a new week discard hand edits on split days (by design, S7); reroll toast shows ~1 s.

## Later versions (built without a plan; each drafted or described to the user and approved first)

- 1.2: approved 16 x 16 pixel art for monsters, heroes, gear and tabs (`PIXEL_ART`, `pixelSvg`). `html` scroll-padding keeps scrolled-to cards clear of the fixed bottom bars.
- 1.3: dungeon cards preview their workout (each foe's art, exercise and sets x target).
- 1.4: time targets read "10–12 min"; estimated workout length (`estimateMinutes`: 4 s a rep, 60 s setup per exercise, last-used rest between sets, nearest 5 min); weekly pips on the hero card that show the existing weekly dungeon bounty (target plus one bonus pip) instead of adding a second reward; Chronicle progress chart (heaviest set per session, last 12, main lifts first, table view); tap a preview row for last session's sets.
- 1.5: living pixel art (two-frame idle built by `PIXEL_IDLE`, hit flash, dither crumble on slay, loot chest in the best item's colour) and visible gear (`heroSvg` recolours helm, chest, weapon by rarity). CSS step animations only, all off under prefers-reduced-motion. The dungeon list stays still.
- Deferred: bigger boss sprites (offered, not yet drafted).
