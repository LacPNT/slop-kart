import { describe, expect, it } from 'vitest';
import { stepSpacePhysics } from '../src/game/physics';
import type { SpaceKart } from '../src/game/physics';
import { KART_ARCHETYPES } from '../src/game/constants';
import { TRACKS } from '../src/track/tracks';
import { clearEvents, createRace, respawnKart, updateRace } from '../src/game/race';
import { nearestOnTrack, pointAtProgress } from '../src/track/centerline';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };
const balanced = KART_ARCHETYPES[0];

function makeSpaceKart(): SpaceKart {
  return {
    x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0,
    vx: 0, vy: 0, vz: 0, speed: 0,
    driftCharge: 0, drifting: false, driftDir: 0,
    boostTimer: 0, shieldTimer: 0, slowTimer: 0, stunTimer: 0,
  };
}

function context(overrides: Partial<Parameters<typeof stepSpacePhysics>[2]> = {}) {
  return {
    stats: balanced,
    dt: 1 / 60,
    targetPitch: 0,
    targetRoll: 0,
    attractionX: 0,
    attractionY: 0,
    attractionZ: 0,
    drag: 0.16,
    ...overrides,
  };
}

describe('guided low-gravity space physics', () => {
  it('thrust changes velocity along the craft forward vector', () => {
    const k = makeSpaceKart();
    k.heading = 0.4;
    k.pitch = 0.35;
    for (let i = 0; i < 90; i++) {
      stepSpacePhysics(k, { ...NO_INPUT, accelerate: true }, context());
    }
    const cosP = Math.cos(k.pitch);
    const fx = Math.sin(k.heading) * cosP;
    const fy = Math.sin(k.pitch);
    const fz = Math.cos(k.heading) * cosP;
    const speed = Math.hypot(k.vx, k.vy, k.vz);
    expect(speed).toBeGreaterThan(8);
    expect((k.vx * fx + k.vy * fy + k.vz * fz) / speed).toBeGreaterThan(0.99);
    expect(k.y).toBeGreaterThan(1);
  });

  it('brake assist slows the craft without ground friction', () => {
    const k = makeSpaceKart();
    k.vz = 22;
    for (let i = 0; i < 60; i++) {
      stepSpacePhysics(k, { ...NO_INPUT, brake: true }, context({ drag: 0 }));
    }
    expect(Math.hypot(k.vx, k.vy, k.vz)).toBeLessThan(1);
  });

  it('lateral air-brake bleeds sideways velocity only', () => {
    const k = makeSpaceKart();
    k.vx = 12;
    k.vz = 12;
    for (let i = 0; i < 60; i++) {
      stepSpacePhysics(k, { ...NO_INPUT, drift: true }, context());
    }
    expect(Math.abs(k.vx)).toBeLessThan(1);
    expect(k.vz).toBeGreaterThan(5);
  });

  it('keeps angular velocity bounded and pitch assist rate-limited', () => {
    const k = makeSpaceKart();
    k.vz = 15;
    for (let i = 0; i < 120; i++) {
      stepSpacePhysics(k, { ...NO_INPUT, accelerate: true, steer: 1 }, context({ targetPitch: 1.0 }));
    }
    expect(Math.abs(k.heading)).toBeLessThanOrEqual(balanced.turn * 2.05);
    expect(k.pitch).toBeGreaterThan(0.8);
    expect(k.pitch).toBeLessThanOrEqual(1.0 + 1e-6);
    expect(k.roll).toBeGreaterThanOrEqual(-1e-6);
  });

  it('applies route attraction acceleration', () => {
    const k = makeSpaceKart();
    for (let i = 0; i < 30; i++) {
      stepSpacePhysics(k, NO_INPUT, context({ attractionX: 3 }));
    }
    expect(k.vx).toBeGreaterThan(1);
    expect(k.x).toBeGreaterThan(0.1);
  });
});

describe('space race rules', () => {
  const orbital = TRACKS.find((t) => t.mode === 'space')!;

  function racingState() {
    const race = createRace({
      track: orbital,
      kartStats: balanced,
      colorIndex: 0,
      difficulty: 'normal',
      seed: 11,
    });
    let guard = 0;
    while (race.phase === 'countdown' && guard++ < 400) updateRace(race, 1 / 60, NO_INPUT);
    clearEvents(race);
    return race;
  }

  function place(race: ReturnType<typeof racingState>, progress: number, heightOffset: number): void {
    const tp = pointAtProgress(race.samples, progress, 0);
    const k = race.player;
    k.x = tp.point.x;
    k.y = tp.point.y + heightOffset;
    k.z = tp.point.z;
    k.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
    k.pitch = Math.asin(Math.max(-1, Math.min(1, tp.tangent.y)));
    k.speed = 10;
    const cosP = Math.cos(k.pitch);
    k.vx = Math.sin(k.heading) * cosP * 10;
    k.vy = Math.sin(k.pitch) * 10;
    k.vz = Math.cos(k.heading) * cosP * 10;
    k.nearestIndex = tp.index;
    k.progress = progress;
    k.lateral = 0;
    k.heightError = heightOffset;
    k.sectionId = tp.sectionId;
    k.offroadTime = 0;
    k.hazardCooldown = 0;
    k.respawnCooldown = 0;
  }

  it('counts a gate only inside its 3D opening', () => {
    const race = racingState();
    const k = race.player;
    const cpProgress = 1 / race.track.checkpoints;
    k.nextCheckpoint = 1;
    place(race, cpProgress, 20);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(k.nextCheckpoint).toBe(1);

    place(race, cpProgress, 0);
    k.nextCheckpoint = 1;
    updateRace(race, 1 / 60, NO_INPUT);
    expect(k.nextCheckpoint).toBe(2);
  });

  it('respawn clears 3D velocity and restores the checkpoint transform', () => {
    const race = racingState();
    const k = race.player;
    const cpProgress = 1 / race.track.checkpoints;
    place(race, cpProgress, 0);
    k.nextCheckpoint = 1;
    updateRace(race, 1 / 60, NO_INPUT);
    expect(k.nextCheckpoint).toBe(2);

    k.x += 40;
    k.y += 30;
    k.z -= 25;
    k.vx = 12;
    k.vy = 9;
    k.vz = -8;
    respawnKart(race, k);
    const expected = pointAtProgress(race.samples, cpProgress, 0);
    expect(k.vx).toBe(0);
    expect(k.vy).toBe(0);
    expect(k.vz).toBe(0);
    expect(k.speed).toBe(0);
    expect(k.nextCheckpoint).toBe(2);
    expect(Math.abs(k.x - expected.point.x)).toBeLessThan(0.01);
    expect(Math.abs(k.y - expected.point.y)).toBeLessThan(0.01);
    expect(Math.abs(k.z - expected.point.z)).toBeLessThan(0.01);
    expect(Math.abs(k.pitch - Math.asin(expected.tangent.y))).toBeLessThan(0.01);
  });

  it('keeps a kart from tunneling below the space road surface', () => {
    const race = racingState();
    const k = race.player;
    const tp = pointAtProgress(race.samples, 0.2, 0);
    k.x = tp.point.x;
    k.y = tp.point.y - 2;
    k.z = tp.point.z;
    k.vx = 0;
    k.vy = -8;
    k.vz = 0;
    k.nearestIndex = tp.index;
    k.offroadTime = 0;
    k.respawnCooldown = 0;

    updateRace(race, 1 / 60, NO_INPUT);

    const near = nearestOnTrack(race.samples, k.x, k.z, k.nearestIndex, 20, k.y, k.sectionId);
    expect(near.heightError).toBeGreaterThanOrEqual(k.radius * 0.35 - 0.01);
  });

  it('recovers a craft that drifts outside the recovery radius', () => {
    const race = racingState();
    const k = race.player;
    const before = k.lastCheckpointS;
    k.x += 120;
    k.y += 80;
    k.offroadTime = 0;
    k.respawnCooldown = 0;
    updateRace(race, 1 / 60, NO_INPUT);
    const events = clearEvents(race);
    expect(events.some((e) => e.type === 'respawn' && e.kartId === k.id)).toBe(true);
    expect(k.speed).toBe(0);
    expect(Math.abs(k.lastCheckpointS - before)).toBeLessThan(1e-6);
  });
});
