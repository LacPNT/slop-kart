# Browser Kart-Racing Game Plan

> For the current track redesign and level-design implementation roadmap, see [LEVEL_DESIGN_PLAN.md](LEVEL_DESIGN_PLAN.md), based on [RACING_LEVEL_DESIGN_RESEARCH.md](RACING_LEVEL_DESIGN_RESEARCH.md).

## Overview

Build an original browser kart-racing game inspired by arcade kart racers. The game should focus on responsive driving, short replayable races, colorful tracks, and accessible controls. Use original or openly licensed assets and branding.

## Technology

- HTML, CSS, and TypeScript
- Three.js for 3D rendering
- Vite for development and production builds
- Git for version control

## Phase 1: Playable Prototype

1. Set up the Vite and Three.js application.
2. Create the renderer, scene, lighting, and game loop.
3. Add a simple low-poly kart.
4. Build a basic test track from curves or modular road pieces.
5. Add a third-person follow camera.
6. Implement accelerate, brake/reverse, and steering controls.
7. Add track-boundary collision and an out-of-bounds respawn.

**Milestone:** A player can drive one kart around a complete test track.

## Phase 2: Racing Systems

- Add acceleration, braking, friction, and turning behavior.
- Implement drifting and a drift-boost reward.
- Add checkpoints, lap counting, race timing, and a finish condition.
- Display speed, lap, position, and race time.
- Add a countdown, pause, restart, and results screen.

**Milestone:** A complete single-player race can be started, finished, and replayed.

## Phase 3: Opponents and Items

- Add computer-controlled racers that follow track checkpoints.
- Add difficulty levels and basic rubber-banding only if testing shows it is needed.
- Create item pickups and an item inventory slot.
- Start with a speed boost, temporary shield, forward projectile, slow-down trap, and homing effect.
- Add simple visual and audio feedback for each item.

**Milestone:** The player can race against AI opponents and use items during a race.

## Phase 4: Content

- Create two or three original tracks with different themes.
- Add three or four kart bodies with different handling statistics.
- Add kart color selection and basic customization.
- Add scenery, decorations, hazards, music, and sound effects.

**Milestone:** The game has enough original content for a short cup or replayable selection of races.

## Phase 5: Menus and Progression

- Add a title screen.
- Add kart and track selection.
- Add difficulty selection.
- Add race results and local best times.
- Persist settings and records with `localStorage`.
- Consider local multiplayer or split-screen only after the single-player loop is stable.

## Phase 6: Polish and Optimization

- Add responsive layouts and mobile touch controls.
- Test keyboard, touch, and different screen sizes.
- Add quality settings for low-end devices.
- Pool frequently created objects such as particles and item effects.
- Compress assets and lazy-load nonessential content.
- Add accessibility options, including reduced effects and remappable controls.

## Testing Checklist

- Kart movement feels predictable at low and high speeds.
- Drifting works consistently on every track.
- Checkpoints prevent shortcut exploits.
- Lap counts remain correct after respawning.
- AI racers recover if they leave the track.
- Items cannot soft-lock or crash the race.
- Restarting a race fully resets kart, AI, items, timer, and UI state.
- The game maintains an acceptable frame rate on desktop and mobile.

## Deployment

1. Run a production build with Vite.
2. Test the built files locally.
3. Deploy to GitHub Pages, Netlify, or Vercel.
4. Update the README with controls, screenshots, and deployment instructions.

## Recommended Delivery Order

1. Driving prototype
2. Track and camera
3. Laps and race UI
4. AI opponents
5. Items
6. Menus and content
7. Mobile support and polish
8. Deployment

> The 3D route architecture, overpass, and guided low-gravity space level from [3D_OVERLAP_SPACE_LEVEL_RESEARCH.md](3D_OVERLAP_SPACE_LEVEL_RESEARCH.md) are implemented in the current build; see [README.md](README.md) for the track list and controls.
