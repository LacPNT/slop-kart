import { describe, expect, it } from 'vitest';
import {
  bumpSpeedLoss,
  circleOverlap,
  closingSpeed,
  impactMagnitude,
  pairKey,
  resolveKartPair,
  sweepCircleAgainstCircle,
  sweepCircleAgainstSegment,
} from '../src/game/collision';
import type { KartPairBody } from '../src/game/collision';
import { BUMP_GENTLE_LOSS, BUMP_STRONG_LOSS } from '../src/game/constants';

function body(
  id: number,
  x: number,
  z: number,
  heading = 0,
  speed = 0,
  prevX = x,
  prevZ = z,
  radius = 1.15,
): KartPairBody {
  return { id, x, z, prevX, prevZ, heading, speed, radius };
}

describe('kart circle collision geometry', () => {
  it('returns null when circles do not overlap', () => {
    const a = { x: 0, z: 0, radius: 1 };
    const b = { x: 5, z: 0, radius: 1 };
    expect(circleOverlap(a, b)).toBeNull();
  });

  it('treats exact touching as no overlap', () => {
    const a = { x: 0, z: 0, radius: 1, heading: 0 };
    const b = { x: 2, z: 0, radius: 1, heading: 0 };
    expect(circleOverlap(a, b)).toBeNull();
  });

  it('computes side-by-side overlap normal and penetration', () => {
    const a = body(1, 0, 0);
    const b = body(2, 1.5, 0);
    const hit = circleOverlap(a, b);
    expect(hit).not.toBeNull();
    expect(hit!.nx).toBeCloseTo(1, 5);
    expect(hit!.nz).toBeCloseTo(0, 5);
    expect(hit!.penetration).toBeCloseTo(0.8, 5);
  });

  it('handles head-on overlap along the travel axis', () => {
    const a = body(1, 0, 0, 0, 12);
    const b = body(2, 0, 1, Math.PI, 12);
    const hit = circleOverlap(a, b);
    expect(hit).not.toBeNull();
    expect(hit!.nx).toBeCloseTo(0, 5);
    expect(hit!.nz).toBeCloseTo(1, 5);
    expect(closingSpeed(a, b, hit!.nx, hit!.nz)).toBeCloseTo(24, 4);
  });

  it('returns a deterministic finite normal for nearly coincident centers', () => {
    const a = body(1, 0, 0, 0, 5);
    const b = body(2, 0, 0, Math.PI / 2, 5);
    const first = circleOverlap(a, b);
    const second = circleOverlap(a, b);
    expect(first).not.toBeNull();
    expect(Number.isFinite(first!.nx)).toBe(true);
    expect(Number.isFinite(first!.nz)).toBe(true);
    expect(first!.nx).toBe(second!.nx);
    expect(first!.nz).toBe(second!.nz);
    expect(Math.hypot(first!.nx, first!.nz)).toBeCloseTo(1, 6);
  });
});

describe('kart pair resolution', () => {
  it('separates a side-by-side overlap without spending speed on parallel contact', () => {
    const a = body(1, 0, 0, 0, 10);
    const b = body(2, 1.5, 0, 0, 10);
    const res = resolveKartPair(a, b, { allowImpulse: true });
    expect(res).not.toBeNull();
    expect(res!.correction).toBeGreaterThan(0);
    expect(res!.impact).toBe(0);
    expect(res!.speedLoss).toBe(0);
    a.x -= res!.nx * res!.correction;
    b.x += res!.nx * res!.correction;
    expect(circleOverlap(a, b)).toBeNull();
  });

  it('applies bounded nonlinear speed loss and heading deflection on a head-on hit', () => {
    const a = body(1, 0, 0, 0, 15);
    const b = body(2, 0, 1.0, Math.PI, 15);
    const res = resolveKartPair(a, b, { allowImpulse: true });
    expect(res).not.toBeNull();
    expect(res!.impact).toBeGreaterThan(0.9);
    expect(res!.speedLoss).toBeGreaterThan(0.1);
    expect(res!.speedLoss).toBeLessThanOrEqual(BUMP_STRONG_LOSS);
    expect(res!.wobbleTime).toBeGreaterThan(0);
    expect(res!.headingDeltaA).toBeCloseTo(0, 6);
    expect(res!.headingDeltaB).toBeCloseTo(0, 6);
  });

  it('deflects side-by-side contact away from the other kart', () => {
    const a = body(1, 0, 0, 0, 22);
    const b = body(2, 1.2, 0.4, 0, 10);
    const res = resolveKartPair(a, b, { allowImpulse: true });
    expect(res).not.toBeNull();
    expect(res!.impact).toBeGreaterThan(0);
    expect(res!.headingDeltaA).toBeLessThan(0);
    expect(res!.headingDeltaB).toBeGreaterThan(0);
  });

  it('resolves overlap but applies no impulse to separating bodies', () => {
    const a = body(1, 0, 0, -Math.PI / 2, 8);
    const b = body(2, 1.5, 0, Math.PI / 2, 8);
    const res = resolveKartPair(a, b, { allowImpulse: true });
    expect(res).not.toBeNull();
    expect(res!.correction).toBeGreaterThan(0);
    expect(res!.closingSpeed).toBeLessThan(0);
    expect(res!.impact).toBe(0);
    expect(res!.speedLoss).toBe(0);
  });

  it('keeps positional separation active but suppresses impulses during cooldown', () => {
    const a = body(1, 0, 0, 0, 15);
    const b = body(2, 0, 1.0, Math.PI, 15);
    const res = resolveKartPair(a, b, { allowImpulse: false });
    expect(res).not.toBeNull();
    expect(res!.correction).toBeGreaterThan(0);
    expect(res!.impact).toBe(0);
    expect(res!.speedLoss).toBe(0);
    expect(res!.headingDeltaA).toBe(0);
    expect(res!.headingDeltaB).toBe(0);
  });

  it('detects a boost-speed crossing between fixed steps via sweep', () => {
    const a = body(1, 12, 0, Math.PI / 2, 30, 0, 0);
    const b = body(2, 0, 0, -Math.PI / 2, 30, 12, 0);
    expect(circleOverlap(a, b)).toBeNull();
    const hit = sweepCircleAgainstCircle(0, 0, 12, 0, 12, 0, 0, 0, 2.3);
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeGreaterThan(0.35);
    expect(hit!.t).toBeLessThan(0.45);
    expect(hit!.nx).toBeCloseTo(1, 4);
    const res = resolveKartPair(a, b, { allowImpulse: true });
    expect(res).not.toBeNull();
    expect(res!.swept).toBe(true);
    expect(res!.correction).toBe(0);
    expect(res!.impact).toBeGreaterThan(0.9);
    expect(res!.speedLoss).toBeGreaterThan(0.1);
  });

  it('uses a symmetric pair key', () => {
    expect(pairKey(3, 1)).toBe('1:3');
    expect(pairKey(1, 3)).toBe('1:3');
  });

  it('keeps the speed-loss curve nonlinear and bounded', () => {
    expect(bumpSpeedLoss(0)).toBeCloseTo(BUMP_GENTLE_LOSS, 6);
    expect(bumpSpeedLoss(0.5)).toBeLessThan(0.1);
    expect(bumpSpeedLoss(1)).toBeCloseTo(BUMP_STRONG_LOSS, 6);
    expect(impactMagnitude(0)).toBe(0);
    expect(impactMagnitude(100)).toBe(1);
  });
});

describe('swept circle against segment', () => {
  it('hits a static segment with the closest-point normal', () => {
    const hit = sweepCircleAgainstSegment(0, -5, 0, 5, -5, 0, 5, 0, 1);
    expect(hit).not.toBeNull();
    expect(hit!.t).toBeCloseTo(0.4, 3);
    expect(hit!.nx).toBeCloseTo(0, 5);
    expect(hit!.nz).toBeCloseTo(-1, 5);
  });

  it('misses when the swept path stays outside the radius', () => {
    const hit = sweepCircleAgainstSegment(-5, 2, 5, 2, -5, 0, 5, 0, 1);
    expect(hit).toBeNull();
  });
});
