# [G0210] Archery Wind

A 2D archery game for the browser. Set the **angle** and **draw power**, read the **wind**, and hit the bullseye.
Six levels, each with its own scenery and a new twist: no wind, steady wind, wind that changes every shot,
moving targets, gusts that hit mid-flight, and a final castle level with a golden x3 bonus target.

Built with plain HTML5 canvas, CSS and vanilla JavaScript (ES modules). No frameworks, libraries or external assets.

## Run it

ES modules do **not** load from `file://`, so serve the folder through a local web server:

```bash
cd archery-wind
python -m http.server 8000      # or: python3 -m http.server 8000
```

Then open <http://localhost:8000> in a modern browser.

## Controls

| Input | Action |
|---|---|
| Up / Down | Aim angle (hold to move, `Shift` = fine adjust) |
| Left / Right | Draw power (hold, `Shift` = fine adjust) |
| Hold Space, release | Charge the bow, shoot on release |
| Mouse / touch drag | Press anywhere, pull back (left/down), release to shoot. Pull farther = more power |
| Esc or P | Pause / resume |

The HUD shows level (`3 / 6`), score (`this level / needed`), arrows left, wind, and total score.
The wind arrow on the canvas, the pennant, grass and streaks all show direction and strength.
Positive wind (`->`) blows toward the targets, negative (`<-`) toward you. Levels 1-2 show a dotted
**no-wind** guide path, so it stops being exact once wind is added.

## Scoring

Rings from the centre: **10, 8, 6, 4, 2** points. The golden bonus target multiplies by 3.
Each level has an arrow limit and a target score. Reach it to clear the level; unused arrows are worth +5 each.
Run out of arrows first and it is game over (retry the level or go back to the menu).

## Levels

| # | Theme | Twist |
|---|---|---|
| 1 | Field | One still target, no wind, 8 arrows |
| 2 | Forest | Steady light wind |
| 3 | Mountain | Wind changes every shot, farther target |
| 4 | Dusk | Moving target plus a fixed one |
| 5 | Storm | Gusts mid-flight, small targets |
| 6 | Castle | Moving targets, strong gusts, bonus target, victory sequence |

All level data lives in `src/levels.js`.

## Project layout

```
index.html          page, HUD and overlays
styles/main.css     layout and UI styling
src/main.js         entry: wires DOM, input, renderer and game (runs once)
src/game.js         state, scene machine, the single requestAnimationFrame loop, score, restart
src/levels.js       level data only
src/input.js        keyboard / mouse / touch (listeners attached once)
src/renderer.js     drawing only
src/arrow.js        arrow physics (gravity + wind)
src/wind.js         wind modes and gusts
src/targets.js      rings, scoring, moving targets, hit detection
tests/              headless checks (Node, no dependencies)
```

## Tests

Requires Node 18+ (no packages to install):

```bash
node tests/check.js        # syntax, import paths/names, HTML references, loop hygiene
node tests/flow.test.js    # headless run through all levels, game over, restart, menu, pause, wind physics, bots
```

The headless tests drive the real `Game` class with stub renderer/input/UI. They cannot judge how the game
looks or feels in a real browser, so play a few rounds yourself.

## License

MIT, see `LICENSE`.
