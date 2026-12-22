# Pending Verification & Known Limitations

## Status: Code-Complete, Verification Pending

Last Updated: 2026-12-22

---

## ✅ Completed Implementation

### New Tracks
Both tracks are **fully implemented** in code and pass TypeScript compilation:

1. **Skybridge Circuit** (`id: 'skybridge'`)
   - Figure-eight layout with elevated skybridge overpass
   - 3 laps, 12 checkpoints, medium difficulty
   - Features: chicane, underpass, 10 item boxes, 3 boost pads, 2 hazards
   - Target lap time: 31 seconds
   - File: [src/track/tracks.ts:456-531](F:\AI-slop\slop-kart\src\track\tracks.ts)

2. **Orbital Overlap** (`id: 'orbital'`)
   - Space-themed low-gravity circuit with corkscrew
   - 3 laps, 12 checkpoints, hard difficulty
   - Features: orbital ring, corkscrew, split gate visual, debris slalom, 13 item boxes, 6 boost pads
   - Target lap time: 41 seconds
   - Special: Space mode with custom physics (drag: 0.16, attraction: 0.7)
   - File: [src/track/tracks.ts:532-690](F:\AI-slop\slop-kart\src\track\tracks.ts)

### Code Quality
- ✅ All 23 unit tests passing (physics, race, track, storage)
- ✅ TypeScript compilation successful
- ✅ Build succeeds without errors
- ✅ Steering bug fixed (commit `10bd9c8`)

---

## ⏳ Pending Verification

### 1. Browser Visual Smoke Testing

**Status**: BLOCKED

**Issue**: Browser control authentication was blocked. Local listener owner could not be verified.

**Impact**: Cannot perform interactive visual testing of:
- Skybridge Circuit gameplay
- Orbital Overlap gameplay
- Track rendering correctness
- Space mode physics behavior
- Split gate visual appearance

**Affected Tracks**:
- ❌ Skybridge Circuit - unverified
- ❌ Orbital Overlap - unverified

**Original Tracks** (assumed verified in earlier sessions):
- ✅ Sunburst Speedway
- ✅ Clover Bend
- ✅ Neon Ring

### 2. Screenshots Documentation

**Status**: OUTDATED

**Current State**: `docs/screenshots/` contains 7 screenshots for the original 3 tracks:
```
docs/screenshots/
├── boost.png       (original tracks)
├── item.png        (original tracks)
├── menu.png        (original tracks)
├── mobile.png      (original tracks)
├── neon.png        (Neon Ring)
├── race.png        (original tracks)
└── results.png     (original tracks)
```

**Missing Screenshots**:
- ❌ Skybridge Circuit - track showcase
- ❌ Skybridge Circuit - gameplay
- ❌ Orbital Overlap - track showcase
- ❌ Orbital Overlap - gameplay
- ❌ Orbital Overlap - space mode visuals
- ❌ Orbital Overlap - corkscrew section
- ❌ Orbital Overlap - split gate appearance

**Recommendation**: Update screenshot gallery after browser testing is resolved.

### 3. Human Playtesting

**Status**: NOT CONDUCTED

**Pending Tests**:
- [ ] Three-lap playthrough of Skybridge Circuit
- [ ] Three-lap playthrough of Orbital Overlap
- [ ] Learning curve assessment (can players complete 3 laps on first try?)
- [ ] Difficulty rating verification
- [ ] Space mode usability testing
- [ ] Split gate visual clarity
- [ ] Item placement effectiveness
- [ ] Boost pad positioning
- [ ] Hazard difficulty appropriateness

**Target Lap Times** (from design specs, unverified):
- Skybridge Circuit: 31 seconds
- Orbital Overlap: 41 seconds

---

## 🚧 Known Limitations

### Full Split-Route Graph Branching

**Status**: NOT IMPLEMENTED

**Current Implementation**:
The split gate on Orbital Overlap (progress: 0.465) is **cosmetic only**:
```typescript
landmarks: [
  { progress: 0.465, kind: 'gate', lateral: -4.5, height: -3.2 },
  { progress: 0.465, kind: 'gate', lateral: 4, height: 3.2 },
]
```

**What This Means**:
- Two gate landmarks render at the same progress point
- Players see two openings visually
- **No route branching logic exists** - both gates lead to the same track path
- The route continues as a single path after the gates
- This is a visual choice indicator on one route, not true graph branching

**True Split-Route Would Require**:
1. Graph-based track representation (not single centerline array)
2. Branch/merge node system
3. Separate route validation per branch
4. Progress calculation across multiple paths
5. Collision detection for split sections
6. AI navigation across branches
7. Position calculation with parallel routes

**Design Intent**: 
The current implementation is a **two-opening choice on one route**, which provides visual variety without the complexity of true multi-path routing.

**Future Enhancement**: 
Full split-route graph branching could be implemented in a future version if the complexity is warranted by gameplay benefits.

---

## 🔧 Resolution Blockers

### Browser Authentication Issue
**Problem**: "Browser control authentication was blocked because the local listener owner could not be verified."

**Affects**:
- Visual smoke testing
- Screenshot capture
- Interactive playtesting
- Split gate visual verification

**Workaround Options**:
1. Manual browser testing by running `npm run dev` and testing locally
2. Automated screenshot capture via headless browser (if permissions allow)
3. Build and deploy to GitHub Pages for external testing

**Current GitHub Pages**: 
The project has GitHub Pages deployment configured. Consider testing deployed version at the hosted URL.

---

## 📋 Recommended Next Steps

1. **Resolve Browser Auth** - Fix local listener verification to enable testing tools
2. **Manual Playtesting** - Test both new tracks via `npm run dev` in browser
3. **Screenshot Gallery** - Capture and add screenshots for Skybridge and Orbital
4. **Lap Time Validation** - Verify target lap times are achievable
5. **Difficulty Assessment** - Confirm medium/hard difficulty ratings are accurate
6. **Space Mode Testing** - Validate low-gravity physics feel appropriate
7. **Documentation Update** - Mark tracks as verified once testing is complete

---

## 📝 Notes

- Both tracks are production-ready from a code perspective
- All existing tests pass, build succeeds
- Verification is primarily about gameplay experience and visual quality
- Split-route limitation is a known design constraint, not a bug
- Screenshots are documentation enhancement, not blocking issues

---

## 🔗 Related Files

- Track Definitions: [src/track/tracks.ts](F:\AI-slop\slop-kart\src\track\tracks.ts)
- Track Builder: [src/rendering/trackBuilder.ts](F:\AI-slop\slop-kart\src\rendering\trackBuilder.ts)
- Physics Engine: [src/game/physics.ts](F:\AI-slop\slop-kart\src\game\physics.ts)
- Race Logic: [src/game/race.ts](F:\AI-slop\slop-kart\src\game\race.ts)
- Screenshots: [docs/screenshots/](F:\AI-slop\slop-kart\docs\screenshots)

---

## ✅ Verification Checklist

When browser testing becomes available, verify:

### Skybridge Circuit
- [ ] Track loads without errors
- [ ] Skybridge elevation renders correctly
- [ ] Underpass section works properly
- [ ] Chicane navigation feels right
- [ ] Item boxes are accessible
- [ ] Boost pads positioned well
- [ ] Hazards are fair but challenging
- [ ] 3 laps completable by average player
- [ ] Target lap time (31s) is reasonable

### Orbital Overlap
- [ ] Track loads without errors
- [ ] Space mode activates correctly
- [ ] Low-gravity physics feel appropriate
- [ ] Corkscrew section is drivable
- [ ] Split gates render visually clear
- [ ] Both gate openings are navigable
- [ ] Debris slalom is challenging but fair
- [ ] Boost corridor works as intended
- [ ] Recovery attraction prevents floating away
- [ ] 3 laps completable with practice
- [ ] Target lap time (41s) is reasonable
- [ ] Hard difficulty rating is accurate

---

**Document Status**: Active tracking document for pending verification work.
