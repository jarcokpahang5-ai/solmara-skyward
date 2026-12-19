# Solmara Skyward: Dawn Patrol

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jarcokpahang5-ai/solmara-skyward/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jarcokpahang5-ai/solmara-skyward/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A flight game over a waking archipelago. You are the dawn patrol pilot of
Solmara Field: thread glowing rings around the islands, drop medical
crates on Tidewater, then fly the full patrol and bring her home to land
before the tanks run dry.

![Cover: banked over the strait at dawn, next ring ahead](screenshots/1-cover.jpg)

## Play it

No build step, no libraries, no network. Serve the `game/` folder with
any static server, or use the bundled one:

```sh
node serve.ts            # http://localhost:8080
```

Then open the page in a desktop browser and press **Enter** to take off.
Add `?seed=42` to grow a different archipelago (the island layout is
seeded and deterministic).

## The three sorties

1. **Ring Slalom** — thread all 12 dawn rings around the islands against
   the clock. Dead-centre hits pay a bonus and refill the boost meter;
   rings threaded in quick succession build a chain bonus. A light pillar
   and sparkles mark the next hoop, and control hints ride along for the
   first seconds of every sortie.
2. **Cargo Drop** — carry three crates of medical supplies to the painted
   target on Tidewater. The crate keeps your momentum and drifts under a
   parachute, so low and slow drops truest — but mind the hills.
3. **Dawn Patrol** — take off from Solmara Field, fly 8 patrol rings, then
   land back on the strip. Fuel is tight: throttle discipline wins.

Finish a sortie to unlock the next. Every sortie ends with a debrief:
score, time, fuel and hull remaining, bonuses, and a grade from D to S.

## Controls

| Key | Action |
| --- | --- |
| ↑ / ↓ | Pitch (Up climbs, Down descends) |
| ← → or A / D | Roll into a banked turn |
| W / S (or Shift / Ctrl) | Throttle up / down |
| Space | Boost while the meter lasts (Sortie 2: drop crate) |
| B | Drop a crate (Sortie 2) |
| Hold mouse | Steer toward the pointer |
| P · R · H · M · Esc | Pause · restart sortie · help · mute · back |
| 1 / 2 / 3, Enter | Choose a sortie on the title screen, take off |

## Flying well

- **Speed is life.** Below the red band on the airspeed tape the wing
  stalls: the nose drops and the airframe shakes. Dive to gain speed,
  climb to spend it.
- **Bank turns the plane.** A steeper bank turns tighter but bleeds
  speed; gentle banks at low speed keep you flying.
- **Landings are judged.** Touch down on the strip, level and slow —
  a sink rate under 700 fpm is a good arrival. Fields, hillsides and the
  sea are all much less forgiving, and hard arrivals cost hull.
- **Fuel burns with throttle**, and boost drinks it. The Dawn Patrol
  rewards a light hand on the lever.

The cockpit gives you a compass tape, airspeed and altitude tapes,
vertical-speed readout, artificial horizon, throttle/fuel/hull/boost
gauges, an objective arrow with distance, and a north-up minimap with
the islands, rings and runway.

## How it is built

Plain JavaScript and Canvas 2D. The terrain is an analytic heightfield
(island domes plus fractal hills, flattened where the runway sits)
projected as camera-space strips with a dawn colour ramp; the aircraft,
rings, runway, trees, houses, lighthouse, sailboats and clouds are all
drawn through the same projection. Sound is fully procedural WebAudio:
engine hum that follows the throttle, wind that follows the airspeed,
ring chimes with a whoosh through the hoop, touchdown thuds and a small
victory jingle. Boosting kicks the view wider with speed lines; stalling
pulses the edges red.

```
game/
  index.html          page shell, loads the scripts in order
  src/
    config.js         tuning constants and formatting helpers
    random.js         seeded PRNG and value noise
    world.js          archipelago, runway, rings, scenery
    physics.js        flight model: lift, stall, turns, landings
    input.js          keyboard and mouse commands
    audio.js          procedural engine, wind and cues
    missions.js       the three sorties, scoring and grades
    render.js         pseudo-3D terrain, objects and the aircraft
    hud.js            instruments, minimap and screens
    main.js           screen flow, main loop, screenshot scenes
main.ts               make.fun hand-in: copies game/ + screenshots/, writes dossier.json
serve.ts              tiny static server for local play
shots.json            screenshot scenes (?shot=flight|rings|landing|title)
screenshots/          1-cover.jpg is the cover
```

Screenshot scenes are deterministic: `?shot=flight&seed=7` (also
`rings`, `landing`, `title`) parks the aircraft in a composed scene with
the HUD lit and sets `window.__shotReady` when it has rendered.
`window.__game` exposes the live state for smoke tests.

## Handing in

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`
with the vendored make.fun library in `vendor/makefun-game.ts` (unchanged
from the kit). Two runs over the same tree produce identical output.
