# Slop Kart — Racing Game Level Design Research

**Reviewed:** 2026-12-22  
**Scope:** track flow, readability, difficulty, corners, overtaking, items, hazards, checkpoints, AI lines, and procedural validation for the browser kart racer.

## 1. Executive summary

A racing-game level is a timed sequence of decisions about speed, steering, risk, visibility, positioning, and recovery. A good track teaches its driving language, creates memorable landmarks, varies player workload, and gives mistakes a fair route back into the race.

The current project has a strong foundation:

- three themed tracks with explicit easy/medium/hard roles;
- closed Catmull-Rom centerlines sampled into shared track data;
- one track width driving road geometry, checkpoints, AI targets, minimap, progress, and respawn headings;
- ordered checkpoints that prevent invalid lap advancement;
- item and boost-pad placements expressed as progress/lateral coordinates;
- tests for closed-loop validity, corner radius, overlap, and nearest-point lookup;
- AI look-ahead steering and corner-speed planning;
- soft boundaries through off-road slowdown and respawn instead of invisible hard walls.

The next priority is not simply adding more track length. It is making each existing track have a distinct driving identity and validating that its difficulty comes from intentional choices rather than accidental tightness, poor sightlines, or inconsistent width.

## 2. Design goals

1. **Readable at speed:** the player can understand the next major turn before it is too late to react.
2. **Short and replayable:** the lap is learnable on the first pass and optimizable by the third.
3. **Distinct identities:** desert sweepers, meadow switchbacks, and neon technical corners ask for different habits.
4. **Fair mistakes:** running wide costs time or position without frequently becoming unrecoverable.
5. **Meaningful lines:** inside, outside, center, item, and recovery lines create tactical choices.
6. **AI-compatible data:** the same centerline supports player movement, opponents, checkpoints, minimap, and respawn.

Do not optimize the current scope for open-world scale, complex branching, simulation-grade elevation, or online user-generated tracks.

## 3. Flow and rhythm

Level-design research describes flow as how it feels to move through a space: straight or curving, slow or fast, simple or complex. In a race, flow is the rhythm between acceleration, anticipation, turn-in, apex, exit, recovery, and the next decision.

Use a lap structure such as:

```text
launch → fast read → braking decision → signature corner → exit acceleration
     → short recovery → new visual idea → technical section → finish payoff
```

If every section is a tight corner, the player never gets a satisfying speed release. If every section is a wide sweeper, steering loses meaning.

### Section roles

| Section | Player experience | Design purpose |
|---|---|---|
| Launch | safe acceleration | teach direction and establish speed |
| High-speed read | mostly full throttle | communicate the next landmark |
| Braking zone | visible decision | reward anticipation |
| Signature corner | memorable challenge | give the track identity |
| Recovery straight | release and overtaking | let players regain speed |
| Technical sequence | repeated steering | test learned skills |
| Finish approach | pressure and visibility | create an emotional payoff |

Straights are punctuation, not empty space. They give players time to accelerate, read landmarks, choose an item line, recover, compare positions, and prepare for the next corner.

## 4. Track metrics

### 4.1 Physics metrics versus design metrics

Physics metrics are facts: kart size, maximum speed, acceleration, turning rate, drift behavior, road width, checkpoint spacing, and camera visibility. Design metrics are guidelines: how much of the next turn should be visible, how often a major decision occurs, and how much room is available for overtaking.

Track metadata should make these choices explicit:

```ts
type TrackDesignMetrics = {
  intendedDifficulty: 'easy' | 'medium' | 'hard';
  targetLapSeconds: number;
  minimumRoadWidth: number;
  averageRoadWidth: number;
  majorCornerCount: number;
  passingZoneCount: number;
  landmarkCount: number;
  boostPadCount: number;
  itemBoxCount: number;
  maximumCurvature: number;
  targetFullThrottleRatio: number;
};
```

### 4.2 Width

Width changes the game mode:

- wide roads support side-by-side racing and forgiving mistakes;
- narrow roads emphasize line precision and make contact more consequential;
- a narrow entry that opens on exit creates commitment and release;
- a wide corner with multiple lines supports overtaking and item play.

Current widths:

| Track | Width | Design role |
|---|---:|---|
| Sunburst Speedway | 14 | widest and most forgiving |
| Clover Bend | 12.5 | medium technicality |
| Neon Ring | 11.5 | tightest and most demanding |

Width alone should not define difficulty. A wide track with blind compound corners can be harder than a narrow track with excellent visibility.

### 4.3 Curvature and corner difficulty

Curvature is a useful difficulty proxy because it predicts steering, speed control, and line correction. Larger radii usually support higher speed; smaller radii demand more slowing or drift. It is only a proxy: entry speed, road width, visibility, camber, opponent pressure, and the following corner all matter.

An approximate local turn angle from the sampled centerline is useful for a design report:

```ts
const a = samples.points[(i - 1 + count) % count];
const b = samples.points[i];
const c = samples.points[(i + 1) % count];
const ab = normalize({ x: b.x - a.x, z: b.z - a.z });
const bc = normalize({ x: c.x - b.x, z: c.z - b.z });
const turn = Math.acos(clamp(ab.x * bc.x + ab.z * bc.z, -1, 1));
```

Smooth the estimate so one noisy sample does not create a false difficulty spike.

### 4.4 Sightlines and anticipation

A sightline is the uninterrupted visual path from the camera to an important target: the next turn, apex, exit, hazard, landmark, or item choice. Players need enough information to form a plan. Blind corners can be exciting, but a severe turn should not be hidden by a prop, crest, fog bank, or effect unless the track deliberately gives the player another warning and recovery option.

Review every major corner:

- Can the player see its direction in advance?
- Is the braking zone visually distinct?
- Does a landmark communicate the turn?
- Do items and hazards appear early enough to be choices?
- Does a narrow section have a visible exit?

### 4.5 Elevation and camber

Elevation changes provide emotional variation, but rapid changes can harm readability and destabilize a simple arcade collision model. Use gentle hills and visual elevation first. Add gameplay-relevant slopes only when they clearly change speed, visibility, or line choice.

On-camber turns can feel empowering; off-camber turns can add difficulty. Both need visual communication through road tilt, surface behavior, and environment.

## 5. Corner vocabulary and racing lines

Use a deliberate mix of:

- **sweeper:** long, high-speed arc;
- **hairpin:** severe direction change and braking test;
- **S-curve:** consecutive direction changes and transition test;
- **compound corner:** multiple apex decisions;
- **opening corner:** opens toward the exit and creates passing room;
- **pinch corner:** tightens at the apex and demands control;
- **kink:** small high-speed direction change.

Avoid repeating the same corner without changing speed, width, landmark, surface, or tactical context.

The ideal line is a design reference, not a demand that players find one exact path. Evaluate each corner by entry speed, braking point, turn-in, apex, exit speed, correction after apex, and how the exit sets up the next corner. A small mistake should usually cost time or position rather than immediately end the race.

Compound corners should have a readable first commitment, a reason to choose one side, a clear exit, and a recovery line. They should not be difficult only because the camera cannot show the next decision.

## 6. Difficulty progression

Use a teach–test–remix structure:

1. Introduce a pattern in a clean context.
2. Test it with a visible constraint.
3. Remix it with speed, items, opponents, or a new visual setting.

Difficulty can come from corner severity, sequence density, road width, sightline length, elevation/camber, surface changes, hazards, item-line risk, recovery opportunities, AI speed, or collision pressure. Increase one or two dimensions at a time so testing can identify the cause of frustration.

The current three-track progression should communicate more than width:

- **Sunburst Speedway:** wide, warm-up sweepers; teaches acceleration, steering, and basic item lines.
- **Clover Bend:** switchbacks and an inside pinch; teaches braking, exit setup, and consecutive-corner reading.
- **Neon Ring:** tighter technical sections; tests drift, line commitment, and recovery under visual pressure.

Test every track with every kart archetype. A speed-focused kart should gain on straights but pay for weak cornering; a handling-focused kart should gain in technical sections without becoming strictly superior everywhere.

## 7. Landmarks and themes

Landmarks are navigation tools. They should be visible on approach, distinct in silhouette or color, and tied to a gameplay beat. Examples include a desert arch before a sweeper, a windmill at a braking zone, a bridge marking a sector, or a neon ring before the technical section.

For a short three-lap track, players should be able to describe the route in a few phrases. That indicates a memorable structure rather than a sequence of interchangeable curves.

Use landmarks at section boundaries, major decisions, and the finish approach. Too few makes the lap hard to remember; too many makes every object equally unimportant.

## 8. Overtaking, items, and shortcuts

### 8.1 Passing zones

An overtaking opportunity needs room, visibility, and enough time for two karts to occupy competing lines. Good locations include the end of a straight, a wide corner entry, a section where a slower line exits poorly, or a tactical item choice.

Do not put the only passing opportunity immediately before a narrow gate or unavoidable hazard. That creates a queue instead of racing.

### 8.2 Multiple lines

Give lines tradeoffs:

- inside: shorter but harder to hit;
- outside: longer but safer or better for exit speed;
- center: good for items or defending position;
- alternate: slower but offers a boost, pickup, or recovery.

A shortcut that is faster and safer than the main route is not a shortcut; it is the mandatory route. Add risk, setup time, missed item access, a difficult turn, exposure to opponents, or limited timing.

### 8.3 Item and boost placement

The current progress/lateral placement model is a good level-design tool. Treat every pickup as a choice:

- center pickup on a straight: safe but contested;
- inside pickup through a corner: shorter line but harder;
- outside pickup: safer approach but costs distance;
- paired pickups: allow different positions to choose;
- recovery pickup after a difficult section: helps a trailing player re-enter the race.

Boost pads should create a setup question rather than free speed. A boost after a clean corner exit is more interesting than a boost that launches players directly into an unreadable turn.

### 8.4 Hazards and recovery

Hazards should be telegraphed by color, shape, sound, animation, or context. They should change the best line or timing, not randomize the race uncontrollably.

Every demanding section needs a recovery story: runoff, soft slowdown, a visible respawn checkpoint, a safe re-entry heading, or a recovery item/boost. The current soft boundary model—off-road slowdown plus respawn after distance/time limits—is appropriate for this arcade game.

## 9. Checkpoints and track validation

Checkpoints should be invisible as code but visible as fair gates or landmarks. Review each for width, orientation, visibility, correct order, spacing, and whether an alternate route can cross it backwards.

Recommended automated checks:

- closed-loop continuity;
- minimum radius / maximum curvature;
- self-intersection and near-overlap;
- minimum road width;
- checkpoint order and spacing;
- items and boost pads inside road bounds;
- separated spawn positions;
- respawn points facing the correct direction;
- no checkpoint inside a barrier or scenery prop;
- low-sightline warnings before major turns.

A development-only report should show:

```text
Track: Neon Ring
Length: ...
Width min/avg: ...
Estimated lap time: ...
Major corners: ...
Tightest radius: ...
Checkpoint spacing min/avg/max: ...
Items/boosts outside road: ...
Self-intersections: ...
Passing zones: ...
```

The report catches accidental geometry problems; it does not replace driving the track.

## 10. AI and level design

AI is part of the track. The sampled centerline should provide stable tangents, curvature or safe-speed data, optional line offsets, passing hints, and recovery points.

An approximate safe speed can be derived from curvature:

```ts
const safeSpeed = Math.sqrt(maxLateralAccel / Math.max(curvature, minCurvature));
const targetSpeed = clamp(safeSpeed * difficultyFactor, minSpeed, kartMaxSpeed);
```

This is a design aid, not a complete vehicle model. AI difficulty should change line quality, braking consistency, recovery time, item timing, and then target speed. Simply making AI faster is more likely to feel unfair.

AI should not have perfect collision avoidance. Small contact is part of racing, but opponents should avoid obvious pinning and recover if progress stops.

## 11. Track-by-track review

### Sunburst Speedway — easy

The wide desert sweepers and 14-unit road are appropriate for a first ride. They should teach acceleration, steering, basic item lines, and the relationship between speed and upcoming turns.

Review risks:

- a single continuous curve may feel repetitive;
- the center line may become the only sensible item/boost route;
- the most important braking or direction change needs a clear landmark;
- the finish approach should be visually memorable.

Suggested rhythm: safe launch → broad sweeper → visible boost straight → landmarked direction change → recovery straight → wide finish corner.

### Clover Bend — medium

The switchbacks and inside pinch can teach line setup, braking, and consecutive-corner reading. The 12.5-unit road supports a clear step up in precision.

Review risks:

- consecutive corners must have readable exits;
- the pinch needs visual warning;
- scenery must not force blind braking;
- the hardest switchback needs a recovery line.

Suggested rhythm: fast approach → left/right switchback → reset straight → inside pinch → wider exit → item choice → finish run.

### Neon Ring — hard

The 11.5-unit road, neon boundaries, and drift-oriented identity support a technical final track. Neon curb contrast can make the narrow route readable at night.

Review risks:

- effects may hide the road edge;
- tightness must come from intentional line/sequence, not invisible traps;
- boost pads must not launch players into unreadable corners;
- at least one visible release or passing section should let players recover;
- reduced-effects mode must preserve route information.

Suggested rhythm: high-speed neon entry → drift corner → visual release → compound technical section → passing/boost decision → signature final corner.

## 12. Playtesting method

### First-lap test

Give a player only the controls. Observe where they first brake, leave the track, identify the next turn, notice items, and become confused after a respawn. Do not coach during the first lap.

### Three-lap test

- Lap 1: learning and survival.
- Lap 2: anticipation and cleaner lines.
- Lap 3: optimization and overtaking.

A successful short track becomes more understandable without becoming trivial.

### Expert-line test

Record line choices, entry/exit speeds, corner cuts, collisions, dominant kart choice, and sections that are never worth contesting. If one exploit wins every lap, formalize it as a costly shortcut or fix the geometry/checkpoint rule.

### Useful local telemetry

Record lap time, off-road time, respawns, checkpoint misses, collisions, item pickups/uses, boost-pad uses, maximum/average speed, position changes, and AI recovery events. Use the data to support design decisions, not to replace playtesting.

## 13. Recommended workflow

1. Write one sentence describing the track experience.
2. Place start, finish, landmarks, recovery areas, and passing zones.
3. Block out the centerline with sparse scenery.
4. Run geometry and placement validation.
5. Drive the blockout at normal speed, boost, and reduced effects.
6. Add items, boosts, hazards, AI offsets, and shortcuts.
7. Add landmarks and art to clarify the route.
8. Test all kart archetypes and AI difficulties.
9. Tune recovery, catch-up, item positions, and shortcut costs.
10. Profile performance and repeat the three-lap test.

## 14. Acceptance criteria

A track is ready when:

- its driving identity can be described in one sentence;
- the first major turn is readable without prior memorization;
- road width and boundaries remain visible at race speed;
- each demanding section has a recovery opportunity;
- each sector has at least one passing or line-choice opportunity;
- item and boost placements create choices rather than mandatory pickups;
- no shortcut advances progress illegally or dominates without a cost;
- checkpoints are ordered, reachable, and legible;
- AI completes repeated laps without getting stuck;
- all kart archetypes remain viable;
- the track is more understandable on lap two than lap one;
- polish does not hide the racing line;
- automated geometry checks pass;
- production and reduced-effects builds remain playable.

## 15. Sources

Primary sources consulted on 2026-12-22:

1. [The Level Design Book: Flow](https://book.leveldesignbook.com/process/layout/flow) — flow, track comparison, and blockout/playtest guidance.
2. [The Level Design Book: Metrics](https://book.leveldesignbook.com/process/blockout/metrics) — player metrics, building metrics, field of view, and measurable constraints.
3. [A Rational Approach To Racing Game Track Design](https://www.gamedeveloper.com/design/a-rational-approach-to-racing-game-track-design) — clipping points, racing lines, lane width, corner difficulty, height variation, and straights.
4. [Racing Level Design: The Rally Case](https://www.gamedeveloper.com/design/racing-level-design-the-rally-case) — landmarks, track identity, road-section length, and routes built around memorable places.
5. [Racing Game Design](https://gamedesignskills.com/game-design/racing/) — track width, cornering, risk, obstacles, and vehicle style.
6. [What makes a circuit likeable...](https://www.sciencedirect.com/science/article/pii/S2451958821000208) — track features, input devices, and player liking.
7. [Effects of view, input device, and track width on video game driving](https://robertxiao.ca/pubs/2011_GI_Steering.pdf) — view, track width, input devices, and driving performance.
8. [Representing and Driving a Race Track for AI Controlled Vehicles](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter39_Representing_and_Driving_a_Race_Track_for_AI_Controlled_Vehicles.pdf) — track representations, racing lines, detours, pickups, and AI path data.
9. [Adaptive user modelling in car racing games](https://pmc.ncbi.nlm.nih.gov/articles/PMC6994227/) — difficulty adaptation, variation, and challenge alignment.
10. [Procedural Track Generation in The Undercut Racing Manager](https://www.the-undercut.com/blog/devlog-001/) — spline sampling, curvature, safe-speed estimates, and deriving visuals from track data.

## 16. Bottom line

Design each track as a sequence of readable decisions with a distinct rhythm. Use width, curvature, sightlines, landmarks, item lines, and recovery space to shape difficulty deliberately. Slop Kart's centerline-based architecture is the right foundation because the same sampled path already powers the road, checkpoints, AI, minimap, and respawn. The next step is adding stronger design metadata and validation so each track's challenge is intentional, measurable, and fun to learn across three laps.
