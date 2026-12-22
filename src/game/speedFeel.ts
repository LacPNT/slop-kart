import { clamp, lerp } from './math';
import type { SurfaceKind } from './types';

export interface SpeedFeelState {
  previousSpeed: number;
  speedRatio: number;
  smoothSpeedRatio: number;
  acceleration: number;
  accelImpulse: number;
  boostStrength: number;
  boostIgnition: number;
  wasBoosting: boolean;
  surface: SurfaceKind;
}

export interface SpeedFeelInput {
  speed: number;
  maxSpeed: number;
  maxAccel: number;
  boosting: boolean;
  surface: SurfaceKind;
  dt: number;
  reducedEffects: boolean;
}

export function createSpeedFeelState(): SpeedFeelState {
  return {
    previousSpeed: 0,
    speedRatio: 0,
    smoothSpeedRatio: 0,
    acceleration: 0,
    accelImpulse: 0,
    boostStrength: 0,
    boostIgnition: 0,
    wasBoosting: false,
    surface: 'road',
  };
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function speedFov(speedRatio: number, boostStrength: number, reducedEffects: boolean): number {
  const base = 66;
  const speedAdd = (reducedEffects ? 4 : 7) * smoothstep(0.15, 1, clamp(speedRatio, 0, 1));
  const boostAdd = (reducedEffects ? 2 : 4) * clamp(boostStrength, 0, 1);
  return base + speedAdd + boostAdd;
}

export function cameraDistance(speedRatio: number, boostStrength: number, reducedEffects: boolean): number {
  const r = clamp(speedRatio, 0, 1);
  const b = clamp(boostStrength, 0, 1);
  return 8.6 + (reducedEffects ? 0.7 : 1.3) * r + (reducedEffects ? 0.4 : 0.9) * b;
}

export function cameraLookAhead(speed: number, speedRatio: number, reducedEffects: boolean): number {
  if (speed < -0.5) return 2.2;
  const r = clamp(speedRatio, 0, 1);
  return 5.0 + (reducedEffects ? 0.7 : 1.5) * r;
}

/** Updates presentation-only speed state. Returns true on the frame a boost ignites. */
export function updateSpeedFeel(state: SpeedFeelState, input: SpeedFeelInput): boolean {
  const dt = clamp(input.dt, 0, 0.1);
  const speedAbs = Math.abs(input.speed);
  const speedRatio = input.maxSpeed > 0 ? clamp(speedAbs / input.maxSpeed, 0, 1.2) : 0;
  const acceleration = dt > 1e-5 ? (speedAbs - state.previousSpeed) / dt : 0;
  const accelRatio = input.maxAccel > 0 ? clamp(acceleration / input.maxAccel, -1, 1) : 0;

  let ignited = false;
  if (input.boosting && !state.wasBoosting) {
    state.boostIgnition = 1;
    ignited = true;
  }
  state.wasBoosting = input.boosting;
  state.surface = input.surface;
  state.speedRatio = speedRatio;
  state.acceleration = acceleration;

  const smooth = 1 - Math.exp(-(input.reducedEffects ? 5 : 8) * dt);
  state.smoothSpeedRatio = lerp(state.smoothSpeedRatio, clamp(speedRatio, 0, 1), smooth);
  state.accelImpulse = lerp(state.accelImpulse, accelRatio, 1 - Math.exp(-10 * dt));
  state.boostStrength = lerp(
    state.boostStrength,
    input.boosting ? 1 : 0,
    1 - Math.exp(-(input.reducedEffects ? 6 : 10) * dt),
  );
  state.boostIgnition = Math.max(0, state.boostIgnition - dt * 2.6);
  state.previousSpeed = speedAbs;
  return ignited;
}
