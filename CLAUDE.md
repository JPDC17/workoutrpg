# Notes for Claude

Workout RPG is a dark-fantasy dungeon game that tracks real workouts.
Design: `docs/superpowers/specs/2026-12-28-workoutrpg-design.md`. Tests: `node --test tests/*.test.js`
(Playwright is preinstalled; never run `playwright install`).

## Constraints

- One file `index.html`, plain HTML/CSS/JS, no build step, no frameworks, no external JS. It must work offline; fonts are optional.
- `APP_VERSION` in `index.html` started at `"1.0"` and is shown in the footer as `Workout RPG - Version 1.0`. Every later change bumps it by 0.1.
- Phone first: portrait, 320-430 px wide, no sideways scrolling, tap targets at least 44 px.
- Dark theme only. Palette: background `#0E0C0B`, cards `#1B1816`, blood red `#8E1B12`, ember `#C8462B`, gold `#C9A04A`, parchment text `#E8DCC0`. Rarity colours: common parchment-grey, magic `#6E8FE0`, rare `#E8C14A`, legendary `#E8742A`. Muscle groups: Push ember, Pull pale blue-grey, Legs moss green, Core blood red, Cardio gold.
- Fonts: headings Cinzel (fallback `Georgia, serif`); body and numbers Barlow (fallback system sans).
- Art (since 1.2) is 16 x 16 pixel art in `PIXEL_ART` / `PIXEL_PAL` (row strings, "." transparent, "K" outline), turned into crisp SVG by `pixelSvg()`. Show it only at whole-number scales (32, 48, 64 px) so pixels stay square. New sprites are drafted and approved by the user before going in. Since 1.5 the art moves: `livingSvg()` adds a second idle frame made from the sprite by `PIXEL_IDLE` (breath, colour swaps, sway), plus hit-flash and crumble frames on the run screen; `heroSvg()` recolours the worn helm, chest and weapon by rarity (`GEAR_REGION`, `GEAR_RAMP`); `chestSvg()` is the loot chest. Animation is CSS only (step-end opacity swaps), off under prefers-reduced-motion, and the dungeon list stays still. Small UI glyphs (tick, plus, grip) stay plain inline SVG. No emoji in the UI.
- All content is original: no names, characters, art or wording from Diablo or any other game.
- Adding exercises is by tapping only; search is optional.
- Weekly split pools live in `SPLITS`: free weights and bodyweight go in `free` (machines and cables in `machine`, used only as a fallback), and every name must be in `LIBRARY`.
- Storage: a single localStorage key, `workoutRpg`. The old app's keys `workoutPlan`, `workoutLog` and `workoutBodyweight` are read only, never written. Everything loaded or imported is cleaned first.
- Every random roll goes through `rng()` so tests can seed it. Exception: `splitRng` is a separate seeded generator so weekly picks are reproducible.

## Speed rules (in the gym)

- One-tap set logging stays as in the old app (tick, and an empty tick fills last time's numbers).
- Tick feedback starts within ~100 ms. Every effect lasts under 400 ms, uses CSS only and never blocks input.
- No modal pop-ups during a run. Level-ups, loot and quest completions wait for the results screen; mid-run they appear only as a 1-second banner.
- Auto-recovery: ticking a set starts the rest timer with the last-used preset. On by default, can be switched off in the recovery bar.
- Works one-handed; the run screen keeps the current monster in view after each tick.
- The page opens and is usable in under a second on a mid-range phone; no heavy images (SVG and CSS only).
