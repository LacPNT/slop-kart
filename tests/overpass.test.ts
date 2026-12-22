import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/track/tracks';
import { buildTrackSamples, nearestOnTrack, pointAtProgress } from '../src/track/centerline';
import { OVERPASS_CLEARANCE } from '../src/track/metrics';
import { clearEvents, createRace, respawnKart, updateRace } from '../src/game/race';
import { KART_ARCHETYPES } from '../src/game/constants';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };
const skybridge = TRACKS.find((t) => t.id === 'skybridge')!;

describe('overpass routing', () => {
  it('keeps stacked road layers separated by vertical clearance', () => {
    const s = buildTrackSamples(skybridge);
    const skip = Math.floor(s.count / 6);
    let best: { i: number; j: number; dh: number; dv: number } | null = null;
    for (let i = 0; i < s.count; i++) {
      for (let j = i + skip; j < s.count; j++) {
        if (s.count - (j - i) < skip) break;
        const a = s.points[i];
        const b = s.points[j];
        const dh = Math.hypot(a.x - b.x, a.z - b.z);
        const dv = Math.abs(a.y - b.y);
        if (dh < 2 && (!best || dv > best.dv)) best = { i, j, dh, dv };
      }
    }
    expect(best).not.toBeNull();
    expect(best!.dv).toBeGreaterThanOrEqual(OVERPASS_CLEARANCE);
  });

  it('selects the road layer by height, not by nearest XZ projection', () => {
    const s = buildTrackSamples(skybridge);
    const skip = Math.floor(s.count / 6);
    let upper = -1;
    let lower = -1;
    let bestDh = Infinity;
    for (let i = 0; i < s.count; i++) {
      for (let j = i + skip; j < s.count; j++) {
        if (s.count - (j - i) < skip) break;
        const a = s.points[i];
        const b = s.points[j];
        const dh = Math.hypot(a.x - b.x, a.z - b.z);
        if (dh < bestDh && Math.abs(a.y - b.y) > OVERPASS_CLEARANCE) {
          bestDh = dh;
          upper = a.y >= b.y ? i : j;
          lower = a.y >= b.y ? j : i;
        }
      }
    }
    expect(upper).toBeGreaterThanOrEqual(0);
    expect(lower).toBeGreaterThanOrEqual(0);
    const pu = s.points[upper];
    const pl = s.points[lower];
    const nearUpper = nearestOnTrack(s, pu.x, pu.z, upper, 60, pu.y);
    const nearLower = nearestOnTrack(s, pl.x, pl.z, lower, 60, pl.y);
    expect(Math.abs(nearUpper.y - pu.y)).toBeLessThan(1);
    expect(Math.abs(nearLower.y - pl.y)).toBeLessThan(1);
    expect(nearUpper.sectionId).not.toBe(nearLower.sectionId);
    expect(Math.abs(nearUpper.y - nearLower.y)).toBeGreaterThanOrEqual(OVERPASS_CLEARANCE - 0.5);
  });

  it('links route sections and assigns every sample to a section', () => {
    const s = buildTrackSamples(skybridge);
    const ids = new Set(s.sections.map((sec) => sec.id));
    expect(s.sections.length).toBeGreaterThan(2);
    expect(s.sections.some((sec) => sec.layer === 'upper')).toBe(true);
    for (const sec of s.sections) {
      expect(sec.next.length).toBeGreaterThan(0);
      expect(sec.previous.length).toBeGreaterThan(0);
      for (const id of sec.next) expect(ids.has(id)).toBe(true);
    }
    for (const id of s.sectionIds) expect(ids.has(id)).toBe(true);
  });

  it('respawns on the elevated layer with height and heading intact', () => {
    const race = createRace({
      track: skybridge,
      kartStats: KART_ARCHETYPES[0],
      colorIndex: 0,
      difficulty: 'normal',
      seed: 5,
    });
    let guard = 0;
    while (race.phase === 'countdown' && guard++ < 400) updateRace(race, 1 / 60, NO_INPUT);
    const k = race.player;
    const cpProgress = 1 / race.track.checkpoints;
    const tp = pointAtProgress(race.samples, cpProgress, 0);
    k.nextCheckpoint = 2;
    k.lastCheckpointS = cpProgress * race.samples.length;
    k.x = tp.point.x;
    k.y = tp.point.y;
    k.z = tp.point.z;
    k.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
    respawnKart(race, k);
    const expected = pointAtProgress(race.samples, cpProgress, 0);
    expect(Math.abs(k.y - expected.point.y)).toBeLessThan(0.01);
    expect(k.y).toBeGreaterThan(4);
    expect(k.nextCheckpoint).toBe(2);
    expect(Math.abs(k.x - expected.point.x)).toBeLessThan(0.01);
    expect(Math.abs(k.z - expected.point.z)).toBeLessThan(0.01);
    expect(clearEvents(race).some((e) => e.type === 'respawn')).toBe(true);
  });
});
