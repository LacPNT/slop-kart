# Slop Kart — 3D Overlap and Space-Level Research

**Reviewed:** 2026-12-22  
**Scope:** stacked roads, elevation, 3D route validation, camera readability, and an arcade low-gravity space level.

## Executive summary

The current game is a planar XZ racer: track points, nearest-point queries, road mesh, checkpoints, AI targets, minimap, and respawn all assume `y = 0`. Drawing a second road above the first is therefore not enough. The game must move from a single 2D centerline to a 3D route representation plus a route graph.

Recommended order:

1. Add hills, banking, and gentle elevation while keeping ground handling.
2. Add one deliberate overpass with layer-aware progress and respawn.
3. Add a guided low-gravity space level with 3D velocity, thrust, brake assist, gates, and recovery.
4. Consider unrestricted six-degree-of-freedom flight only as a separate advanced mode.

## 1. 3D track architecture

### Current limitation

The existing `TrackDefinition` uses `Vec2(x, z)` points and the current `TrackSamples` stores XZ tangents/normals. A 2D nearest-point lookup cannot distinguish two roads that share an XZ projection but are separated in Y. It can select the wrong road and cause incorrect off-road state, checkpoint progress, AI steering, minimap position, or respawn.

### Target representation

Use 3D centerline samples with a local frame:

```ts
type TrackSample3D = {
  position: Vec3;
  tangent: Vec3;
  normal: Vec3;
  binormal: Vec3;
  distance: number;
  sectionId: string;
  width: number;
  banking: number;
};
```

The tangent points along the route, the normal is the road's local up direction, and the binormal points across the road. Generate road edges from the binormal rather than assuming the world XZ plane.

For a simple elevated track, derive a frame from world-up. For loops and strong banking, use an explicitly authored up vector or a transported frame so the road does not suddenly twist when the tangent becomes vertical.

### Route graph

Represent the track as sections even when the first track has one closed route:

```ts
type TrackSection3D = {
  id: string;
  points: Vec3[];
  width: number;
  next: string[];
  previous: string[];
  sector: number;
};
```

The graph gives the project room for overpasses, split routes, merges, shortcuts, and space gates. Progress should be based on legal graph transitions, not whichever world point is nearest.

## 2. Designing overlapping roads

### Vertical clearance

For any two non-connected road sections that are close in XZ, validate that their full 3D separation exceeds road thickness, kart height/collider radius, guard rails, and a safety margin. Validate the road meshes, not only their centerlines.

An overpass also needs a visual height language: supports, shadows, distinct road values/colors, visible rails, entry/exit ramps, and a landmark that reveals the crossing before the player reaches it. Two identical gray ribbons at nearly the same screen position will look like a collision bug.

### Layer-aware queries

Every route query should return section identity and vertical error:

```ts
type RouteQuery = {
  sectionId: string;
  sampleIndex: number;
  distanceAlongRoute: number;
  lateral: number;
  verticalError: number;
  tangent: Vec3;
  normal: Vec3;
};
```

Prefer the current section. Search other sections only when the kart is genuinely outside its current corridor. Never select an upper road merely because its XZ projection is closer.

For a normal road corridor, calculate local coordinates using the sample frame:

```text
lateral = dot(kart.position - sample.position, binormal)
height  = dot(kart.position - sample.position, normal)
```

The kart is on the road only when both lateral and vertical errors are within tolerances. Respawn transforms must store full position, forward, up, section ID, and route distance.

### Collision

Keep gameplay colliders separate from render meshes. MDN documents Three.js `Box3` and `Sphere` as useful 3D bounding volumes, but `Box3` is axis-aligned. Use it for broad-phase rejection; use capsules, oriented boxes, spheres, or local-space tests for rotated karts and road barriers.

For stacked roads, gates and barriers must include section identity. A checkpoint on the upper layer must not trigger when the player passes under it.

## 3. Camera and minimap readability

The current rear-follow camera can support elevation if it looks ahead along the route rather than only at the kart. The look-ahead point should be sampled by route distance and section identity.

For overlapping roads:

- use different color/value for upper and lower sections;
- show supports and shadows;
- avoid identical boost pads at the same XZ location on different layers;
- use a layer marker on the minimap or debug HUD;
- preserve enough pitch to show vertical separation;
- avoid rapid camera roll except in an explicitly signaled anti-gravity section;
- use reduced-effects mode without hiding route gates or boundaries.

A top-down minimap collapses layers. The first 3D version should use separate upper/lower line styles, layer colors, or a current-route-only view. A full 3D minimap can come later.

## 4. Space physics choice

NASA describes microgravity as an environment where objects appear weightless while retaining mass and inertia. Spacecraft use separate translation and attitude control: thrust changes velocity, while thrusters or reaction wheels change orientation. A true zero-G vehicle therefore has no automatic road friction, no natural braking, and no guaranteed “down.”

### Recommended: guided low gravity

Use a hybrid arcade model:

- 3D velocity and inertia;
- forward/back thrust;
- yaw with limited pitch/roll;
- lateral air-brake that reduces sideways velocity;
- low but non-zero drag for accessibility;
- weak route attraction near the course corridor;
- 3D gates and beacon arrows;
- recovery thrusters after a missed route.

This preserves the space fantasy while keeping the level raceable. Full six-degree-of-freedom flight should be a separate advanced mode because it needs different controls, camera, AI, minimap, and tutorial design.

### Space vehicle state

```ts
type SpaceVehicleState = {
  position: Vec3;
  velocity: Vec3;
  orientation: Quaternion;
  angularVelocity: Vec3;
  thrustInput: number;
  brakeInput: number;
  steerInput: Vec2;
  routeDistance: number;
  gateIndex: number;
};
```

At each fixed step, thrust changes velocity in the vehicle's forward direction, brake assist opposes velocity, drag prevents infinite drift, and position integrates velocity. Clamp maximum speed and angular velocity for an arcade result.

Guided attraction should be subtle during normal racing and stronger only inside a recovery radius. It should be visible through rails, arrows, or an energy corridor so the player understands why the craft is being redirected.

## 5. Space-level design

Use a limited vocabulary and introduce one spatial idea at a time:

- orbital ring for controlled turning;
- vertical climb for Y movement;
- split high/low gate for route choice;
- corkscrew for banking and orientation assist;
- asteroid slalom for lateral correction;
- tunnel/portal for strong route framing;
- boost corridor for an open speed payoff;
- recovery gate for missed checkpoints.

Space has fewer natural scale references, so use large planets/moons, station rings, colored beacon towers, cables, holographic arrows, starfield parallax, and sector labels. The environment should communicate direction and scale without hiding the legal route.

### Suggested level: Orbital Overlap

1. Dock launch: stable artificial gravity and a wide route.
2. Ring climb: gentle Y rise with visible supports.
3. First overpass: upper route crosses the launch lane.
4. Debris slalom: slow moving visual obstacles.
5. Split gate: high route is faster/narrower; low route is wider and has an item.
6. Corkscrew tunnel: limited roll with horizon assist.
7. Boost corridor: long open section with strong speed feedback.
8. Recovery loop: catches missed gates and returns to the final approach.
9. Station finish: a large 3D finish gate visible from far away.

The first section should behave close to a normal elevated road. Increase inertia only after the player has learned the visual language.

## 6. AI and checkpoints

AI should target a look-ahead point in 3D and use the same thrust, braking, and rotation limits as the player. Its state machine should be:

```text
follow gate → align approach → thrust → brake/turn → pass gate
       ↓ missed gate / low progress
recover to route corridor → re-enter → continue
```

3D checkpoints need center, forward direction, width, height, depth, section ID, approach direction, and recovery radius. A gate counts only when crossed in order and from the legal direction. This prevents an upper gate from being triggered through a lower tunnel or by a shortcut across the wrong layer.

## 7. Implementation roadmap

### Phase A — 3D data foundation

- Add `Vec3` track points with a compatibility adapter for planar tracks.
- Generate 3D samples with tangent, normal, binormal, distance, section ID, and width.
- Build road geometry from local frames.
- Add 3D checkpoint and respawn transforms.
- Keep current ground handling constrained to the road corridor.

**Exit:** an existing track can have a gentle hill or bank without breaking laps, AI, minimap, or respawn.

### Phase B — one overpass

- Add two sections with a deliberate vertical crossover.
- Add layer-aware nearest-route queries.
- Add vertical-clearance and 3D mesh intersection validation.
- Add supports, layer colors, and a layer-aware minimap.

**Exit:** the player can drive over and under the same XZ region without progress jumps or wrong-layer respawns.

### Phase C — guided space handling

- Add 3D velocity and fixed-step thrust.
- Add brake assist, drag, rotation limits, and horizon assist.
- Add route attraction and recovery gates.

**Exit:** a player can complete one space lap without getting permanently lost while still feeling inertia.

### Phase D — Orbital Overlap content

- Add the ring climb, overpass, split route, slalom, corkscrew, boost corridor, and recovery loop.
- Add space AI, audio, beacons, and reduced-effects visuals.

**Exit:** the level has a distinct identity, readable route, fair recovery, and repeatable AI completion.

## 8. Validation checklist

- road ribbon has no 3D self-intersection;
- overpass clearance exceeds kart and rail height;
- local frames do not flip or twist unexpectedly;
- minimum road width is respected;
- checkpoints are ordered by route graph, not nearest world position;
- separate layers cannot trigger each other's gates;
- minimap identifies upper/lower route sections;
- respawn preserves section identity, height, orientation, and progress;
- AI never targets a physically close but unreachable section;
- thrust changes velocity in vehicle-forward direction;
- brake assist works without ground friction;
- angular velocity stays bounded;
- missed gates cause visible recovery rather than permanent drift;
- restart clears velocity, orientation, route progress, and effects;
- reduced effects keeps gates and route boundaries visible.

## 9. Performance constraints

Use sampled road ribbons, instanced station lights/debris/stars, pooled particles, simplified collision proxies, visibility toggles for distant scenery, capped pixel ratio, and no per-frame vector allocations in hot loops. The space level should be visually rich through color, scale, fog, and instancing rather than thousands of unique meshes.

## 10. Sources

Primary sources consulted on 2026-12-22:

1. [NASA: What Is Microgravity?](https://www.nasa.gov/learning-resources/for-kids-and-students/what-is-microgravity-2/) — microgravity, floating objects, free fall, and inertia.
2. [NASA: Guidance, Navigation, and Control](https://www.nasa.gov/smallsat-institute/sst-soa/guidance-navigation-and-control/) — translational control, attitude control, thrusters, and pointing.
3. [NASA: Thrusters and Spinning Wheels](https://howthingsfly.si.edu/flight-dynamics/thrusters-and-spinning-wheels) — spacecraft rotation and velocity control.
4. [The Level Design Book: Flow](https://book.leveldesignbook.com/process/layout/flow) — movement flow, track variation, and blockout/playtesting.
5. [Racing Game Design](https://gamedesignskills.com/game-design/racing/) — width, cornering, camber, obstacles, and 3D track authoring.
6. [MDN: Bounding volume collision detection with Three.js](https://developer.mozilla.org/en-US/docs/Games/Techniques/3D_collision_detection/Bounding_volume_collision_detection_with_THREE.js) — `Box3`, spheres, transforms, and collision helpers.
7. [Three.js Box3 documentation](https://threejs.org/docs/pages/Box3.html) — axis-aligned 3D bounding boxes.
8. [Three.js documentation index](https://threejs.org/docs/index.html?q=CatmullRomCurve3) — 3D curves, `TubeGeometry`, quaternions, and transforms.
9. [Representing and Driving a Race Track for AI Controlled Vehicles](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter39_Representing_and_Driving_a_Race_Track_for_AI_Controlled_Vehicles.pdf) — route representation, racing lines, detours, and AI path data.
10. [Racing Level Design: The Rally Case](https://www.gamedeveloper.com/design/racing-level-design-the-rally-case) — landmarks, route identity, and road-section pacing.

## Bottom line

Road overlap is a route-identity problem as much as a mesh problem. Move from 2D points to 3D samples and a route graph, then validate clearance and layer-aware progress. For space, use guided low gravity first: inertia, thrust, air-braking, route attraction, gates, and recovery. That creates a convincing 3D/space identity without sacrificing the readable, replayable racing loop.
