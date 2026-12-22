import type { KartStats, SurfaceKind } from './types';
import { clamp } from './math';
import { DRIFT_BOOST_THRESHOLD, DRIFT_MIN_SPEED } from './constants';

export interface KartInput {
  accelerate: boolean;
  brake: boolean;
  steer: number;
  drift: boolean;
}

export interface PhysicsKart {
  x: number;
  z: number;
  heading: number;
  speed: number;
  driftCharge: number;
  drifting: boolean;
  driftDir: number;
  boostTimer: number;
  shieldTimer: number;
  slowTimer: number;
  stunTimer: number;
}

export interface PhysicsContext {
  surface: SurfaceKind;
  stats: KartStats;
  dt: number;
}

export interface PhysicsResult {
  driftBoosted: boolean;
}

export function stepKartPhysics(kart: PhysicsKart, input: KartInput, ctx: PhysicsContext): PhysicsResult {
  const dt = ctx.dt;
  const result: PhysicsResult = { driftBoosted: false };

  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.slowTimer = Math.max(0, kart.slowTimer - dt);
  kart.stunTimer = Math.max(0, kart.stunTimer - dt);

  const stunned = kart.stunTimer > 0;
  const steer = stunned ? 0 : clamp(input.steer, -1, 1);
  const throttle = !stunned && input.accelerate;
  const brake = !stunned && input.brake;

  const offroad = ctx.surface === 'offroad';
  const surfaceSpeed = offroad ? 0.55 : 1;
  const surfaceAccel = offroad ? 0.65 : 1;
  const boosted = kart.boostTimer > 0;
  const slowed = kart.slowTimer > 0 && !boosted;
  const slowFactor = slowed ? 0.55 : 1;
  const maxForward = ctx.stats.maxSpeed * surfaceSpeed * (boosted ? 1.32 : 1) * slowFactor;
  const accelMul = (boosted ? 1.7 : 1) * surfaceAccel;

  let s = kart.speed;
  if (throttle) {
    const ratio = s / Math.max(1, maxForward);
    const curve = s < 0 ? 1.6 : Math.max(0.12, 1 - Math.max(0, ratio) * 0.92);
    s += ctx.stats.accel * accelMul * curve * dt;
  } else if (brake) {
    if (s > 0.6) {
      s -= ctx.stats.accel * 2.1 * dt;
    } else {
      s -= ctx.stats.accel * 0.75 * dt;
    }
  } else {
    const decel = (offroad ? 6.0 : 2.2) + Math.abs(s) * (offroad ? 1.6 : 0.35);
    if (s > 0) s = Math.max(0, s - decel * dt);
    else if (s < 0) s = Math.min(0, s + decel * dt);
  }

  if (offroad) s *= Math.exp(-0.9 * dt);
  if (s > maxForward) s += (maxForward - s) * Math.min(1, 5 * dt);
  const reverseMax = ctx.stats.maxSpeed * 0.35;
  if (s < -reverseMax) s = -reverseMax;

  const speedAbs = Math.abs(s);
  const speedSteer = Math.min(1, speedAbs / 4.5);
  const highSpeedDamp = 1 - 0.34 * Math.min(1, speedAbs / ctx.stats.maxSpeed);

  const wantDrift = input.drift && speedAbs > DRIFT_MIN_SPEED && Math.abs(steer) > 0.25 && !offroad && !stunned;
  if (!kart.drifting) {
    if (wantDrift) {
      kart.drifting = true;
      kart.driftDir = Math.sign(steer) || 1;
      kart.driftCharge = 0;
    }
  } else {
    const release = !input.drift || speedAbs < 6 || stunned;
    if (release) {
      if (kart.driftCharge >= DRIFT_BOOST_THRESHOLD && !stunned && !offroad) {
        kart.boostTimer = Math.max(kart.boostTimer, Math.min(1.6, 0.45 + kart.driftCharge * 0.55));
        result.driftBoosted = true;
      }
      kart.drifting = false;
      kart.driftCharge = 0;
      kart.driftDir = 0;
    } else if (offroad) {
      kart.drifting = false;
      kart.driftCharge = 0;
      kart.driftDir = 0;
    } else {
      kart.driftCharge = Math.min(2.5, kart.driftCharge + dt * (0.55 + Math.abs(steer) * 0.65));
    }
  }

  const drifting = kart.drifting;
  const turnRate = ctx.stats.turn * highSpeedDamp * (drifting ? 1.38 : 1);
  let steerEff = steer;
  if (drifting) {
    const dir = kart.driftDir || Math.sign(steer) || 1;
    steerEff = clamp(dir * 0.55 + steer * 0.65, -1, 1);
  }
  const reverseSign = s < -0.1 ? -1 : 1;
  if (!stunned) {
    kart.heading -= steerEff * turnRate * speedSteer * reverseSign * dt;
  }

  const fx = Math.sin(kart.heading);
  const fz = Math.cos(kart.heading);
  kart.x += fx * s * dt;
  kart.z += fz * s * dt;
  kart.speed = s;

  return result;
}
