import type { RaceKart, RaceState } from './race';
import type { KartInput } from './physics';
import { clamp, normalizeAngle } from './math';
import { hazardLateralAt } from '../track/hazards';

export interface AIOutput {
  input: KartInput;
  useItem: boolean;
  respawn: boolean;
}

export function chooseAIInput(kart: RaceKart, race: RaceState, dt: number): AIOutput {
  const samples = race.samples;
  const count = samples.count;
  const spacing = samples.spacing;
  const speed = Math.abs(kart.speed);

  // Kart avoidance: nudge the target line and ease off when another kart is directly ahead.
  let desiredLineOffset = kart.aiLineOffset;
  let speedCap = kart.stats.maxSpeed;
  const fwdX = Math.sin(kart.heading);
  const fwdZ = Math.cos(kart.heading);
  const rightX = -Math.cos(kart.heading);
  const rightZ = Math.sin(kart.heading);
  for (const other of race.karts) {
    if (other.id === kart.id || other.finished) continue;
    const dx = other.x - kart.x;
    const dz = other.z - kart.z;
    if (dx * dx + dz * dz > 100) continue;
    const ahead = dx * fwdX + dz * fwdZ;
    if (ahead < 1.0 || ahead > 9.5) continue;
    const side = dx * rightX + dz * rightZ;
    if (Math.abs(side) > 2.7) continue;
    const passSign = Math.abs(side) > 0.3 ? -Math.sign(side) : kart.id % 2 === 0 ? -1 : 1;
    desiredLineOffset = clamp(kart.aiLineOffset + passSign * 2.2, -samples.halfWidth * 0.55, samples.halfWidth * 0.55);
    speedCap = Math.min(speedCap, Math.max(9, Math.abs(other.speed) + 2.0));
  }

  // Sweeper avoidance: predict where the hazard will be when we arrive and pick the free side.
  for (const h of race.hazards) {
    const aheadMeters = ((h.def.progress - kart.progress + 1) % 1) * samples.length;
    if (aheadMeters <= 0 || aheadMeters > 24 + speed * 0.5) continue;
    const eta = aheadMeters / Math.max(8, speed);
    const futureLateral = hazardLateralAt(h.def, race.time + eta);
    const clearance = h.radius + 2.45;
    if (Math.abs(desiredLineOffset - futureLateral) < clearance) {
      const side = futureLateral >= 0 ? -1 : 1;
      desiredLineOffset = clamp(futureLateral + side * clearance, -samples.halfWidth * 0.55, samples.halfWidth * 0.55);
    }
  }

  const lookaheadDist = 11 + speed * 0.75;
  const lookIndex = (kart.nearestIndex + Math.round(lookaheadDist / spacing)) % count;
  const p = samples.points[lookIndex];
  const n = samples.normals[lookIndex];
  const offset = clamp(desiredLineOffset, -samples.halfWidth * 0.55, samples.halfWidth * 0.55);
  const tx = p.x + n.x * offset;
  const tz = p.z + n.z * offset;
  const desired = Math.atan2(tx - kart.x, tz - kart.z);
  const diff = normalizeAngle(desired - kart.heading);
  const steer = clamp(-diff * 2.4, -1, 1);

  const baseHeading = Math.atan2(samples.tangents[kart.nearestIndex].x, samples.tangents[kart.nearestIndex].z);
  let maxCurvature = 0;
  for (const baseDist of [8, 15, 24, 36]) {
    const look = baseDist + speed * 0.35;
    const idx = (kart.nearestIndex + Math.round(look / spacing)) % count;
    const t = samples.tangents[idx];
    const ang = Math.abs(normalizeAngle(Math.atan2(t.x, t.z) - baseHeading));
    if (ang > 0.12) {
      const curvature = ang / look;
      if (curvature > maxCurvature) maxCurvature = curvature;
    }
  }
  const lateralAccel = 20 * kart.stats.grip;
  const safeSpeed = maxCurvature > 0.001 ? Math.sqrt(lateralAccel / maxCurvature) : 999;
  const cornerFactor = clamp(1.02 - Math.abs(diff) * 0.18, 0.55, 1);
  const targetSpeed = Math.max(8, Math.min(kart.stats.maxSpeed, speedCap, safeSpeed * 0.92 * cornerFactor));

  let accelerate = kart.speed < targetSpeed * 1.01;
  let brake = kart.speed > targetSpeed * 1.1 && kart.speed > 7;
  if (Math.abs(diff) > 1.25 && speed > 8) {
    accelerate = false;
    brake = true;
  }
  if (accelerate && brake) accelerate = false;

  let respawn = false;
  kart.aiStuckTimer += dt;
  if (kart.aiStuckTimer >= 2.5) {
    const moved = Math.hypot(kart.x - kart.aiStuckX, kart.z - kart.aiStuckZ);
    if (moved < 3.0 && !kart.finished) respawn = true;
    kart.aiStuckTimer = 0;
    kart.aiStuckX = kart.x;
    kart.aiStuckZ = kart.z;
  }

  let useItem = false;
  if (kart.item && kart.aiItemTimer <= 0 && !kart.finished) {
    useItem = true;
    kart.aiItemTimer = kart.aiItemDelay * (0.7 + race.rng() * 0.8);
  }

  return {
    input: { accelerate, brake, steer, drift: false },
    useItem,
    respawn,
  };
}
