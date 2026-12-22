# Slop Kart — Game Plan Research and Technical Review

**Reviewed:** 2026-12-22  
**Source plan:** `GAME_PLAN.md`  
**Project state at review:** a Git repository containing the plan, `README.md`, and `assets/icon.svg`; no application source, package manifest, or build configuration yet.

## 1. Executive summary

The plan is technically feasible as a static browser game built with TypeScript, Vite, and Three.js. The sequencing is good: prove driving first, then add race rules, AI, items, content, menus, and polish. The main delivery risk is scope: a polished 3D racer combines vehicle physics, track authoring, camera feel, AI, UI state, effects, audio, touch input, and performance work. The safest implementation strategy is to keep the first release intentionally small:

1. One low-poly kart, one closed track, keyboard controls, and a stable race loop.
2. Checkpoints, laps, reset, timing, and a minimal HUD.
3. Two or three simple AI racers with deterministic waypoint following.
4. A small item set and only then additional tracks, customization, and mobile controls.

Three.js remains a good fit for this scope. Its current `WebGLRenderer` uses WebGL 2, and the official documentation recommends `renderer.setAnimationLoop()` for the application loop. The plan should therefore treat WebGL 2 support, context loss, capped device pixel ratio, and a low-quality rendering mode as explicit product requirements rather than late polish.

## 2. What the existing plan says

### Product goal

An original, accessible, replayable browser kart-racing game with short races, colorful tracks, responsive driving, and original or openly licensed assets.

### Technology choice

- HTML, CSS, and TypeScript
- Three.js for 3D rendering
- Vite for development and production builds
- Git for version control

### Delivery phases

| Phase | Intended output | Review assessment |
|---|---|---|
| 1. Playable prototype | One kart can complete a test track | Correct first milestone; must define a fixed simulation step and reset behavior. |
| 2. Racing systems | A complete single-player race | Core vertical slice; should be the first release-quality target. |
| 3. Opponents and items | AI racers and usable items | Feasible, but AI and items should be independently feature-flagged while tuning. |
| 4. Content | Multiple tracks, karts, scenery, hazards, audio | High content cost; requires an asset pipeline and license ledger. |
| 5. Menus and progression | Selection screens, local records, settings | Local-only progression is appropriate for a static game. |
| 6. Polish and optimization | Mobile, quality settings, pooling, accessibility | Some items belong earlier: resize handling, context-loss fallback, reduced effects, and input remapping should be designed from the start. |

## 3. Research findings

### 3.1 Rendering and game loop

Three.js documents `WebGLRenderer.setAnimationLoop()` as the preferred animation-loop API. It is also the pattern used by the official scene-creation guide. Use it as the single render entry point, and pass a measured delta into the simulation. Do not let gameplay depend directly on the number of rendered frames.

Recommended loop:

```text
renderer.setAnimationLoop(frame)
  readInput()
  accumulate elapsed time
  while accumulator >= fixedStep:
    simulate(fixedStep)
    accumulator -= fixedStep
  interpolate visual transforms
  update camera and presentation
  renderer.render(scene, camera)
```

Use a fixed simulation step such as 1/60 second, with a maximum number of catch-up steps per rendered frame. This keeps acceleration, steering, collisions, lap rules, and AI more predictable on devices with uneven frame rates. Clamp unusually large deltas after tab switching so a paused tab cannot cause a kart to teleport or consume a race in one update.

Three.js `Clock` exposes delta time, but the game should own the fixed-step accumulator and pause semantics rather than mixing an unrestricted clock directly into gameplay.

### 3.2 WebGL compatibility and performance

Current Three.js `WebGLRenderer` documentation states that it uses WebGL 2 and that WebGL 1 is not supported since r163. The game needs a startup capability check and a friendly fallback screen if renderer creation fails.

MDN's WebGL best-practices guidance highlights two risks relevant to this plan:

- GPU memory is not portable or safely queryable; budget textures and buffers conservatively.
- Applications should handle `webglcontextlost` and provide lower-quality options when resources are constrained.

Practical requirements:

- Cap `renderer.setPixelRatio()` rather than blindly using a high-DPI device ratio.
- Offer low/medium/high quality presets controlling pixel ratio, shadows, effects, and scenery density.
- Dispose track-scene resources when changing tracks or leaving a race.
- Pool particles, item projectiles, skid marks, and temporary hit effects.
- Prefer a small number of shared materials and geometries.
- Test a production build on at least one integrated-GPU laptop and one mobile device.
- Record frame time, not just an average FPS; a game with frequent long frames will feel bad even if its average is high.

### 3.3 Input and accessibility

Keyboard input should use `keydown`/`keyup` state, not one-shot key events. Prevent default browser behavior only for keys used by the game and only while the game has focus. The plan's remappable controls are important because hard-coded key labels create avoidable accessibility and international-layout problems.

For later controller support, the browser Gamepad API exposes connected devices and current axis/button state through `navigator.getGamepads()`, normally sampled in the animation loop. Treat gamepad and touch as additional input sources feeding the same action model:

```text
InputAction = accelerate | brake | steerLeft | steerRight | drift | useItem | pause
```

Touch controls should be large, separated, and usable without hover. Reduced-effects mode should disable or simplify screen shake, bloom-like effects, dense particles, and rapid flashes. This is more reliable than adding accessibility only after visual effects are complete.

### 3.4 Track representation and collision

The plan says “curves or modular road pieces,” but the representation should be decided before implementation. For the prototype, use a centerline spline plus sampled checkpoints and a track-width value. That gives one source of truth for:

- spawn positions;
- checkpoint gates;
- lap direction and progress;
- AI waypoints;
- respawn orientation;
- approximate off-road detection.

Do not begin with arbitrary mesh collision. It is slower to tune and makes shortcut prevention difficult. A practical first model is:

- sample the centerline into ordered nodes;
- place left/right road-edge points from local tangent and a perpendicular vector;
- calculate nearest progress along the sampled centerline;
- classify the kart as road, off-road, or outside bounds;
- respawn to the last valid checkpoint with a safe position and heading.

Later, individual hazards and barriers can use simple colliders. Full physics-engine integration is not required for the planned arcade handling.

### 3.5 Driving model

The plan correctly calls for acceleration, braking, friction, turning, and drifting, but it should specify arcade behavior rather than attempt realistic vehicle dynamics.

Suggested tunable state:

- forward speed;
- lateral velocity or lateral grip factor;
- heading/yaw;
- throttle and brake input;
- steering input;
- drift state and drift charge;
- surface modifier;
- boost timer and multiplier.

Apply speed caps and acceleration curves in the simulation. Use a surface model (`road`, `offRoad`, `boostPad`, `hazard`) so tracks can change behavior without duplicating vehicle code. Keep all values in a data object so handling can be tuned without code edits.

### 3.6 Checkpoints, laps, and race state

Checkpoint gates should be ordered and must be crossed in sequence. The race state should be explicit, for example:

```text
Menu -> Countdown -> Racing -> Paused
Racing -> Finished
Countdown/Racing/Paused -> Restarting -> Countdown
```

Store the last valid checkpoint index, lap index, and progress. Respawning must not grant a free checkpoint: after reset, the kart should return behind or at the last valid checkpoint and re-enter the track in the correct direction.

Keep the simulation state separate from UI state. Restart should create a fresh race-state snapshot for the player, AI, timers, inventory, effects, and camera; hiding the UI is not a reset.

### 3.7 AI opponents

Waypoint following is appropriate for this project. Each AI racer should:

- target a look-ahead waypoint rather than the exact nearest point;
- steer toward the target with a bounded turn rate;
- slow down based on upcoming curvature;
- use the same track-progress and checkpoint rules as the player;
- detect being stuck by low progress over time;
- recover by teleporting to a valid checkpoint with a cooldown.

Rubber-banding should not be implemented by silently changing physics in a way the player cannot understand. If testing shows races are too one-sided, first tune AI lines, mistakes, item use, and catch-up speed. If rubber-banding is added, bound it and expose it as a difficulty parameter.

### 3.8 Items and effects

The proposed starting set is manageable, but it should be built on a generic item interface rather than five special cases:

```text
Item = { id, canUse(context), apply(context), duration?, cooldown? }
```

The first implementation should ship with one boost and one defensive item before adding projectile, trap, and homing behavior. Each item needs explicit rules for target selection, collision, expiration, stacking, reset, and audio/visual feedback. Pool moving projectiles and temporary effects so repeated use does not generate garbage-collection spikes.

### 3.9 Persistence

`localStorage` is suitable for settings and local best times in a static game. MDN recommends using `getItem()`, `setItem()`, and related methods rather than direct property access. It also warns that support can be present while storage is unavailable, including private-browsing or quota situations, so the game must feature-detect storage and gracefully fall back to in-memory defaults.

Use a versioned schema:

```json
{
  "version": 1,
  "settings": { "quality": "medium", "reducedEffects": false },
  "records": { "track-01": { "bestTimeMs": 0, "bestKart": "starter" } }
}
```

Never store a run as a record until the finish state is authoritative. Validate parsed JSON and tolerate corrupted or old data by resetting only the affected key.

### 3.10 Assets and licensing

The plan's “original or openly licensed” rule should become an asset policy:

- Prefer self-created assets or CC0 assets for the prototype.
- Do not assume “free” means commercially reusable.
- Store a `CREDITS.md` or asset ledger with filename, source URL, author, license, attribution text, and modifications.
- Avoid assets marked non-commercial (`NC`) or no-derivatives (`ND`) unless the project's intended use and redistribution rights have been reviewed.
- Keep source files and exported files distinguishable.
- Do not use recognizable kart-racer characters, logos, track names, sound effects, or UI copied from existing games.

The icon already in `assets/icon.svg` is project-local; its provenance should still be recorded if it came from an external source.

### 3.11 Build and deployment

Vite's official deployment guide assumes a build output directory of `dist`, with `npm run build` producing the static bundle and `vite preview` used only for local preview. GitHub Pages requires a build workflow for Vite. If the repository is served at `https://user.github.io/repository/`, Vite's `base` must be set to `/repository/`; a user site or custom domain can use `/`.

Netlify and Vercel can deploy a Vite repository using the normal build command and `dist` output. If the app later introduces client-side routes using `history.pushState`, Netlify requires a rewrite to `index.html` to avoid refresh-time 404s. A single-screen game can avoid this issue by using stateful UI without URL routing.

Recommended deployment default:

1. Build and preview locally with `npm run build` and `npm run preview`.
2. Use GitHub Actions + GitHub Pages if the repository is already GitHub-centered and a simple static host is desired.
3. Use Netlify or Vercel when preview deployments per branch/PR are more valuable than minimal configuration.
4. Keep deployment configuration in the repository and test the final hosted URL on desktop and mobile.

## 4. Recommended architecture

```text
src/
  main.ts                 bootstrap, renderer, resize, top-level loop
  game/
    Game.ts               state machine and scene lifecycle
    RaceState.ts          serializable race state and reset logic
    simulation/           fixed-step driving, collisions, laps, items
    input/                keyboard, touch, gamepad -> action state
    ai/                   waypoint following and recovery
  track/
    TrackDefinition.ts    centerline, width, checkpoints, surfaces
    TrackBuilder.ts       visual road and scenery generation
  entities/
    Kart.ts               visual model + vehicle state
    ItemSystem.ts         item rules, pools, effects
  ui/                     HUD, menus, countdown, results
  audio/                  music and sound manager
  persistence/            versioned localStorage adapter
  rendering/              camera, lighting, quality presets, context handling
```

The key boundary is that gameplay simulation should not depend on Three.js scene objects. A kart's position, heading, speed, and race progress should be plain state; the Three.js mesh should render that state. This makes restart, AI testing, and deterministic debugging much easier.

## 5. Revised delivery order

### Gate 0 — project skeleton

- Create Vite + TypeScript project.
- Add Three.js and basic lint/typecheck/build scripts.
- Add a renderer capability check, resize handling, and `setAnimationLoop()`.
- Document asset policy and add a credits ledger.

**Exit criteria:** production build succeeds and displays a blank scene with a clear unsupported-WebGL fallback.

### Gate 1 — driving vertical slice

- One kart made from primitive geometry.
- One procedural closed track.
- Fixed-step arcade movement.
- Follow camera.
- Keyboard actions.
- Off-road detection and respawn.

**Exit criteria:** a new player can complete three laps without a soft lock; frame pacing is acceptable on the target desktop and a mobile test device.

### Gate 2 — race loop

- Ordered checkpoints and lap counting.
- Countdown, pause, restart, finish.
- HUD with lap, time, speed, and position placeholder.
- Results and best-time persistence.

**Exit criteria:** restarting from every race state produces a clean race; invalid shortcuts do not advance laps.

### Gate 3 — AI

- Two or three waypoint-following opponents.
- Difficulty parameters.
- Stuck detection and checkpoint recovery.

**Exit criteria:** AI can finish repeatedly and never blocks the race state or remains permanently off-track.

### Gate 4 — items

- Pickup/inventory abstraction.
- Boost and shield first.
- Add projectile/trap/homing only after reset, collision, pooling, and feedback are stable.

**Exit criteria:** every item can be used, expires, resets, and cannot soft-lock the race.

### Gate 5 — content and menus

- Two additional tracks.
- Three additional kart bodies or visual variants.
- Selection menus, difficulty, audio, scenery, and hazards.
- Credits and license audit.

**Exit criteria:** a short cup is replayable and all shipped assets have provenance.

### Gate 6 — release hardening

- Touch controls and optional gamepad support.
- Quality presets and reduced-effects mode.
- Performance profiling and asset compression.
- Production build, hosted test, README controls/screenshots/deployment notes.

**Exit criteria:** desktop and mobile smoke tests pass, the hosted build loads from its real base path, and no known blocker remains in the testing checklist.

## 6. Test strategy

### Automated tests

Prioritize pure functions that do not require WebGL:

- acceleration/braking/friction calculations;
- fixed-step accumulator and delta clamping;
- checkpoint ordering;
- lap transitions;
- respawn placement;
- progress sorting and race position;
- item expiration and reset;
- settings/record serialization and migration.

### Manual smoke tests

- Keyboard controls on at least two browsers.
- Window resize and device-pixel-ratio changes.
- Tab away and return during countdown, racing, and pause.
- Restart during every state.
- Off-track reset at every track section.
- AI recovery after forced deviation.
- Item use near finish, respawn, pause, and restart.
- Empty, full, corrupted, and unavailable local storage.
- WebGL failure or context loss messaging.
- Touch controls in portrait and landscape.

### Performance acceptance target

Set a project-specific target before content work. A reasonable first target is stable 60 Hz on the reference desktop and stable 30 Hz on the low-end mobile reference device, with no repeated multi-frame stalls during normal racing. Measure frame-time percentiles and long-frame counts in a debug overlay; do not rely on one average FPS number.

## 7. Risks and mitigations

| Risk | Why it matters | Mitigation |
|---|---|---|
| Scope expansion | Tracks, items, audio, mobile, and customization each add separate work. | Gate features by playable milestones; ship one polished track first. |
| Unstable handling | Vehicle feel is subjective and hard to fix late. | Put all handling constants in data; tune with a small test track and repeatable scenarios. |
| Frame-rate-dependent physics | Different devices produce different race behavior. | Fixed-step simulation with clamped catch-up. |
| Shortcut exploits | A visually complete track can still have invalid lap routes. | Ordered checkpoint gates and progress validation. |
| AI soft locks | One stuck opponent can break results or position ordering. | Progress watchdog plus checkpoint recovery. |
| WebGL/mobile limits | High-DPI devices can exhaust GPU memory or stutter. | Pixel-ratio cap, quality presets, pooling, context-loss handling. |
| Asset/license debt | Replacing unlicensed content late is expensive. | License ledger before importing each asset. |
| Persistence failures | Private browsing/quota/corrupt data can break menus. | Feature detection, validation, versioned schema, in-memory fallback. |
| Deployment path errors | GitHub Pages subpaths can produce blank screens or missing assets. | Configure Vite `base`, test the built site at its final URL. |

## 8. Decisions to make before implementation

1. Is the first release desktop keyboard-only, or must touch be in the first vertical slice?
2. Is the project strictly personal/non-commercial, or should every asset be safe for commercial redistribution?
3. Which browser/device pair is the performance reference?
4. Should tracks be procedural definitions in TypeScript, authored in Blender, or a hybrid?
5. Is audio required for the first playable race or only for the content milestone?
6. Is the intended deployment GitHub Pages, Netlify, Vercel, or undecided?
7. Will local best times be sufficient, or is any online leaderboard explicitly out of scope?

## 9. Sources

Primary documentation consulted on 2026-12-22:

1. [Three.js WebGLRenderer documentation](https://threejs.org/docs/pages/WebGLRenderer) — WebGL 2 support, `setAnimationLoop()`, renderer capabilities, pixel ratio, and context-related configuration.
2. [Three.js: Creating a scene](https://threejs.org/manual/pages/creating-a-scene.html) — official render-loop pattern and why animation loops pause when a tab is not active.
3. [Three.js Clock documentation](https://threejs.org/docs/pages/Clock.html) — delta-time API and clock behavior.
4. [MDN: WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) — GPU-memory budgeting, compressed textures, context loss, and quality settings.
5. [MDN: Using the Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API) — reading connected controllers and sampling axes/buttons in an animation loop.
6. [MDN: Using the Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API) — safe `localStorage` usage and feature detection.
7. [MDN: Window.localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) — browser/file-URL behavior and storage caveats.
8. [Vite: Deploying a static site](https://vite.dev/guide/static-deploy) — `dist`, GitHub Pages base paths, GitHub Actions, Netlify, and Vercel deployment guidance.
9. [Netlify: Vite setup](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/) — Vite build configuration and SPA rewrite caveat.
10. [web.dev: Jank busting for better rendering performance](https://web.dev/articles/speed-rendering) — frame-budget profiling and render-loop performance considerations.

## 10. Bottom line

Proceed with the plan, but treat Phase 2 as the real product foundation and move a few Phase 6 concerns earlier. The first implementation should optimize for a reliable, tunable, resettable race loop—not for the largest feature list. If the one-track vertical slice is fun and stable, the remaining plan is a reasonable expansion path; if it is not, extra tracks, items, and menus will only multiply the problem.
