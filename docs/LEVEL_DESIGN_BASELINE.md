# Level Design Baseline — 2026-12-22

Generated from `npm run track:report` and `npm run sim:check` after the 3D route, overpass, and guided space implementation. Human playtest notes are still pending.

## Track metrics

| Track | Mode | Length | Width | Target lap | Major corners | Tightest radius | Full-throttle | Passing zones | Longest straight | Elevation | Overpass |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Sunburst Speedway (easy) | ground | 601 m | 14 m | 22 s | 6 | 29.0 m | 75% | 4 | 162 m | 2.2 m | — |
| Clover Bend (medium) | ground | 608 m | 12.5 m | 28 s | 10 | 15.9 m | 47% | 4 | 41 m | 3.5 m | — |
| Neon Ring (hard) | ground | 571 m | 11.5 m | 28 s | 8 | 18.6 m | 38% | 2 | 45 m | 3.2 m | — |
| Skybridge Circuit (medium) | ground | 876 m | 14.5 m | 31 s | 6 | 18.5 m | 75% | 5 | 200 m | 8.0 m | 2 crossings, 7.6 m clearance |
| Orbital Overlap (hard) | space | 1209 m | 18 m | 41 s | 4 | 23.9 m | 84% | 4 | 291 m | 22.0 m | 2 crossings, 10.1 m clearance |

Validation: **Issues: none** on every track. Placements outside road: 0/0/0. Boost pads before sharp corners: 0. Pickup overlaps: 0.

Orbital Overlap branch: `split-high` — 91 m, 11 m wide, minimum radius 18.6 m, maximum frame twist 0.13 rad, 56 m minimum distance from unrelated main-route sections. It runs from main progress 0.425 to 0.49 with a 15 m lateral offset and +7 m lift at the midpoint, carries one boost pad, and merges before checkpoint 6. The low main lane carries two item boxes.

## Identity and rhythm

- **Sunburst Speedway** — Wide desert sweepers linked by two boost straights and a forgiving hairpin. Rhythm: launch straight → top sweeper → boost straight → west hairpin → recovery straight → final corner.
- **Clover Bend** — Meadow switchbacks into an inside pinch, with two corner exits that reward a clean setup. Rhythm: fast approach → left-right switchback → reset straight → inside pinch → wider exit → finish run.
- **Neon Ring** — A midnight technical circuit: drift sweeper entry, tight compound midsection and a final-corner boost decision. Rhythm: high-speed entry → drift sweeper → compound technical → outer sweep → boost decision straight → signature final corner.
- **Skybridge Circuit** — An elevated figure-eight: launch loop, climb to a skybridge overpass, descent, chicane and a return sweep under the bridge. Rhythm: launch loop → climb → skybridge overpass → descent → chicane → underpass return → finish sweep.
- **Orbital Overlap** — Guided low-gravity lap: dock launch, ring climb, overpass, corkscrew, split route, debris slalom, boost corridor and recovery loop. Rhythm: dock launch → ring climb → overpass → corkscrew → split route → debris slalom → boost corridor → recovery loop → station finish.

## Race simulation highlights (Normal / Slop Standard)

| Track | AI finish | Best AI laps | Hazard hits | Respawns | Bumps |
|---|---|---|---|---|---|
| Sunburst Speedway | 3/3 | 19.2–21.6 s | 1 | 0 | 10 |
| Clover Bend | 3/3 | 23.9–25.3 s | 6 | 0 | 8 |
| Neon Ring | 3/3 | 24.5–27.3 s | 9 | 0 | 13 |
| Skybridge Circuit | 3/3 | 30.7–34.3 s | 8 | 0 | 3 |
| Orbital Overlap | 3/3 | 40.8–44.0 s | 4 | 0 | 2 |

Full matrix: 25 simulations (5 tracks × 3 archetypes on Normal + Easy/Hard with the balanced kart) — **0 failures**. Archetype best-lap spread per track: 1.02x–1.14x.

## Open playtest items

- Drive all five tracks at normal and boost, with standard and reduced effects.
- Confirm the first major turn and overpass/gate cues are readable without memorization.
- Check corkscrew camera comfort and split-route readability/clarity (high boost lane vs low item lane) in Orbital Overlap.
- Record lap time, off-road time, respawns, missed checkpoints, collisions, item/boost use, and position changes for a three-lap learning-curve check.
