# HAMMER & HOARFROST — Championship Curling

[![make.fun best-curling-game badge](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![make.fun rank](https://make.fun/badge/best-curling-game-20261228-2125/K1wii429/makefun-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)
[![make.fun reward](https://make.fun/badge/best-curling-game-20261228-2125/K1wii429/makefun-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard)

**HAMMER & HOARFROST** is an original, offline, top-down championship curling game for the make.fun
bounty. It is built with Canvas 2D and WebAudio synthesis only: no libraries, no external requests, no
image, font or audio files. One screen shows the whole sheet — hack on the left, house and painted rings
on the right — with a broadcast-style overhead scoreboard, a House Cam minimap, animated sweep crews,
persistent frost trails and a tactical call dock.

## Features

- **Complete match flow** — 4, 6 or 8 regulation ends; Club, Provincial and Worlds difficulty; 8 stones
  per team; alternating deliveries; hammer to the non-scoring side; blank ends keep hammer; tied games
  continue into extra ends; concede with confirmation; full result scorecard with end-by-end grid, shot
  percentages, draw-weight accuracy and takeout success.
- **Real curling physics** — fixed-timestep sliding friction, drag, speed-dependent curl that grows as
  the stone slows, spin decay, sweeping that cuts friction and straightens curl, elastic stone collisions
  (`e = 0.92`) with tangential friction and spin transfer. The live game, previews and AI all share the
  same physics functions.
- **Weight by name** — the six-zone meter labels Guard, Draw, Hack, Control, Normal and Peel weight,
  with a hog-to-hog split-time readout (for example `3.77s`) so the weight chosen matches the shot played.
- **Aim, curl and delivery** — mouse or keyboard aiming, in-turn / out-turn selection, a short fading
  dotted path, a deliberately approximate ghost rest marker, charging slide meter and cancellable slide.
- **Sweeping with consequences** — hold mouse or Space and wiggle for full power while your stone slides.
  Two animated sweepers flank the stone, stroke brooms, throw ice spray and leave long frost trails that
  persist for the end. Sweeping an opponent stone is not allowed. AI sweeping uses the same visuals and
  physics.
- **Called shots and grading** — Draw, Guard, Hit & Roll, Peel, Freeze and Raise calls are suggested from
  the house, can be selected with keys `1–6`, set the broom/weight hint, and are graded Made it / Half /
  Missed after the shot. Skip callouts (“Hurry hard!”, “Whoa!”, “Right there!”) react to the projected
  finish.
- **AI skip that actually searches** — candidate draws, guards, takeouts, freezes, raises and peels are
  simulated headlessly with the real fixed-step physics, evaluated for house position, shot stone, guards,
  hammer context, end number and score differential, then executed with difficulty-scaled aim and weight
  error.
- **Real rules** — hog-line violations remove the delivered stone unless it touched another stone; the
  five-rock free guard zone restores the entire pre-shot snapshot if a protected opponent FGZ stone would
  be removed; scoring counts stones in or touching the house; close measures automatically zoom to the
  house with ring highlights, measuring rays and a margin bracket.
- **Shot Lab** — eight crafted puzzles with named goals, par, live progress, 1–3 star ratings and local
  best scores in `localStorage`. Includes a free-placement practice mode: press `T` to choose the next
  team, `Shift` + click the ice to place practice stones, and `X` to remove the last placed stone. Every
  throw leaves a labelled `P#` rest marker on the ice and in the marker history.
- **Hotseat 2-player** — choose `HOTSEAT 2P` on the title screen; both skips play from the same keyboard
  and mouse.
- **Broadcast presentation** — procedural pebbled ice, painted blue/white/red/white house, hog/tee/back
  lines, hack footholds, sponsor boards, waving crowd silhouettes, granite speckle, rotation notches,
  soft shadows, colour-blind circle/triangle handle markers, smooth house zoom, follow zoom, House Cam
  inset and a full synthesized arena soundscape.

## Controls

| Input | Action |
| --- | --- |
| Mouse move | Aim the broom / target line on the ice |
| `Q` / `A` or mouse wheel | Choose in-turn curl (curls right) |
| `E` / `D` or mouse wheel | Choose out-turn curl (curls left) |
| Hold mouse button or `Space` | Start the slide and charge the weight meter |
| Release mouse button or `Space` | Deliver the stone at the current weight |
| `Esc` while charging | Cancel the started slide and return to aiming |
| Hold mouse button or `Space` during slide | Sweep your own stone |
| Wiggle mouse while sweeping | Add sweep intensity (up to 100%) |
| `1` – `6` | Pick Draw, Guard, Hit & Roll, Peel, Freeze or Raise |
| `Z` | Toggle smooth house zoom |
| `G` | Toggle gentle follow zoom during deliveries |
| `H` | Help / rulebook overlay |
| `P` or `Esc` | Pause / resume |
| `C` | Concede (asks for confirmation) |
| `0` or `M` | Mute / unmute |
| `B` | Toggle colour-blind circle/triangle handle markers |
| `Enter` | Start match / advance the end-scoring sequence |
| `T` (Shot Lab) | Switch practice placement team |
| `Shift` + click ice (Shot Lab) | Place a practice stone |
| `X` (Shot Lab) | Remove the last practice stone |
| `R` (Shot Lab) | Reset lane, keeping rest-marker history |
| `N` (Shot Lab) | Next puzzle |

## Run locally

Requires **Node 22** (Node 24 also works). There are no dependencies and no build step.

```bash
node serve.ts
# open http://localhost:8080/
```

Or serve `game/` with any static HTTP server; ES modules require HTTP rather than `file://`.

Run the pure simulation, rules, AI and shot-mode checks:

```bash
node tools/selftest.mjs
```

Package the entry for make.fun (expects 3–4 screenshots in `screenshots/`):

```bash
MAKEFUN_OUTPUT_DIR=/tmp/curl-out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes the canonical
`dossier.json` using `vendor/makefun-game.ts`.

## Deterministic screenshot modes

Each URL mode composes its full scene immediately, with no user input and no title screen. Animations
continue while state stays fixed. `window.__gameState` exposes the current end, scores, hammer, phase,
stones, camera and match for debugging.

| URL | Scene |
| --- | --- |
| `/?shot=cover&seed=1` | Mid-end championship sheet: END 5/6, RED hammer, filled 4–3 score grid, house packed with both teams, red shot stone on the button, guards, a red stone sliding under full sweeping with a long frost trail, and the call banner “Draw to the button — hurry hard!” |
| `/?shot=delivery&seed=1` | Aiming/charging moment: thrower in the hack, broom target on the open button, in-turn dotted path and approximate rest ghost, Draw-zone weight with split-time readout, six-call menu and House Cam. |
| `/?shot=house&seed=1` | Zoomed scoring measure: counting stones ring-highlighted, measuring rays and close bracket, banner “RED scores 3”, updated end-by-end grid and next hammer with YELLOW. |
| `/?shot=lab&seed=1` | Shot Lab puzzle 02, “Double takeout for the win”, with placed stones, goal/status panel, star ratings and P1–P3 practice rest markers. |

## Source layout

| File | Job |
| --- | --- |
| `game/src/config.js` | Sheet geometry, rules, physics tuning, weight zones, difficulty profiles and team palette |
| `game/src/rng.js` | Deterministic PRNG, Gaussian noise and hash helpers |
| `game/src/physics.js` | Stone motion, curl, collisions, sweeping physics, launch solvers and headless shot simulation |
| `game/src/rules.js` | House/FGZ tests, hog adjudication, scoring, measure info and hammer rotation |
| `game/src/calls.js` | Tactical call menu, suggested shot, broom targets, weight hints and shot grading |
| `game/src/match.js` | Match state machine, ends, turns, clocks, stats, concede and extra ends |
| `game/src/challenges.js` | Eight Shot Lab setups, goals, star evaluation and local persistence |
| `game/src/ai-shot-search.js` | Candidate generation, real-physics simulation, house evaluation and execution error |
| `game/src/delivery.js` | Aiming, curl choice, weight meter charging, previews and shot construction |
| `game/src/sweeping.js` | Sweeping crews, frost trails, ice particles, sweep-power model and skip callouts |
| `game/src/camera.js` | Full, follow, house, measure and lab camera views |
| `game/src/render-sheet.js` | Cached pebbled ice, house rings, lines, hack, boards and animated crowd rim |
| `game/src/render-stones.js` | Granite stones, handles, rotation notches, trails, previews, thrower, sweepers and measure overlay |
| `game/src/house-inset.js` | Always-on enlarged House Cam minimap with counting-stone highlight |
| `game/src/scoreboard.js` | Overhead scoreboard strip, score grid, hammer, clocks and stones-remaining icons |
| `game/src/hud.js` | Six-call dock, weight/split-time meter, sweep-power meter and quick controls |
| `game/src/overlays.js` | Title, rulebook, pause, concede, result scorecard and Shot Lab framing/panel |
| `game/src/input.js` | Pointer, keyboard, wheel and mouse-wiggle adapter |
| `game/src/audio.js` | WebAudio-synthesized rumble, clacks, sweep loop, callouts, crowd, ambience and title piano |
| `game/src/shots.js` | Deterministic `?shot=` scene composition for cover, delivery, house and lab |
| `game/src/main.js` | Browser loop, live orchestration, AI turns, rules resolution, scoring animation and UI actions |

## Notes

- All art, names, sponsor boards, sounds and code are original to this entry.
- Audio begins only after the first pointer or key input, as required by browser autoplay policies; every
  simulation and screenshot mode runs cleanly with audio uninitialized.
- The timing clocks are informational only; no team forfeits on time.
