import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/track/tracks';
import { buildCenterline, nearestOnTrack, pointAtProgress } from '../src/track/centerline';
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
  }
});
