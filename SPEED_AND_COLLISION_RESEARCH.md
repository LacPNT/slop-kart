# Slop Kart — Speed Feeling and Car Collision Research

**Reviewed:** 2026-12-22  
**Scope:** perceived speed, acceleration feedback, camera/audio/effects, and arcade kart-to-kart collision design for the existing browser game.

## 1. Executive summary

Speed feeling is not the same thing as the numeric speed value. A kart can move quickly in world units and still feel slow if the camera has no nearby reference objects, the road has little texture flow, acceleration is flat, or the audio/effects do not react to changes. Conversely, a modest speed can feel exciting when the camera, road edges, scenery, sound, particles, and acceleration all provide consistent cues.

The current game already has a good foundation:

- speed-dependent camera distance and height;
- speed-dependent field of view;
- a larger FOV and camera distance during boost;
- engine audio driven by speed ratio;
- drift smoke, off-road dust, boost flames, and hit shake;
- fixed-step movement and a speed cap;
- projectile/trap hit reactions and respawn invulnerability.

The main collision gap is explicit in the current README: karts pass through each other. That is acceptable for the first playable loop, but adding car-to-car collision requires more than an overlap check. The implementation needs a policy for side-by-side contact, head-on contact, rear-ending, corner cutting, finishers, invulnerability, and repeated contact across multiple simulation steps.

Recommended direction:

1. Tune speed feeling with road/scenery flow, camera composition, engine pitch, acceleration response, and restrained effects before adding heavy motion blur.
2. Add forgiving 2D rounded-rectangle or capsule-like kart colliders in the gameplay layer, not mesh-mesh collision in Three.js.
3. Use a broad phase, a narrow phase, positional separation, and a short contact cooldown/impulse limit.
4. Keep collision consequences arcade-readable: brief shove, speed loss based on impact, optional small stun, and no permanent race derailment.

## 2. What research says about perceived speed

### 2.1 The strongest cue is relative motion

Players infer speed from how quickly nearby features move through the view. Road markings, curbs, barriers, posts, trees, and other karts are reference frames. A uniform sky or distant background cannot communicate speed as effectively because it changes slowly and gives little parallax.

The practical result is more important than the absolute speedometer number:

- place readable edge markers at regular intervals;
- expose road texture and curb movement near the camera;
- use scenery with different distances so near objects move faster than far ones;
- preserve enough contrast for the player to see movement without hiding the racing line;
- increase the density or animation rate of nearby cues during boosts.

The current procedural track should therefore be judged at driving height, not only from its preview camera. A track with sparse scenery may need repeated low-cost posts, banners, curb stripes, or ground streaks to create motion reference.

### 2.2 Acceleration is more noticeable than steady speed

A camera that follows a vehicle at a constant rate removes much of the visual evidence that the vehicle is moving. Acceleration, braking, passing scenery, camera distance changes, and engine pitch changes restore that evidence.

Use a separate presentation signal for acceleration:

```ts
const acceleration = (speed - previousSpeed) / dt;
const speedRatio = Math.min(1, Math.abs(speed) / maxSpeed);
const accelRatio = clamp(acceleration / expectedMaxAcceleration, -1, 1);
```

Use `speedRatio` for sustained effects and `accelRatio` for transient effects. Do not make FOV oscillate from raw frame-to-frame acceleration; smooth it or apply a short impulse that decays over time.

### 2.3 FOV is an effective but risky speed cue

Research on 3D racing games has studied geometric FOV, motion blur, and camera altitude as ways to increase perceived camera velocity. The useful takeaway for this project is that FOV and camera composition are controllable speed-feeling parameters; motion blur should not be treated as a guaranteed improvement.

The current camera uses approximately:

```text
base FOV: 66°
speed contribution: up to +7°
boost contribution: +6°
camera distance: 8.6 + speedRatio × 1.3 + boost distance
```

That is a sensible starting range. Do not keep widening the FOV indefinitely. Excessive FOV can make the kart appear small, distort corners, and cause discomfort. Tune a normal race, a boost, a sharp turn, and a narrow section separately.

Recommended FOV function:

```ts
const normalFov = 66;
const speedFov = 7 * smoothstep(0.15, 1, speedRatio);
const boostFov = boosting ? 4 : 0;
const targetFov = normalFov + speedFov + boostFov;
```

Use a lower boost increment if the wider view makes the track harder to read. The goal is not “maximum distortion”; it is a clear contrast between cruising and acceleration.

### 2.4 Camera distance and look-ahead

Moving the camera slightly farther back at speed gives more visible road and makes nearby scenery cross the screen faster. Looking a few meters ahead of the kart gives the player time to read corners. Both changes should be damped to avoid a camera that feels detached or rubbery.

The current camera already follows this pattern. Future tuning should add:

- a small look-ahead increase at speed;
- reduced look-ahead during reverse;
- corner-aware camera behavior that does not hide the inside curb;
- a motion-comfort option to reduce camera distance/FOV changes;
- no camera shake for ordinary high speed.

Camera shake is best reserved for impact, boost ignition, landing, or a brief drift bump. Continuous shake makes the road harder to read and can make a fast game feel unpleasant rather than fast.

### 2.5 Motion blur is optional, not foundational

Motion blur can be implemented as a post-processing effect using velocity information, but a racing-game study found that simulated motion blur did not improve objective performance or subjective player experience even though players could detect it. For this low-poly browser racer, motion blur should be a low-priority optional effect.

Prefer cheaper speed cues first:

- road-edge flow;
- animated boost streaks;
- dynamic camera distance and FOV;
- engine pitch and wind layer;
- stronger particles during acceleration;
- a short boost vignette or edge streak, disabled in reduced-effects mode.

## 3. Speed-feeling system for Slop Kart

### 3.1 Separate simulation from presentation

The physics value `k.speed` is authoritative. Presentation reads it and derives smoothed values. Effects must never feed back into movement unless they are an explicit gameplay mechanic such as a boost.

```text
Physics speed / acceleration
        ↓
Speed presentation state
  - smoothed speed ratio
  - acceleration impulse
  - boost strength
  - surface state
        ↓
Camera / audio / particles / UI / shaders
```

Suggested presentation state:

```ts
type SpeedFeelState = {
  speedRatio: number;
  smoothSpeedRatio: number;
  acceleration: number;
  accelImpulse: number;
  boostStrength: number;
  surface: 'road' | 'offroad' | 'boostPad';
};
```

### 3.2 Cue matrix

| Cue | Driven by | Normal behavior | Boost behavior | Reduced effects |
|---|---|---|---|---|
| FOV | smoothed speed + boost | modest widening | short additional widening | keep a smaller range |
| Camera distance | smoothed speed | slightly farther back | small extra distance | keep distance change |
| Look-ahead | speed | more road ahead | slightly more | unchanged or reduced |
| Engine pitch | speed ratio + throttle | rises smoothly | higher pitch/extra layer | keep audio if enabled |
| Wind layer | speed ratio | fades in at high speed | stronger | optional |
| Road streaks | speed + surface | subtle near edges | brighter/faster | off or low density |
| Dust | off-road + speed | more at high speed | not usually needed | low density |
| Exhaust | boost | off/idle | visible and pulsing | static glow or off |
| Shake | impact event | none | short ignition bump | off |
| Speed lines | speed/boost | none or subtle | short burst | off |

Avoid making every cue peak at exactly the same threshold. Layered cues feel more natural when the engine rises continuously, FOV changes gradually, and boost-only effects trigger at a distinct event.

### 3.3 Road and scenery cues

The cheapest high-value speed effect may be better scenery placement rather than post-processing. Add repeated assets with spacing based on track distance, not world-axis coordinates. Example cue candidates:

- alternating curb blocks;
- small roadside flags;
- fence posts;
- low-poly rocks or shrubs;
- painted road dashes;
- short translucent streaks that animate backward during boost.

Use `InstancedMesh` for repeated static objects. Make the nearest 20–40 meters visually rich enough to show flow, and let distant scenery be sparser to preserve performance.

### 3.4 Audio as speed feedback

The current engine audio is driven by speed ratio, which is correct. Improve it by separating:

- engine RPM/pitch from actual speed;
- throttle load from speed;
- boost layer from engine;
- surface noise from road/off-road state;
- impact sound from collision impulse.

An engine should pitch up when accelerating and settle slightly when coasting at the same speed. This communicates effort and makes a boost feel like a state change rather than just a higher number.

Do not make the audio clip or alias when the speed cap is reached. Clamp the normalized parameter, smooth it, and keep a small variation in engine tone or filtered noise.

## 4. Collision design goals

Car collision in an arcade racer is a gameplay tool, not a demand for perfect real-world physics. The collision system should:

- prevent karts from visibly occupying the same space;
- communicate contact immediately;
- preserve steering control;
- avoid trapping the player against an opponent or wall;
- avoid changing checkpoint/lap progress accidentally;
- remain stable at high speed;
- behave consistently for player and AI;
- cost little enough to run every fixed simulation step.

Do not use Three.js rendered meshes as the source of truth. Visual models include wheels, flames, shields, and decorative geometry that should not affect gameplay. Use simple 2D footprints on the XZ plane and keep collision state in plain TypeScript.

## 5. Collision layers

Use collision categories so every object does not collide with everything:

| Layer | Should collide with | Notes |
|---|---|---|
| Kart body | kart body, solid barriers, special hazards | gameplay footprint only |
| Track boundary | kart body, projectiles if desired | road-edge handling may remain a separate system |
| Item pickup | kart body | current radius pickup is adequate |
| Projectile | kart body | current radius test is adequate for small projectiles |
| Trap | kart body | current radius test is adequate for a stationary effect |
| Particles/visuals | nothing | never use visual particles for collision |

Separate “solid collision” from “trigger overlap.” Pickup boxes, boost pads, checkpoints, traps, and projectile hits are triggers. They should not push the kart unless their gameplay design explicitly says so.

## 6. Kart collider options

### 6.1 Circle / sphere footprint

Represent each kart by a circle in XZ:

```ts
const dx = b.x - a.x;
const dz = b.z - a.z;
const minDistance = a.radius + b.radius;
const overlap = minDistance * minDistance - (dx * dx + dz * dz);
```

Advantages:

- very cheap;
- rotation independent;
- stable when karts are nearly parallel;
- easy to depenetrate.

Disadvantage: a circle makes the kart feel wider at the front/back than it visually is.

This is a good first implementation for Slop Kart because the existing physics is a 2D XZ simulation and the karts are small arcade bodies.

### 6.2 Capsule footprint

A capsule is a line segment plus radius and fits a long kart better than a circle. It is still rotation-aware and forgiving. Use it if circle collisions allow obvious nose-to-side overlaps or if the kart body becomes visibly longer.

### 6.3 Oriented rectangle (OBB)

An oriented bounding box follows the kart's heading and provides more accurate side/front/back contact. A separating-axis test can be used for two oriented rectangles, but it is more work and more sensitive to numerical edge cases.

Use OBB only if circle/capsule colliders produce visible errors that players notice. Do not start with mesh-vs-mesh collision. The Three.js/MDN bounding-volume guidance supports using simple bounding volumes, while Three.js's `Box3` is axis-aligned and therefore not a direct solution for rotated kart bodies.

### 6.4 Recommendation

Start with a circle or capsule collider in `race.ts` or a new pure `collision.ts` module:

```ts
type KartCollider = {
  x: number;
  z: number;
  heading: number;
  radius: number;
  halfLength?: number;
};
```

Keep `radius` smaller than the full visual width if necessary. Arcade collisions are often better when the collider is forgiving rather than technically exact.

## 7. Collision detection pipeline

### 7.1 Broad phase

Do not test every kart against every scenery object or every pair of world triangles. For four karts, pairwise testing is trivial, but the architecture should still separate broad and narrow phases.

Broad-phase options:

- a maximum-distance squared check for kart pairs;
- spatial grid cells if the game later has many moving objects;
- track-index buckets based on nearest sampled track node.

The current race has four karts, so the first version can simply test each unique pair once per fixed step.

### 7.2 Narrow phase for circle colliders

For two circles:

```ts
const dx = b.x - a.x;
const dz = b.z - a.z;
const distSq = dx * dx + dz * dz;
const minDist = a.radius + b.radius;

if (distSq < minDist * minDist) {
  const dist = Math.sqrt(Math.max(distSq, 1e-8));
  const nx = dx / dist;
  const nz = dz / dist;
  const penetration = minDist - dist;
  // resolve overlap and apply a small impulse along (nx, nz)
}
```

When `distSq` is almost zero, use a deterministic fallback normal based on the kart IDs or headings. Never divide by zero.

### 7.3 Positional correction

First separate bodies so they no longer overlap. Split the correction between the karts, or move the player more gently if the design prioritizes player control:

```ts
const correction = penetration * 0.52;
a.x -= nx * correction;
a.z -= nz * correction;
b.x += nx * correction;
b.z += nz * correction;
```

Clamp maximum correction per step. A huge correction can teleport a kart through a boundary or checkpoint. If the overlap is extreme, depenetrate, reduce speed, and let the normal respawn/off-road logic handle recovery.

### 7.4 Velocity/heading response

The current vehicle model stores scalar forward speed and heading rather than a full velocity vector. That is enough for a soft arcade shove:

1. Compute the contact normal.
2. Compute each kart's forward vector.
3. Measure relative motion along the contact normal.
4. Apply a bounded speed change and lateral shove.
5. Clamp speeds to their normal/boost limits.

For a more convincing response, add a derived XZ velocity for the collision step:

```ts
const velocity = {
  x: Math.sin(k.heading) * k.speed,
  z: Math.cos(k.heading) * k.speed,
};
```

Then calculate relative normal velocity:

```ts
const relX = vb.x - va.x;
const relZ = vb.z - va.z;
const closingSpeed = relX * nx + relZ * nz;
```

Only apply a bounce impulse when `closingSpeed` indicates the karts are moving into one another. If they are already separating, resolve penetration but do not add another kick.

## 8. Arcade collision response

### 8.1 Soft bump baseline

For normal side-by-side contact:

- separate the karts;
- apply a small lateral shove;
- reduce speed by 2–8% depending on closing speed;
- emit a short bump sound and tiny spark/dust effect;
- do not stun or spin the player.

For a faster rear-end or head-on contact:

- separate the karts;
- reduce the victim's speed more strongly;
- add a short heading deflection or lateral displacement;
- optionally apply a very short 0.1–0.25 s wobble, not a full item stun;
- apply a contact cooldown to avoid repeated damage every fixed step.

### 8.2 Impact magnitude

Define a normalized impact amount:

```ts
const impact = clamp((closingSpeed - MIN_CLOSING_SPEED) / IMPACT_SPEED_RANGE, 0, 1);
const speedLoss = lerp(0.02, 0.18, impact * impact);
```

Use a nonlinear curve so gentle rubbing barely matters while a fast hit is obvious. Cap the maximum loss. Item hits should remain stronger and more legible than ordinary body contact.

### 8.3 Do not let collisions create a lock

Common lock scenarios:

- two karts face each other and repeatedly bounce in place;
- an AI pins the player against a wall;
- the player is pushed across a checkpoint by a collision;
- a collision correction pushes a kart off-road and triggers an immediate respawn;
- a karts' collider remains overlapping after one correction because the next solver runs with a reversed normal.

Mitigations:

- use a small separation bias;
- do not apply impulses when bodies are separating;
- cap repeated contact impulses with a 0.08–0.2 s pair cooldown;
- apply stronger recovery to AI than to the player if an AI becomes stuck;
- never advance checkpoints from collision movement alone;
- re-run track sampling after correction and let off-road logic decide whether a reset is needed;
- if a pair remains overlapped for several steps, move each kart along its last valid track direction rather than continuing to bounce.

## 9. High-speed tunneling

At high speed, a kart can move from one side of a thin object to the other between fixed steps. This is tunneling. Unity's continuous-collision documentation describes sweep-based and speculative approaches for preventing fast bodies from passing through objects.

For this game, use the least complex solution that works:

1. Keep the fixed step at 1/60 s.
2. Limit maximum kart speed and collision correction.
3. Test collision paths at boost speed.
4. For thin barriers or projectiles, sweep a circle/segment from previous to new position.
5. Use thicker gameplay barriers than their decorative mesh suggests.

For kart-to-kart contact, store the previous XZ position before physics and perform a swept broad-phase test. If a fast player crosses an opponent in one step, resolve at the earliest approximate point along the segment, then apply the soft bump.

## 10. Collision with track boundaries

The current game uses centerline distance/lateral offset to classify road and off-road. That is useful for respawn and surface speed but is not the same as a physical wall.

Choose a boundary policy per track:

### Soft boundary

- entering the edge slows the kart;
- steering remains possible;
- going too far or staying too long respawns;
- no hard wall solver.

This is the current game's forgiving behavior and is appropriate for an arcade kart racer.

### Hard barrier

- a barrier collider blocks or redirects the kart;
- use simple edge segments or capsules derived from the track samples;
- apply a capped bounce or tangent slide;
- keep a soft off-road escape path where appropriate.

Do not combine a hard barrier, strong off-road slowdown, and immediate respawn without testing. That combination can make a small mistake feel like a complete loss of control.

## 11. Collision events and feedback

Collision code should emit a semantic event, not directly manipulate the renderer:

```ts
type CollisionEvent = {
  type: 'kartBump' | 'barrierHit' | 'projectileHit' | 'trapHit';
  aId: number;
  bId?: number;
  impact: number;
  x: number;
  z: number;
};
```

Presentation can then choose:

- audio volume/pitch;
- camera shake amount;
- sparks or dust;
- UI toast only for major hits;
- shield flash if a shield absorbs the impact.

Ordinary kart bumps should be frequent but quiet. If every nudge creates a large shake and message, the race becomes noisy and the player loses the distinction between a bump and an item hit.

## 12. AI collision behavior

AI should use the same collision solver as the player, but its recovery policy can be more forgiving:

- avoid steering directly into a kart when an alternate line is available;
- reduce target speed when another kart occupies the next few meters;
- use a side offset or passing lane;
- detect low progress after 1.5–2.5 seconds;
- depenetrate and respawn if stuck;
- never let AI collision handling advance a checkpoint illegally.

Do not give AI perfect collision avoidance. Small contact is part of racing. The goal is to prevent obvious pinning and deadlocks, not make opponents ghost through the player.

## 13. Recommended implementation for the current codebase

### Stage A — speed-feeling tuning

The existing `Game.updateCamera()` already has speed-dependent distance, height, FOV, and boost changes. Keep that foundation and add a small presentation module that tracks previous speed and derives acceleration impulse.

Candidate changes:

- smooth FOV from `speedRatio` rather than reacting directly to frame speed;
- add a subtle look-ahead increase at high speed;
- add a separate boost ignition impulse;
- add a wind audio layer based on speed ratio;
- increase nearby road-edge/scenery flow during boost;
- keep ordinary high-speed camera shake at zero;
- use the existing `reducedEffects` setting to disable shake, streaks, and extra particles.

### Stage B — pure collision module

Add `src/game/collision.ts` containing pure functions with no Three.js imports:

```text
circleOverlap(a, b)
resolveKartPair(a, b, dt)
impactMagnitude(relativeNormalSpeed)
shouldApplyContactImpulse(pairState, time)
sweepCircleAgainstSegment(previous, current, segment)
```

Add tests for:

- no overlap;
- exact touching;
- side-by-side overlap;
- head-on overlap;
- separating bodies;
- nearly coincident centers;
- repeated contact cooldown;
- boost-speed crossing;
- player/AI pair ordering;
- collision not changing checkpoint state.

### Stage C — integrate into `updateRace`

Recommended order inside each fixed step:

```text
1. sample surface and track progress
2. choose player/AI input
3. store previous positions
4. step each kart's physics
5. resolve kart-to-kart solid collisions
6. re-sample positions and surfaces
7. update off-road/respawn rules
8. update checkpoints/laps
9. update item boxes and hazards
10. compute standings
```

Collision resolution should happen after movement but before checkpoint updates, so a collision cannot accidentally move a kart through a gate without the normal checkpoint crossing rules seeing the correct direction and sequence.

### Stage D — feedback

Add `kartBump` events and tune them separately from the existing `hit` events used by projectiles and traps. Add a tiny impact effect first; only add camera shake after the collision is stable and readable.

## 14. Tuning table

These are starting ranges, not final values:

| Parameter | Starting range | Purpose |
|---|---:|---|
| Kart circle radius | 1.0–1.35 world units | visual footprint tolerance |
| Contact cooldown | 0.08–0.20 s | stops repeated bump impulses |
| Gentle speed loss | 0.02–0.08 | side scrape |
| Strong speed loss | 0.10–0.20 | fast impact |
| Ordinary bump wobble | 0.10–0.25 s | readable without item-level stun |
| Player separation share | 0.45–0.55 | avoids biasing correction too much |
| Minimum impact speed | 2–5 units/s | ignores tiny overlaps |
| Collision shake | 0.05–0.20 | optional, reduced effects disables it |
| Boost FOV addition | 3–6° | distinct boost cue |
| Normal speed FOV addition | 5–9° | sustained speed cue |

Tune on a straight, a hairpin, a narrow bridge, a boost pad, and the finish line. Collision that feels good on a straight can feel awful in a corner.

## 15. Test matrix

### Speed feeling

- Compare same speed on a sparse and dense section of track.
- Accelerate from rest, coast, brake, drift, and boost.
- Compare normal and reduced-effects mode.
- Test at low, medium, and high quality.
- Test desktop and mobile landscape.
- Check whether the kart and road remain readable at maximum FOV.
- Confirm camera smoothing does not lag so much that steering feels disconnected.

### Car collision

- Two karts side-by-side at low speed.
- Two karts side-by-side at boost speed.
- Head-on collision.
- Rear-end collision.
- Three-way pile-up.
- Kart against track edge.
- Kart collision near checkpoint gate.
- Collision during respawn invulnerability.
- Collision immediately before finish.
- Collision while one kart is finished.
- Collision with item hit at the same time.
- Collision after pause/resume.
- AI pinned against wall.
- Kart crossing another between fixed steps.

### Acceptance criteria

- No kart remains visibly overlapped for more than one fixed step.
- No collision can advance a checkpoint or lap by itself.
- A normal bump does not permanently stun or spin the player.
- A high-speed collision is visibly stronger than a gentle scrape.
- No repeated contact produces unbounded speed loss or infinite shaking.
- Karts cannot remain pinned together indefinitely on a normal track.
- Collision results are deterministic for the same input and race seed.
- The collision system adds no visible frame-time spike with four karts.

## 16. Sources

Primary sources consulted on 2026-12-22:

1. [Increasing the Perceived Camera Velocity in 3D Racing Games](https://eudl.eu/doi/10.1007/978-3-319-55834-9_14) — study of geometric FOV, motion blur, camera altitude, and perceived velocity.
2. [Simulated motion blur does not improve player experience in racing game](https://people.csail.mit.edu/lavanya/PDF/sharanetal13_MIG.pdf) — study using *Split/Second: Velocity* that found players detected blur but did not show improved performance or reported experience.
3. [Game Feel: A Game Designer's Guide to Virtual Sensation](https://studio.eecs.umich.edu/confluence/download/attachments/17827062/Game_Feel.pdf) — discussion of reference frames, road texture, FOV, camera context, and layered presentation cues.
4. [MDN: Bounding volume collision detection with Three.js](https://developer.mozilla.org/en-US/docs/Games/Techniques/3D_collision_detection/Bounding_volume_collision_detection_with_THREE.js) — practical Three.js bounding-volume collision approach and `Box3`/`BoxHelper` guidance.
5. [MDN: 3D collision detection](https://developer.mozilla.org/en-US/docs/Games/Techniques/3D_collision_detection) — broad/narrow collision concepts and bounding volumes.
6. [Unity: Continuous collision detection](https://docs.unity3d.com/Manual/ContinuousCollisionDetection.html) — tunneling, sweep-based CCD, speculative CCD, and their tradeoffs.
7. [NVIDIA GPU Gems: Motion Blur as a Post-Processing Effect](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-27-motion-blur-post-processing-effect) — velocity-based motion-blur technique and implementation context.
8. [Three.js InstancedMesh documentation](https://threejs.org/docs/pages/InstancedMesh.html) — efficient repeated scenery, relevant to road-side speed references.

## 17. Bottom line

Make speed readable before making it spectacular. Road-edge flow, close scenery, acceleration-sensitive audio, modest FOV expansion, and boost-specific effects will do more for Slop Kart than full-screen blur. Add car collision as a forgiving gameplay layer using simple XZ colliders, bounded impulses, separation correction, and contact cooldowns. The result should create tactical bumps and readable overtakes without turning four arcade karts into a physics pile-up.
