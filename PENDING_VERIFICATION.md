# Pending Verification & Known Limitations

## Status: Code-complete; automated checks pass; visual and human verification pending

Last updated: 2026-12-22

This document tracks verification that could not be completed in the implementation environment. For the measured baseline, see [docs/LEVEL_DESIGN_BASELINE.md](docs/LEVEL_DESIGN_BASELINE.md).

---

## Completed and verified

### New tracks

1. **Skybridge Circuit** (`id: 'skybridge'`) — [src/track/tracks.ts](src/track/tracks.ts)
   - Elevated figure-eight with a skybridge overpass and a return crossing beneath it.
   - 3 laps, 12 checkpoints, medium difficulty, target lap 31 s.
   - 10 item boxes, 3 boost pads, 2 hazards, 4 landmarks.
   - 876 m long, 14.5 m wide, 6 major corners, tightest radius 18.5 m, 5 passing zones.
   - 2 crossing regions, 8 m skybridge, 7.6 m minimum layer clearance, maximum frame twist 0.02 rad/sample.

2. **Orbital Overlap** (`id: 'orbital'`) — [src/track/tracks.ts](src/track/tracks.ts)
   - Guided low-gravity space circuit with a ring climb, overpass, corkscrew banking, split route, debris slalom, boost corridor, recovery loop and station finish.
   - 3 laps, 12 checkpoints, hard difficulty, target lap 41 s.
   - Main lane: 14 item boxes, 5 boost pads, 3 hazards, 8 landmarks. High branch: 1 boost pad, 2 gate landmarks.
   - 1209 m long, 18 m wide, 4 major corners, tightest radius 23.9 m, 4 passing zones, 22 m elevation range.
   - **True split route**: `split-high` branch (91 m, 11 m wide, min radius 18.6 m) departs at progress 0.425, rises +7 m and shifts 15 m laterally, has its own sampled centerline/progress mapping/boost pad, and merges at 0.49 before checkpoint 6. The wider main low lane carries two item boxes. AI karts choose between the lanes; the minimap draws both.
   - Space mode: 3D velocity, thrust, brake assist, lateral air-brake, bounded yaw, guided pitch/roll, route attraction, recovery radius.

### Automated verification (2026-12-22)

- `npm test` → **84 tests passed** across 11 files, including `tests/overpass.test.ts`, `tests/space.test.ts` and `tests/branch.test.ts`.
- `npm run build` → TypeScript check and Vite production build pass.
- `npm run track:report` → **Issues: none** on all five tracks (geometry, placements, layer clearance, frame twist, branch radius/anchors/placements).
- `npm run sim:check` → **25 simulations, 0 failures**: every track × every archetype on Normal plus Easy/Hard with the balanced kart. All AI finish; 0 respawns; archetype best-lap spread 1.02x–1.14x.

### Environment note

The test runner needs Linux optional binaries under WSL (or Windows optional binaries under Node on Windows). Both sets are currently present in `node_modules`; `package-lock.json` is unchanged.

---

## Pending verification

### 1. Browser visual smoke testing — BLOCKED

**Blocked by:** `Browser control authentication was blocked because the local listener owner could not be verified.` A headless Edge attempt launched from WSL also produced no output, so rendered visuals still need a human browser check.

**Not yet visually verified:**
- Skybridge Circuit: road/frame rendering on the climb, skybridge and underpass, support pillars, layer colors, hazard bands and landmarks.
- Orbital Overlap: space backdrop, checkpoint gate rings, corkscrew banking/roll, the split branch road geometry and merge, branch boost pad, debris slalom, boost corridor, recovery visuals.
- Space camera comfort and gate readability in Reduced effects mode.
- Minimap section colors and branch line on both new tracks.

**Original tracks** were visually checked in earlier sessions; their new hills and banking are covered by geometry/simulation tests but not by a fresh browser pass.

### 2. Screenshots — OUTDATED

`docs/screenshots/` still shows the original three tracks (menu, race, boost, item, neon, results, mobile). Missing:

- Skybridge Circuit showcase and gameplay
- Orbital Overlap showcase, space-mode visuals, corkscrew, split branch
- Updated menu showing all five tracks

Recommendation: capture after visual verification is unblocked.

### 3. Human playtesting — NOT CONDUCTED

Pending checks:
- Three-lap playthrough of Skybridge Circuit and Orbital Overlap.
- Learning-curve assessment over three laps.
- Difficulty-rating confirmation (Skybridge medium, Orbital hard).
- Space-mode usability: thrust/brake/air-brake feel, pitch/roll comfort, recovery clarity.
- Split-route clarity: can players identify and intentionally choose the high boost lane vs low item lane?
- Hazard fairness and boost-pad placement on the new tracks.
- Target lap times: 31 s (Skybridge) and 41 s (Orbital); headless AI best laps are about 28.7–35.4 s and 37.6–45.4 s across archetypes/difficulties.

---

## Known limitations

### Branching scope

Implemented: authored branch routes with split/merge progress anchors, per-branch sampled centerline, 3D nearest-route selection, route-matched pickups/hazards/traps, AI lane preference, minimap branch path, and branch validation.

Not implemented:
- Multiple/concurrent branches or branching graphs beyond a single authored split/merge pair per branch.
- A route editor/visual tool for authoring branches.
- Split-route checkpoint gates inside a branch (branches must sit between main checkpoints).

Current branch: one `split-high` route on Orbital Overlap. Section `next`/`previous` links remain a single closed-route partition; branches are stored separately in `TrackDefinition.branches`.

### Other

- Screenshots predate the 3D tracks and split branch.
- No true six-degree-of-freedom flight mode; the research recommended guided low gravity first.
- The space level's "recovery loop" is the tested checkpoint-recovery behavior, not a separate catch loop road.

---

## How to verify manually

```powershell
cd F:\AI-slop\slop-kart
npm test
npm run build
npm run track:report
npm run sim:check
npm run dev
```

Then open the printed URL and check the items under "Pending verification" above.

---

## Related files

- Track definitions: [src/track/tracks.ts](src/track/tracks.ts)
- 3D centerline/sections/branches: [src/track/centerline.ts](src/track/centerline.ts)
- Track builder: [src/rendering/trackBuilder.ts](src/rendering/trackBuilder.ts)
- Physics: [src/game/physics.ts](src/game/physics.ts)
- Race logic: [src/game/race.ts](src/game/race.ts)
- AI: [src/game/ai.ts](src/game/ai.ts)
- Metrics validation: [src/track/metrics.ts](src/track/metrics.ts)
- Baseline: [docs/LEVEL_DESIGN_BASELINE.md](docs/LEVEL_DESIGN_BASELINE.md)
- Screenshots: [docs/screenshots/](docs/screenshots/)
