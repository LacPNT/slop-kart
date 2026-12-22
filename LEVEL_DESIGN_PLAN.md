# Level Design Implementation Plan

## Goal

Shape each lap into a short, readable sequence of driving decisions. Preserve three distinct track identities while improving anticipation, line choice, passing, recovery, AI behavior, and measurable design validation. This plan is based on [RACING_LEVEL_DESIGN_RESEARCH.md](RACING_LEVEL_DESIGN_RESEARCH.md).

## Current foundation

The game already has three redesigned tracks, sampled centerlines, track design metadata, sweeping hazards, item and boost placements, AI racers, automated geometry checks, a track report, and a headless race simulation. Work should now validate and tune these elements together rather than add track length for its own sake.

## Phase 1: Validate the current course blockouts

- Run `npm run track:report`, `npm run sim:check`, and the test suite; record current metrics and failures.
- Drive all tracks at normal speed and boost, with standard and reduced effects enabled.
- Review the first major turn, landmark visibility, checkpoint approach, hazard warning, and recovery after a miss.
- Confirm the README's one-sentence identity and rhythm for each track match the actual drive.

**Milestone:** Each track has a documented baseline and a short list of specific readability or fairness fixes.

## Phase 2: Improve flow, sightlines, and landmarks

- Keep the flow rhythm intentional: launch, high-speed read, braking decision, signature corner, exit acceleration, recovery, technical section, finish payoff.
- Add or reposition a small number of distinctive landmarks at section boundaries and major decisions.
- Ensure tight corners and hazards are telegraphed early enough to react to at race speed.
- Check that boost pads do not feed directly into unreadable turns.
- Make sure reduced-effects mode retains road-edge and hazard information.

**Milestone:** A first-time player can anticipate the next major turn and describe the lap's route after a few runs.

## Phase 3: Make lines and passing meaningful

- For each sector, identify the inside, outside, center, pickup, and recovery lines.
- Ensure passing zones have enough width, visibility, and approach time for side-by-side karts.
- Place paired or offset items where different positions create real tradeoffs.
- Give shortcuts a cost in risk, setup, time, item access, or exit quality.
- Avoid placing the only passing opportunity before a narrow gate or unavoidable hazard.

**Milestone:** Each track supports at least two deliberate passing or line-choice opportunities without one route dominating every lap.

## Phase 4: Tune hazards and recovery

- Keep hazard timing predictable and telegraph each sweep with visual/audio cues.
- Verify hazards change line or timing choices without making outcomes feel random.
- Test Bubble Shield interaction and AI avoidance at every difficulty.
- Add or adjust runoff, soft slowdown, recovery heading, or recovery pickups where a demanding section lacks a fair return path.
- Check that respawns cannot skip checkpoint order or put a kart into a hazard.

**Milestone:** Mistakes cost time or position, but players can recover and rejoin the race reliably.

## Phase 5: Align AI with track design

- Use centerline tangent and curvature data to plan speed and look-ahead.
- Add optional line offsets or passing hints for item routes and overtaking zones.
- Tune difficulty through line quality, braking, item timing, and recovery first; use speed differences only after those are fair.
- Test all kart archetypes on every track and difficulty.
- Use race simulation to catch stalls, excessive collisions, missed hazards, and impossible completion times.

**Milestone:** AI finishes repeatable races, contests space without pinning the player, and each kart archetype remains viable.

## Phase 6: Playtest the three-lap learning curve

- First lap: observe learning, braking, confusion, missed pickups, and recovery.
- Second lap: check that players anticipate turns and choose cleaner lines.
- Third lap: check for optimization, overtaking, and meaningful risk decisions.
- Record lap time, off-road time, respawns, missed checkpoints, collisions, item use, boost use, speed, and position changes.
- Fix exploits and frustrating bottlenecks, then repeat the same test.

**Milestone:** The track becomes more understandable and strategically interesting over three laps.

## Track-specific targets

### Sunburst Speedway — easy

- Preserve the wide, forgiving desert sweeper identity.
- Teach acceleration and item lines before its landmarked direction change.
- Use the boost straight as a visible setup and passing opportunity.
- Give the finish approach a clear visual payoff.

### Clover Bend — medium

- Preserve the switchback and inside-pinch identity.
- Make each switchback exit visible before turn-in.
- Warn clearly for the pinch and provide a recovery line.
- Use the reset straight and exit sweeps for passing and item choices.

### Neon Ring — hard

- Preserve its drift-focused technical identity and narrowest road.
- Keep neon effects from obscuring road edges or hazard cues.
- Follow demanding compounds with a readable release or passing section.
- Make the final boost decision visible and avoid launching players into a blind turn.

## Acceptance criteria

- Every track has a distinct one-sentence identity and intentional rhythm.
- The first major turn is readable without memorization.
- Demanding sections have warning and a recovery story.
- Every track offers multiple viable lines and at least two passing zones.
- Items and boosts create choices rather than mandatory routes.
- Hazards remain fair and readable with reduced effects enabled.
- Checkpoints, respawns, geometry, and placements pass automated validation.
- AI completes repeated laps and all kart archetypes remain competitive.
- Track report, simulation, tests, and production build pass.

## Implementation status (2026-12-22)

### Automated checks

- `npm run track:report` → all five tracks pass with no issues (length, width, corners, radii, passing zones, placements, elevation, sections, overpass clearance, frame twist).
- `npm test` → all suites pass, including new `tests/overpass.test.ts` and `tests/space.test.ts`.
- `npm run sim:check` → 25 headless races (every track × every archetype on Normal, plus Easy/Hard with the balanced kart) finish with zero failures; archetype best-lap spread is 1.02x–1.14x per track.
- `npm run build` → typecheck and production build pass.

### Phase status

- **Phase 1 — baseline:** automated baseline recorded in [docs/LEVEL_DESIGN_BASELINE.md](docs/LEVEL_DESIGN_BASELINE.md). Human driving review at normal/boost with reduced effects is still pending.
- **Phase 2 — flow, sightlines, landmarks:** implemented. Landmarks mark section boundaries, boost pads are validated against sharp corners, and space gates/rails remain visible in reduced-effects mode.
- **Phase 3 — lines and passing:** implemented on the original tracks; the new Skybridge Circuit has 5 passing zones, and Orbital Overlap has 4 plus a true split route (high boost lane vs low item lane).
- **Phase 4 — hazards and recovery:** implemented. Sweeper cycles are deterministic and telegraphed; Bubble Shield absorbs one hit; space recovery returns to the last gate; ground respawn cannot place a kart into a hazard (checkpoint anchor).
- **Phase 5 — AI alignment:** implemented. AI uses 3D tangents/curvature, layer-aware hazard avoidance, and the same thrust/brake/rotation limits as the player in space. All archetypes finish every track in simulation.
- **Phase 6 — three-lap learning curve:** automated completion is verified; human three-lap playtest metrics remain pending.

### 3D roadmap status

- **Phase A — 3D data foundation:** complete (3D samples, tangent/up/binormal frames, banking, elevation, 3D checkpoints and respawn transforms).
- **Phase B — one overpass:** complete (Skybridge Circuit, two route crossings, 8 m bridge, 7.6 m minimum layer clearance, layer-aware queries, supports, layer colors, layer-aware minimap).
- **Phase C — guided space handling:** complete (3D velocity/thrust, drag, brake assist, lateral air-brake, bounded yaw, pitch/roll attitude assist, route attraction, 3D gates, recovery radius).
- **Phase D — Orbital Overlap content:** complete (dock launch, ring climb, overpass, corkscrew banking, true split route with a separate high branch and low lane, debris slalom, boost corridor, recovery loop, station finish, space AI, checkpoint gates, reduced-effects visibility). Branch routes are authored through `TrackDefinition.branches` with split/merge progress anchors, a per-branch sampled centerline, progress mapping, route-matched pickups, AI lane choice, and a branch path on the minimap.

