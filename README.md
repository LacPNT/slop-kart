# Slop Kart

An original, low-poly arcade kart racer that runs in the browser. Built from [GAME_PLAN.md](GAME_PLAN.md) and the technical review in [RESEARCH.md](RESEARCH.md) with Vite, TypeScript, and Three.js.

See [GRAPHICS_RESEARCH.md](GRAPHICS_RESEARCH.md) for the code-driven graphic design, rendering, shader, texture, and image-processing research.

See [SPEED_AND_COLLISION_RESEARCH.md](SPEED_AND_COLLISION_RESEARCH.md) for speed-feeling and arcade car-collision research.

See [RACING_LEVEL_DESIGN_RESEARCH.md](RACING_LEVEL_DESIGN_RESEARCH.md) for track flow, difficulty, overtaking, checkpoints, AI lines, and level-validation research.

See [3D_OVERLAP_SPACE_LEVEL_RESEARCH.md](3D_OVERLAP_SPACE_LEVEL_RESEARCH.md) for stacked-road design, 3D route architecture, and the guided low-gravity space level plan.

![Slop Kart main menu](docs/screenshots/menu.png)

## What's in the game

- **Five tracks with distinct rhythm and identity** — Sunburst Speedway (wide desert sweepers, two boost straights, forgiving hairpin), Clover Bend (meadow left-right switchback, inside pinch, two exit sweeps), Neon Ring (midnight drift sweeper, compound technical midsection, final-corner boost decision), Skybridge Circuit (elevated figure-eight with a skybridge overpass, chicane and underpass return), and Orbital Overlap (guided low-gravity space lap with a true split route). Each has paired item-box lines, off-center boost pads, landmark set-pieces at section boundaries, and design metadata (identity, rhythm, target lap, intended passing-zone count).
- **3D route architecture** — centerlines are 3D samples with tangent/up/binormal frames, banking, elevation and route-graph sections. Nearest-point queries are 3D and layer-aware, so the skybridge and its underpass stay separate for progress, respawn, checkpoints, items, hazards and kart collisions. Skybridge has 8 m of vertical clearance, layer-colored road, supports, and a layer-aware minimap.
- **True split-route branching** — Orbital Overlap forks into a separate 11 m-wide elevated high branch (91 m, +7 m lift, boost pad) and the wider 18 m low route (two item boxes). The branch has its own sampled centerline, progress mapping back to the main route, route-matched pickups, AI route choice, and a merge before the next checkpoint; the minimap draws both paths.
- **Guided low-gravity space mode** — Orbital Overlap replaces ground handling with 3D velocity and inertia: forward thrust, brake assist without ground friction, a lateral air-brake (Shift), bounded yaw, guided pitch/roll attitude assist, weak route attraction with strong recovery attraction, 3D gates and a recovery radius that returns a lost craft to its last gate. The lap includes a ring climb, overpass, corkscrew banking, split route, debris slalom and boost corridor.
- **Dynamic sweeping hazards** — telegraphed hazard orbs sweep across the road on fixed cycles (1 on Sunburst, 2 on Clover, 3 on Neon, 2 on Skybridge, 3 in Orbital's debris slalom). Contact cuts speed and resets drift; a Bubble Shield absorbs one sweep, and AI karts predict and steer around the swept lane. Painted warning bands mark each sweep zone.
- **Three karts** with distinct speed, acceleration, and turning stats, plus eight paint colors.
- **Arcade driving** — tuned for high speed: 115–140 km/h top speeds (up to ~200 km/h with boost), braking/reverse, steering, off-road slowdown, drift charge with release mini-turbo, boost pads, and manual/automatic respawn.
- **Kart-to-kart collision** — forgiving circle colliders with swept high-speed detection, positional separation, impact-based speed loss, small heading deflection/wobble, per-pair contact cooldowns, bump SFX/sparks, and AI passing adjustments.
- **Speed-feel cues** — smoothed FOV and camera pull-back, acceleration impulse, boost ignition kick, speed/boost streaks and vignette, roadside marker posts, and layered engine/wind/off-road/boost audio (suppressed or reduced by Reduced effects).
- **Race loop** — 3-2-1-Go countdown, three laps, ordered checkpoint gates, lap timing, live standings, finish and results screen.
- **Three AI opponents** with look-ahead steering, corner-speed planning, item use, and stuck-recovery; Easy/Normal/Hard difficulty.
- **Five items** from spinning pickup boxes — Turbo Boost, Bubble Shield, Slop Shot (straight projectile), Slick Trap, and Homing Slime — with visual/audio feedback and pooled effects.
- **HUD** — lap, race/lap time, position, speed, item slot, drift meter, toast messages, and a live minimap.
- **Menus and persistence** — track/kart/color/difficulty selection, quality presets, reduced-effects mode, sound toggle, pause/restart/quit, and versioned localStorage records and settings.
- **Accessibility and devices** — keyboard, gamepad, and touch controls; reduced-effects mode; quality presets; WebGL 2 capability check and friendly fallback; visible context-loss message.
- **Procedural presentation** — all geometry, textures, particle effects, engine audio, SFX, and background music are generated by code; no external asset downloads.

![Race in progress](docs/screenshots/race.png)
![Boost speed cues](docs/screenshots/boost.png)
![Item pickup and HUD](docs/screenshots/item.png)
![Neon Ring](docs/screenshots/neon.png)
![Results screen](docs/screenshots/results.png)
![Mobile landscape with touch controls](docs/screenshots/mobile.png)

## Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Accelerate | W / Up | RT / A | ▲ |
| Brake / reverse | S / Down | LT / B | ▼ |
| Steer | A D / Left Right | Left stick | ◀ ▶ |
| Drift (release to boost) / air-brake in space | Shift | RB / LB | DRIFT |
| Use item | Space / E | X | ITEM |
| Respawn | R | Y | — |
| Pause | P / Esc | Start | Pause via browser auto-pause; menu controls available on results |
| Start race (menu) | Enter | A | Start button |

Drift only builds charge on the road at speed. Release Shift after the drift meter glows to earn a short boost. Driving off-road slows you down; staying far off-road or off-road too long respawns you at the last passed checkpoint. On Orbital Overlap, Shift is a lateral air-brake, pitch and roll follow the route frame, and flying outside the recovery radius (or staying off-route too long) recovers you at the last gate.

## Development

Requires Node 18+ (built with Node 24).

```bash
npm install
npm run dev        # local dev server
npm run build      # typecheck + production build to dist/
npm run preview    # serve the production build
npm run typecheck  # TypeScript only
npm test           # Vitest suite
npm run track:report  # design validation report for every track
npm run sim:check     # headless AI matrix: all tracks x archetypes + easy/hard
```

### Track design validation

`npm run track:report` prints the development report from `RACING_LEVEL_DESIGN_RESEARCH.md` and `3D_OVERLAP_SPACE_LEVEL_RESEARCH.md`: length, width, target lap, major corners, tightest radius, full-throttle ratio, passing zones, checkpoint spacing, section separation, elevation range, route sections, overpass crossings and vertical clearance, frame twist, pickup/sweep bounds, landmarks, and hazards. It fails when a track breaks a design invariant (self-overlap without clearance, tight corner, out-of-bounds placement, missing passing zones, excessive frame twist).

Design rules enforced by tests and the report:

- closed loop, raw corner radius above 7 m; same-layer lane separation above 1.3× track width;
- overlapping XZ road corridors are allowed only as an overpass with at least 6 m vertical clearance;
- local frames stay continuous (banking/corkscrew does not flip between samples);
- item boxes, boost pads and full hazard sweeps stay inside the road;
- boost pads are not placed immediately before a sharp corner;
- at least two passing zones per track, matching the track's declared `design.passingZoneCount`;
- difficulty roles progress measurably on the original three tracks, and the 3D tracks add a separate space-handling identity;
- `npm run sim:check` runs every track with every archetype on Normal plus Easy/Hard with the balanced kart, checking completion, respawns, hazard hits, bumps, and archetype lap spread.

### Tests

The Vitest suite covers pure gameplay logic without needing WebGL:

- `tests/physics.test.ts` — acceleration, braking, steering, off-road limits, drift boost, stun.
- `tests/track.test.ts` — closed-loop validity, minimum corner radius, layer-aware separation, 3D nearest-point/progress lookup, design-metric validation, hazard sweep bounds, and difficulty-role progression.
- `tests/hazard.test.ts` — hazard sweep periodicity, contact slowdown/event/cooldown, and shield absorption.
- `tests/overpass.test.ts` — vertical clearance, height-based layer selection (upper/lower at the same XZ), section graph links, and elevated respawn preserving height/heading/checkpoint order.
- `tests/space.test.ts` — thrust along the forward vector, brake assist, lateral air-brake, bounded yaw and rate-limited pitch assist, route attraction, 3D gate height enforcement, respawn clearing velocity, and recovery-radius respawn.
- `tests/branch.test.ts` — open branch sampling and anchors, main-progress mapping, branch validation, AI using both the high branch and low lane, and route-matched boost pickup.
- `tests/collision.test.ts` — circle overlap, no-overlap/touching, coincident fallback normals, pair resolution, speed-loss curve, sweep detection, segment sweep, pair keys.
- `tests/speedFeel.test.ts` — FOV/distance/look-ahead curves, smoothing, boost ignition, reduced-effects behavior.
- `tests/raceCollision.test.ts` — race integration: bump events, separation, cooldown expiry, invulnerability/finished skips, checkpoint state untouched.
- `tests/race.test.ts` — checkpoint ordering, lap counting, finish, respawn rules, items, and headless full-race AI completion on every track including the 3D overpass and space level.
- `tests/storage.test.ts` — defaults, corrupted data sanitization, records round-trip, storage-failure fallback.

The production build was also smoke-tested in headless Edge with Puppeteer at desktop and mobile-landscape viewports: menu → countdown → driving → FOV/HUD speed cues → boost vignette/streaks → kart bump separation + cooldown → pause/resume → item pickup → finish/results → race again → quit → settings persistence → reduced-effects suppression, plus touch-button driving and the Neon track.

## Architecture

The simulation is plain TypeScript with no Three.js imports, so it is deterministic, testable, and resettable.

```text
src/
  main.ts                    bootstrap, WebGL2 check, error surface
  style.css                  UI, HUD, menus, touch controls, responsive rules
  game/
    Game.ts                  renderer, scene, camera, fixed-step loop, visuals, results
    race.ts                  race state, checkpoints, laps, items, standings, respawn
    physics.ts               fixed-step arcade kart movement, drift, guided space flight
    collision.ts             pure circle overlap/resolution, sweeps, pair keys
    speedFeel.ts             presentation-only speed/accel/boost state + camera curves
    ai.ts                    waypoint look-ahead, corner speed, passing, hazard avoidance, stuck recovery
    input.ts                 keyboard + gamepad + touch -> action state
    constants.ts             kart stats, colors, items, difficulty, tuning
    math.ts                  angle/time/PRNG helpers
    types.ts                 shared plain data types
  track/
    centerline.ts            3D Catmull-Rom sampling, local frames/banking, route sections, layer-aware nearest query
    tracks.ts                track definitions, elevation/banking/sections, themes, 3D placement
    hazards.ts               deterministic lateral sweep motion and 3D world position
    metrics.ts               design validation: corners, passing zones, overpass clearance, frame twist, issues
  rendering/
    trackBuilder.ts          procedural 3D road ribbons, curbs, gates, supports, pads, boxes, landmarks, space backdrop
    speedStreaks.ts          camera-space boost/high-speed streak overlay
  entities/
    kartModel.ts             low-poly kart, wheels, shield, boost flame
    particles.ts             pooled Three.js particle system
  ui/ui.ts                   menu construction, HUD, minimap, results, touch
  audio/audio.ts             WebAudio engine, SFX, procedural music
  persistence/storage.ts     versioned localStorage adapter with sanitization
tests/                       Vitest suites
```

Key implementation notes:

- **Fixed-step simulation.** The render loop uses `renderer.setAnimationLoop()`, clamps frame deltas to 0.1 s, accumulates into 1/60 s steps, and caps catch-up at six steps per frame.
- **Track model.** Each track is a closed Catmull-Rom centerline resampled to 480/560 equally spaced nodes with 3D position, tangent, banked binormal/up frames, elevation, banking, and route-section ids. The same samples drive the road mesh, checkpoints, respawn transforms, minimap, AI targets, 3D nearest-point progress tracking, hazard motion, and landmark placement. Layouts are authored as filleted polygons or figure-eight curves then uniformly resampled; elevation and banking are keyed profiles. Stacked road layers are separated in 3D, and nearest queries use height so an XZ projection cannot pick the wrong road.
- **Route sections and branches.** `sections` partition every track into graph nodes with `next`/`previous` links and a layer tag. `branches` add open alternative routes sampled from the main frames with lateral/lift profiles; branch samples carry explicit main-route progress, route-matched pickups, and their own landmarks. Karts switch to a branch only inside its split corridor and merge near its end.
- **Checkpoints and respawn in 3D.** Gates count only when crossed in order, in the legal direction, within the road width, and within gate height of the gate's 3D center. Respawn restores the full position, yaw, pitch, roll, zeroes space velocity, and keeps section identity through the last-checkpoint progress anchor.
- **Dynamic hazards.** Hazards are deterministic functions of race time (`hazardLateralAt`), so simulation, AI prediction, rendering, and tests all share one source of truth. They are pure lateral sweeps constrained to the road, with optional height offsets in space; collision uses a 3D distance check with a per-kart cooldown, and the visual orb position is read from race state each frame.
- **Landmarks.** `landmarks` place large theme-aware set-pieces (rock/neon arch, windmill, pylon tower, beacon, space gate, station ring) at braking zones and section boundaries without blocking the road.
- **Space handling.** In `mode: 'space'`, `stepSpacePhysics` integrates 3D velocity: thrust along the craft's forward vector, brake assist opposing velocity, exponential drag, a lateral air-brake, bounded yaw, rate-limited pitch/roll attitude assist toward the route frame, and route attraction (weak inside the corridor, stronger outside). Crossing the recovery radius, or staying off-route too long, respawns the craft at its last gate. Projectiles, traps, items, hazards, and checkpoints all use full 3D checks.
- **Checkpoints and laps.** Ten or twelve ordered gates must be crossed in sequence within the gate's width and 3D height; the finish line only counts as a lap after the last gate. Respawning returns to the last passed checkpoint in full 3D (position, yaw, pitch, roll, zero velocity) without advancing the checkpoint or lap state; completing a lap also moves the respawn anchor to the finish line so an early next-lap respawn does not jump backward.
- **Items.** A generic item table drives HUD icons/names and effect rules; projectiles and traps reuse slot pools and are removed after expiry or hit. Shields absorb one hit.
- **Persistence.** Save data uses `slop-kart-save-v1` with schema version 1, field-level sanitization, and an in-memory fallback if localStorage throws or is unavailable.
- **Speed feeling.** Presentation reads physics speed through a smoothed speed-feel state (smoothstep FOV, camera distance/look-ahead, acceleration impulse, boost ignition impulse). Roadside posts, curb stripes, scenery, speed streaks, boost vignette, and layered engine/wind/rumble/boost audio provide motion references. Reduced effects disables shake, streaks, and vignette and softens camera changes.
- **Collision.** `src/game/collision.ts` provides pure circle geometry, swept-circle detection, segment sweep for future barriers, and `resolveKartPair`. Collisions run after physics and before track sampling/checkpoints, split penetration, apply quadratic speed loss on closing contact with a 0.14 s per-pair cooldown, skip finished/invulnerable karts, and emit `kartBump` events. Track limits remain the research-recommended soft boundary (off-road slowdown + respawn), with no hard wall collider.
- **AI collision behavior.** AI karts nudge their target line when a kart is directly ahead and ease their speed cap; sweeper avoidance predicts the hazard's future lateral position and skips hazards on another layer; stuck recovery uses position displacement instead of lap distance and cannot false-trigger at the finish line.
- **Rendering quality.** Low/Medium/High adjust pixel-ratio cap, shadow-map usage/size, scenery density, and particle budget. Reduced effects disables screen shake, speed streaks, and boost vignette and thins particles.
- **Resource lifecycle.** Track geometry, textures, materials, kart models, particles, hazards, landmarks, and speed streaks are disposed when rebuilding the preview or starting a new race.

## Deployment

`npm run build` produces a static site in `dist/`. Vite `base` is set to `./`, which suits this single-page game on GitHub Pages, Netlify, Vercel, or any static subpath without extra rewrite rules.

Suggested flow:

1. `npm run build`
2. `npm run preview` and test locally (desktop + mobile viewport).
3. Deploy `dist/` to the chosen static host (build command `npm run build`, output directory `dist`).

## Known limitations / next steps

- No split-screen/local multiplayer or online leaderboards (matches the research review's out-of-scope choices).
- Fixed control bindings; there is no in-game remapping screen yet.
- Track limits use the soft off-road + respawn policy rather than hard barrier colliders; kart bumps are arcade-readable rather than a full rigid-body simulation.
- Motion blur is intentionally omitted; the speed-feeling research found it did not improve racing-game experience in the cited study.
- Tracks are procedural TypeScript definitions; there is no Blender/editor pipeline yet.
- The new 3D overpass and space level are validated headlessly (geometry report, tests, and the 25-race simulation matrix). Browser screenshot smoke testing and human playtesting for those two tracks are still recommended, and the existing screenshots in `docs/screenshots/` predate the 3D tracks.
- Split-route support covers authored branches with split/merge points (currently one on Orbital Overlap); there is no visual branch editor or multi-branch route planner. Unrestricted six-degree-of-freedom flight remains out of scope, as the research recommends.
- Audio starts only after the first click/tap because of browser autoplay rules; the sound toggle controls the master bus only.
- Real-device mobile frame-time percentiles have not been profiled yet; use Low quality + Reduced effects on weak devices.
- `assets/icon.svg` came with the repository; its provenance is noted in [CREDITS.md](CREDITS.md) and should be confirmed before redistribution.

## Credits

See [CREDITS.md](CREDITS.md) for the asset ledger and dependency licenses.
