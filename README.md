# workoutrpg

A dark-fantasy dungeon game that tracks real workouts: each training day is a dungeon, each exercise a monster,
and every ticked set is a hit. It is one self-contained `index.html` (no build step), made for phones and served with
GitHub Pages. Data stays in your browser.

## Tests

Browser tests use Node's built-in runner and Playwright:

```
node --test tests/*.test.js
```
