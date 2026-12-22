import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/track/tracks';
import {
  buildTrackSamples,
  nearestOnTrack,
  pointAtBranchProgress,
  pointAtProgress,
} from '../src/track/centerline';
import { analyzeTrack } from '../src/track/metrics';
import { clearEvents, createRace, updateRace } from '../src/game/race';
import { KART_ARCHETYPES } from '../src/game/constants';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };
const orbital = TRACKS.find((t) => t.id === 'orbital')!;

function startRace() {
  const race = createRace({
    track: orbital,
    kartStats: KART_ARCHETYPES[0],
    colorIndex: 0,
    difficulty: 'normal',
    seed: 12345,
  });
  let guard = 0;
  while (race.phase === 'countdown' && guard++ < 400) updateRace(race, 1 / 60, NO_INPUT);
  clearEvents(race);
  return race;
}

describe('split-route branching', () => {
  it('builds a separate open high branch anchored to the main route', () => {
    const main = buildTrackSamples(orbital);
    expect(main.branches?.length).toBe(1);
    const branch = main.branches![0];
    expect(branch.id).toBe('split-high');
    expect(branch.closed).toBe(false);
    expect(branch.count).toBeGreaterThan(20);
    expect(branch.width).toBeLessThan(main.width);
    expect(branch.progressByIndex[0]).toBeCloseTo(branch.startProgress, 6);
    expect(branch.progressByIndex[branch.count - 1]).toBeCloseTo(branch.endProgress, 6);

    const startMain = pointAtProgress(main, branch.startProgress, 0, 0).point;
    const endMain = pointAtProgress(main, branch.endProgress, 0, 0).point;
    const first = branch.points[0];
    const last = branch.points[branch.count - 1];
    expect(Math.hypot(first.x - startMain.x, first.y - startMain.y, first.z - startMain.z)).toBeLessThan(0.5);
    expect(Math.hypot(last.x - endMain.x, last.y - endMain.y, last.z - endMain.z)).toBeLessThan(0.5);

    const analysis = analyzeTrack(orbital);
    expect(analysis.branches.length).toBe(1);
    expect(analysis.branches[0].issues).toEqual([]);
    expect(analysis.branches[0].minRadius).toBeGreaterThan(7);
    expect(analysis.issues).toEqual([]);
  });

  it('maps branch positions back to main-route progress', () => {
    const main = buildTrackSamples(orbital);
    const branch = main.branches![0];
    const mid = (branch.startProgress + branch.endProgress) / 2;
    const tp = pointAtBranchProgress(branch, mid, 0, 0);
    const near = nearestOnTrack(branch, tp.point.x, tp.point.z, -1, branch.count, tp.point.y);
    expect(near.progress).toBeCloseTo(mid, 3);
    expect(near.sectionId).toBe('split-high');
    expect(Math.abs(near.lateral)).toBeLessThan(0.2);
    expect(Math.abs(near.heightError)).toBeLessThan(0.2);
  });

  it('AI finishes while using both the high branch and the low main lane', () => {
    const race = startRace();
    const usedBranch = new Set<number>();
    const passedOnMain = new Set<number>();
    let steps = 0;
    while (steps < 60 * 180) {
      updateRace(race, 1 / 60, NO_INPUT);
      steps++;
      for (const k of race.karts) {
        if (k.isPlayer) continue;
        if (k.branchId === 'split-high') usedBranch.add(k.id);
        if (!k.branchId && k.progress > 0.48 && k.progress < 0.495) passedOnMain.add(k.id);
      }
      const ai = race.karts.filter((k) => !k.isPlayer);
      if (ai.every((k) => k.finished)) break;
    }
    const ai = race.karts.filter((k) => !k.isPlayer);
    for (const k of ai) {
      expect(k.finished, k.name + ' finished').toBe(true);
      expect(k.finishTime).toBeLessThan(180);
    }
    expect(usedBranch.size).toBeGreaterThanOrEqual(1);
    expect([...passedOnMain].some((id) => !usedBranch.has(id))).toBe(true);
  });

  it('only awards the high-branch boost pad to a kart on that branch', () => {
    const race = startRace();
    const k = race.player;
    const main = race.samples;
    const branch = main.branches![0];

    const place = (onBranch: boolean): void => {
      const tp = onBranch
        ? pointAtBranchProgress(branch, 0.455, 0, 0)
        : pointAtProgress(main, 0.455, 0, 0);
      k.x = tp.point.x;
      k.y = tp.point.y;
      k.z = tp.point.z;
      k.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
      k.pitch = Math.asin(Math.max(-1, Math.min(1, tp.tangent.y)));
      const cosP = Math.cos(k.pitch);
      k.vx = Math.sin(k.heading) * cosP * 12;
      k.vy = Math.sin(k.pitch) * 12;
      k.vz = Math.cos(k.heading) * cosP * 12;
      k.speed = 12;
      k.nearestIndex = tp.index;
      k.progress = 0.455;
      k.branchId = onBranch ? branch.id : null;
      k.sectionId = tp.sectionId;
      k.padCooldown = 0;
      k.respawnCooldown = 0;
      k.offroadTime = 0;
    };

    place(false);
    race.player.padCooldown = 0;
    updateRace(race, 1 / 60, NO_INPUT);
    expect(clearEvents(race).some((e) => e.type === 'boostpad' && e.kartId === k.id)).toBe(false);

    k.padCooldown = 0;
    place(true);
    updateRace(race, 1 / 60, NO_INPUT);
    const events = clearEvents(race);
    expect(events.some((e) => e.type === 'boostpad' && e.kartId === k.id)).toBe(true);
    expect(k.boostTimer).toBeGreaterThan(1);
  });
});
