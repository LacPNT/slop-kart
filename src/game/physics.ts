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
  const maxForward = ctx.stats.maxSpeed * surfaceSpeed * (boosted ? 1.42 : 1) * slowFactor;
  const accelMul = (boosted ? 1.85 : 1) * surfaceAccel;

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
        kart.boostTimer = Math.max(kart.boostTimer, Math.min(1.85, 0.5 + kart.driftCharge * 0.6));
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

export interface SpaceKart extends PhysicsKart {
  y: number;
  pitch: number;
  roll: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface SpaceContext {
  stats: KartStats;
  dt: number;
  /** Route pitch the craft's attitude assist tries to hold. */
  targetPitch: number;
  /** Route roll (banking) the craft's attitude assist tries to hold. */
  targetRoll: number;
  /** Route attraction acceleration in world space. */
  attractionX: number;
  attractionY: number;
  attractionZ: number;
  /** Low linear drag per second. */
  drag: number;
}

export interface SpacePhysicsResult {
  driftBoosted: boolean;
}

/**
 * Guided low-gravity flight: thrust changes 3D velocity along the craft's forward
 * vector, brake assist opposes velocity without ground friction, drift is a lateral
 * air-brake, and attitude assist follows the route pitch/roll.
 */
export function stepSpacePhysics(kart: SpaceKart, input: KartInput, ctx: SpaceContext): SpacePhysicsResult {
  const dt = ctx.dt;
  const result: SpacePhysicsResult = { driftBoosted: false };

  kart.boostTimer = Math.max(0, kart.boostTimer - dt);
  kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  kart.slowTimer = Math.max(0, kart.slowTimer - dt);
  kart.stunTimer = Math.max(0, kart.stunTimer - dt);

  const stunned = kart.stunTimer > 0;
  const steer = stunned ? 0 : clamp(input.steer, -1, 1);
  const throttle = !stunned && input.accelerate;
  const brake = !stunned && input.brake;
  const airBrake = !stunned && input.drift;
  const boosted = kart.boostTimer > 0;
  const slowed = kart.slowTimer > 0 && !boosted;
  const slowFactor = slowed ? 0.55 : 1;

  // Attitude: bounded yaw, with guided pitch/roll toward the route frame.
  const speedAbs = Math.hypot(kart.vx, kart.vy, kart.vz);
  const yawRate = ctx.stats.turn * (0.5 + 0.5 * Math.min(1, speedAbs / 12));
  if (!stunned) {
    kart.heading -= steer * yawRate * dt;
    const pitchStep = clamp(ctx.targetPitch - kart.pitch, -1.4 * dt, 1.4 * dt);
    kart.pitch += pitchStep;
    const rollStep = clamp(ctx.targetRoll - kart.roll, -2.2 * dt, 2.2 * dt);
    kart.roll += rollStep;
  }
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftDir = 0;

  const cosP = Math.cos(kart.pitch);
  const fx = Math.sin(kart.heading) * cosP;
  const fy = Math.sin(kart.pitch);
  const fz = Math.cos(kart.heading) * cosP;
  // Right vector is horizontal so roll never changes the thrust plane.
  const rx = Math.cos(kart.heading);
  const rz = -Math.sin(kart.heading);

  // Thrust: changes velocity along the vehicle's forward direction.
  if (throttle) {
    const accel = ctx.stats.accel * (boosted ? 1.85 : 1) * slowFactor;
    kart.vx += fx * accel * dt;
    kart.vy += fy * accel * dt;
    kart.vz += fz * accel * dt;
  }

  // Brake assist: oppose velocity directly (no ground friction in space).
  if (brake) {
    const v = Math.hypot(kart.vx, kart.vy, kart.vz);
    if (v > 1e-4) {
      const decel = ctx.stats.accel * 1.6 * dt;
      const k = Math.max(0, v - decel) / v;
      kart.vx *= k;
      kart.vy *= k;
      kart.vz *= k;
    }
  }

  // Lateral air-brake: bleed sideways velocity only.
  if (airBrake) {
    const side = kart.vx * rx + kart.vz * rz;
    const damp = 1 - Math.exp(-3.5 * dt);
    kart.vx -= rx * side * damp;
    kart.vz -= rz * side * damp;
  }

  // Low linear drag prevents endless drift.
  const dragK = Math.exp(-ctx.drag * dt);
  kart.vx *= dragK;
  kart.vy *= dragK;
  kart.vz *= dragK;

  // Weak/strong route attraction (computed by the race from the local frame).
  kart.vx += ctx.attractionX * dt;
  kart.vy += ctx.attractionY * dt;
  kart.vz += ctx.attractionZ * dt;

  // Clamp speed for an arcade feel.
  const maxV = ctx.stats.maxSpeed * (boosted ? 1.42 : 1) * slowFactor;
  const vNow = Math.hypot(kart.vx, kart.vy, kart.vz);
  if (vNow > maxV) {
    const k = maxV / vNow;
    kart.vx *= k;
    kart.vy *= k;
    kart.vz *= k;
  }
  // Keep a tiny turn when nearly parked so the craft never deadlocks.
  if (throttle && vNow < 0.5) {
    kart.vx += fx * 2 * dt;
    kart.vy += fy * 2 * dt;
    kart.vz += fz * 2 * dt;
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.z += kart.vz * dt;
  kart.speed = kart.vx * fx + kart.vy * fy + kart.vz * fz;
  return result;
}

