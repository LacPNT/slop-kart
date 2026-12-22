import { describe, expect, it } from 'vitest';
import { stepKartPhysics } from '../src/game/physics';
import type { PhysicsKart } from '../src/game/physics';
import { KART_ARCHETYPES } from '../src/game/constants';

function makeKart(): PhysicsKart {
  return {
    x: 0, z: 0, heading: 0, speed: 0,
    driftCharge: 0, drifting: false, driftDir: 0,
    boostTimer: 0, shieldTimer: 0, slowTimer: 0, stunTimer: 0,
  };
}

const balanced = KART_ARCHETYPES[0];
const NO_INPUT = { accelerate: false, brake: false, steer: 0, drift: false };

describe('kart physics', () => {
  it('accelerates and respects the speed cap', () => {
    const k = makeKart();
    for (let i = 0; i < 60 * 8; i++) {
      stepKartPhysics(k, { ...NO_INPUT, accelerate: true }, { surface: 'road', stats: balanced, dt: 1 / 60 });
    }
    expect(k.speed).toBeGreaterThan(balanced.maxSpeed * 0.9);
    expect(k.speed).toBeLessThan(balanced.maxSpeed * 1.02);
    expect(k.z).toBeGreaterThan(100);
  });

  it('slows and reverses with brake', () => {
    const k = makeKart();
    k.speed = 15;
    for (let i = 0; i < 60 * 3; i++) {
      stepKartPhysics(k, { ...NO_INPUT, brake: true }, { surface: 'road', stats: balanced, dt: 1 / 60 });
    }
    expect(k.speed).toBeLessThan(0);
  });

  it('steers left and right in opposite directions', () => {
    const left = makeKart();
    const right = makeKart();
    left.speed = 15;
    right.speed = 15;
    for (let i = 0; i < 30; i++) {
      stepKartPhysics(left, { ...NO_INPUT, accelerate: true, steer: -1 }, { surface: 'road', stats: balanced, dt: 1 / 60 });
      stepKartPhysics(right, { ...NO_INPUT, accelerate: true, steer: 1 }, { surface: 'road', stats: balanced, dt: 1 / 60 });
    }
    expect(left.heading).toBeGreaterThan(0);
    expect(right.heading).toBeLessThan(0);
  });

  it('off-road limits speed', () => {
    const k = makeKart();
    for (let i = 0; i < 60 * 8; i++) {
      stepKartPhysics(k, { ...NO_INPUT, accelerate: true }, { surface: 'offroad', stats: balanced, dt: 1 / 60 });
    }
    expect(k.speed).toBeLessThan(balanced.maxSpeed * 0.62);
  });

  it('drift charges and releases a mini-boost', () => {
    const k = makeKart();
    k.speed = 18;
    for (let i = 0; i < 70; i++) {
      stepKartPhysics(k, { ...NO_INPUT, accelerate: true, steer: 1, drift: true }, { surface: 'road', stats: balanced, dt: 1 / 60 });
    }
    expect(k.drifting).toBe(true);
    expect(k.driftCharge).toBeGreaterThan(0.55);
    stepKartPhysics(k, { ...NO_INPUT, accelerate: true, steer: 1, drift: false }, { surface: 'road', stats: balanced, dt: 1 / 60 });
    expect(k.drifting).toBe(false);
    expect(k.boostTimer).toBeGreaterThan(0.4);
  });

  it('stun blocks throttle', () => {
    const k = makeKart();
    k.speed = 20;
    k.stunTimer = 1;
    for (let i = 0; i < 30; i++) {
      stepKartPhysics(k, { ...NO_INPUT, accelerate: true }, { surface: 'road', stats: balanced, dt: 1 / 60 });
    }
    expect(k.speed).toBeLessThan(20);
  });
});
