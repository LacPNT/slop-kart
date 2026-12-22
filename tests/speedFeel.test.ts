import { describe, expect, it } from 'vitest';
import {
  cameraDistance,
  cameraLookAhead,
  createSpeedFeelState,
  smoothstep,
  speedFov,
  updateSpeedFeel,
} from '../src/game/speedFeel';

describe('speed feel presentation', () => {
  it('smoothstep clamps and interpolates', () => {
    expect(smoothstep(0.15, 1, 0)).toBe(0);
    expect(smoothstep(0.15, 1, 0.15)).toBe(0);
    expect(smoothstep(0.15, 1, 1)).toBe(1);
    const mid = smoothstep(0.15, 1, 0.575);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
  });

  it('widens FOV modestly with speed and less during boost', () => {
    expect(speedFov(0, 0, false)).toBeCloseTo(66, 5);
    expect(speedFov(1, 0, false)).toBeCloseTo(75, 5);
    expect(speedFov(1, 1, false)).toBeCloseTo(81, 5);
    expect(speedFov(1, 1, true)).toBeCloseTo(74, 5);
    expect(speedFov(0.5, 0, false)).toBeGreaterThan(66);
    expect(speedFov(0.5, 0, false)).toBeLessThan(75);
    expect(speedFov(1, 1, true)).toBeLessThan(speedFov(1, 1, false));
  });

  it('pulls the camera back with speed and boost, but less in reduced effects', () => {
    const slow = cameraDistance(0, 0, false);
    const fast = cameraDistance(1, 0, false);
    const boosted = cameraDistance(1, 1, false);
    const reduced = cameraDistance(1, 1, true);
    expect(fast).toBeGreaterThan(slow);
    expect(boosted).toBeGreaterThan(fast);
    expect(reduced).toBeLessThan(boosted);
  });

  it('increases look-ahead with speed and shortens it in reverse', () => {
    expect(cameraLookAhead(10, 0, false)).toBeCloseTo(5, 5);
    expect(cameraLookAhead(27, 1, false)).toBeGreaterThan(5);
    expect(cameraLookAhead(-5, 0, false)).toBeCloseTo(2.2, 5);
    expect(cameraLookAhead(27, 1, true)).toBeLessThan(cameraLookAhead(27, 1, false));
  });

  it('smooths acceleration and speed ratio without feeding back into physics', () => {
    const state = createSpeedFeelState();
    for (let i = 0; i < 60; i++) {
      const speed = (i / 60) * 27;
      updateSpeedFeel(state, {
        speed,
        maxSpeed: 27,
        maxAccel: 18,
        boosting: false,
        surface: 'road',
        dt: 1 / 60,
        reducedEffects: false,
      });
    }
    expect(state.previousSpeed).toBeCloseTo((59 / 60) * 27, 5);
    expect(state.speedRatio).toBeGreaterThan(0.95);
    expect(state.smoothSpeedRatio).toBeGreaterThan(0);
    expect(state.smoothSpeedRatio).toBeLessThanOrEqual(1);
    expect(state.accelImpulse).toBeGreaterThan(0);
    expect(Number.isFinite(state.acceleration)).toBe(true);
  });

  it('emits a boost ignition impulse once and decays it', () => {
    const state = createSpeedFeelState();
    const base = { speed: 20, maxSpeed: 27, maxAccel: 18, surface: 'road' as const, dt: 1 / 60, reducedEffects: false };
    expect(updateSpeedFeel(state, { ...base, boosting: false })).toBe(false);
    expect(state.boostIgnition).toBe(0);
    expect(updateSpeedFeel(state, { ...base, boosting: true })).toBe(true);
    expect(state.boostIgnition).toBeGreaterThan(0.9);
    const afterIgnition = state.boostIgnition;
    expect(updateSpeedFeel(state, { ...base, boosting: true })).toBe(false);
    expect(state.boostIgnition).toBeLessThan(afterIgnition);
    for (let i = 0; i < 10; i++) updateSpeedFeel(state, { ...base, boosting: true });
    expect(state.boostStrength).toBeGreaterThan(0.5);
    for (let i = 0; i < 120; i++) updateSpeedFeel(state, { ...base, boosting: false });
    expect(state.boostStrength).toBeLessThan(0.05);
  });

  it('smooths more gently with reduced effects and ignores zero delta', () => {
    const normal = createSpeedFeelState();
    const reduced = createSpeedFeelState();
    for (let i = 0; i < 5; i++) {
      const input = { speed: 27, maxSpeed: 27, maxAccel: 18, boosting: false, surface: 'road' as const, dt: 1 / 60 };
      updateSpeedFeel(normal, { ...input, reducedEffects: false });
      updateSpeedFeel(reduced, { ...input, reducedEffects: true });
    }
    expect(normal.smoothSpeedRatio).toBeGreaterThan(reduced.smoothSpeedRatio);
    const before = reduced.smoothSpeedRatio;
    updateSpeedFeel(reduced, {
      speed: 27,
      maxSpeed: 27,
      maxAccel: 18,
      boosting: false,
      surface: 'offroad',
      dt: 0,
      reducedEffects: true,
    });
    expect(reduced.smoothSpeedRatio).toBe(before);
    expect(reduced.surface).toBe('offroad');
    expect(Number.isFinite(reduced.acceleration)).toBe(true);
  });
});
