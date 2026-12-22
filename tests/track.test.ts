import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/track/tracks';
import { buildCenterline, nearestOnTrack, pointAtProgress } from '../src/track/centerline';
import { analyzeTrack } from '../src/track/metrics';
import { hazardPointAt } from '../src/track/hazards';
import { wrap01 } from '../src/game/math';

describe('track geometry', () => {
  for (const track of TRACKS) {
    it(track.name + ' builds a clean closed loop', () => {
      const s = buildCenterline(track.points, track.width);
      expect(s.count).toBeGreaterThan(200);
      expect(s.length).toBeGreaterThan(250);
      expect(Number.isFinite(s.length)).toBe(true);
      for (const p of s.points) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
      }

      let minSeparation = Infinity;
      for (let i = 0; i < s.count; i++) {
        for (let j = i + 1; j < s.count; j++) {
          const di = Math.min(j - i, s.count - (j - i));
          if (di < s.count / 6) continue;
          const a = s.points[i];
          const b = s.points[j];
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          if (d < minSeparation) minSeparation = d;
        }
      }
      expect(minSeparation).toBeGreaterThan(track.width * 1.3);

      let minRadius = Infinity;
      for (let i = 0; i < s.count; i++) {
        const a = s.tangents[i];
        const b = s.tangents[(i + 1) % s.count];
        const ang = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z));
        if (ang > 1e-6) {
          const radius = s.spacing / ang;
          if (radius < minRadius) minRadius = radius;
        }
      }
      expect(minRadius).toBeGreaterThan(7);
    });

    it(track.name + ' nearest lookup matches sampled progress', () => {
      const s = buildCenterline(track.points, track.width);
      for (const progress of [0, 0.13, 0.37, 0.5, 0.71, 0.99]) {
        const tp = pointAtProgress(s, progress, 2.0);
        const near = nearestOnTrack(s, tp.point.x, tp.point.z);
        expect(Math.abs(near.lateral - 2.0)).toBeLessThan(0.15);
        expect(Math.abs(wrap01(near.progress - progress + 0.5) - 0.5)).toBeLessThan(0.01);
      }
    });

    it(track.name + ' passes design validation', () => {
      const analysis = analyzeTrack(track);
      expect(analysis.issues).toEqual([]);
      expect(analysis.majorCornerCount).toBeGreaterThanOrEqual(5);
      expect(analysis.passingZoneCount).toBeGreaterThanOrEqual(2);
      expect(analysis.passingZoneCount).toBe(track.design.passingZoneCount);
      expect(analysis.minLaneSeparation).toBeGreaterThan(track.width * 1.3);
      expect(track.landmarks.length).toBeGreaterThanOrEqual(2);
      expect(track.hazards.length).toBeGreaterThanOrEqual(1);
      for (const h of track.hazards) {
        expect(Math.abs(h.lateral ?? 0) + h.amplitude + (h.radius ?? 1.5)).toBeLessThanOrEqual(track.width / 2);
        expect(h.period).toBeGreaterThan(1.5);
      }
      for (const l of track.landmarks) {
        expect(l.progress).toBeGreaterThanOrEqual(0);
        expect(l.progress).toBeLessThan(1);
      }
    });

    it(track.name + ' hazards stay inside the road through their sweep', () => {
      const s = buildCenterline(track.points, track.width);
      for (const h of track.hazards) {
        for (const frac of [0, 0.17, 0.33, 0.5, 0.67, 0.83]) {
          const hp = hazardPointAt(s, h, frac * h.period);
          expect(Math.abs(hp.lateral)).toBeLessThanOrEqual(s.halfWidth - hp.radius + 1e-6);
        }
      }
    });
  }

  it('difficulty roles form a measurable progression', () => {
    const [easy, medium, hard] = TRACKS.map((t) => analyzeTrack(t));
    expect(easy.fullThrottleRatio).toBeGreaterThan(medium.fullThrottleRatio);
    expect(medium.fullThrottleRatio).toBeGreaterThan(hard.fullThrottleRatio);
    expect(easy.minRadius).toBeGreaterThan(medium.minRadius);
    expect(hard.majorCornerCount).toBeGreaterThan(easy.majorCornerCount);
    expect(hard.width).toBeLessThan(medium.width);
    expect(medium.width).toBeLessThan(easy.width);
  });
});
