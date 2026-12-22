import type { RaceKart, RaceState } from './race';
import type { KartInput } from './physics';
import { clamp, normalizeAngle } from './math';
import { hazardLateralAt } from '../track/hazards';
import { pointAtBranchProgress } from '../track/centerline';

export interface AIOutput {
  input: KartInput;
  useItem: boolean;
  respawn: boolean;
}

export function chooseAIInput(kart: RaceKart, race: RaceState, dt: number): AIOutput {
  const samples = race.samples;
  const route = kart.branchId
    ? (samples.branches?.find((b) => b.id === kart.branchId) ?? samples)
    : samples;
  const count = route.count;
  const spacing = route.spacing;
  const speed = Math.abs(kart.speed);
  const nextIndex = (from: number, dist: number): number => {
    const raw = from + Math.round(dist / spacing);
    return route.closed ? ((raw % count) + count) % count : Math.max(0, Math.min(count - 1, raw));
  };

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
    desiredLineOffset = clamp(kart.aiLineOffset + passSign * 2.2, -route.halfWidth * 0.55, route.halfWidth * 0.55);
    speedCap = Math.min(speedCap, Math.max(9, Math.abs(other.speed) + 2.0));
  }

  // Sweeper avoidance: predict where the hazard will be when we arrive and pick the free side.
  for (const h of race.hazards) {
    if ((h.branchId ?? null) !== (kart.branchId ?? null)) continue;
    const aheadMeters = ((h.def.progress - kart.progress + 1) % 1) * samples.length;
    if (aheadMeters <= 0 || aheadMeters > 24 + speed * 0.5) continue;
    if (Math.abs(h.y - kart.y) > h.radius + 2.4) continue;
    const eta = aheadMeters / Math.max(8, speed);
    const futureLateral = hazardLateralAt(h.def, race.time + eta);
    const clearance = h.radius + 2.45;
    if (Math.abs(desiredLineOffset - futureLateral) < clearance) {
      const side = futureLateral >= 0 ? -1 : 1;
      desiredLineOffset = clamp(futureLateral + side * clearance, -route.halfWidth * 0.55, route.halfWidth * 0.55);
    }
  }

  const lookaheadDist = 11 + speed * 0.75;
  const lookIndex = nextIndex(kart.nearestIndex, lookaheadDist);
  const p = route.points[lookIndex];
  const n = route.normals[lookIndex];
  let lineOffset = desiredLineOffset;
  if (!kart.branchId && !kart.aiHighRoute && samples.branches && samples.branches.length > 0) {
    // Karts that prefer the low route stay on the main side of the split.
    const branch = samples.branches[0];
    const span = branch.endProgress - branch.startProgress;
    const rel = (((kart.progress - branch.startProgress) + 1.5) % 1) - 0.5;
    if (span > 1e-6 && rel >= -0.03 && rel <= span * 0.85) {
      lineOffset = Math.min(desiredLineOffset, -route.halfWidth * 0.42);
    }
  }
  const offset = clamp(lineOffset, -route.halfWidth * 0.55, route.halfWidth * 0.55);
  let tx = p.x + n.x * offset;
  let tz = p.z + n.z * offset;

  // Prefer the high branch: steer toward its split path before route selection flips.
  if (!kart.branchId && kart.aiHighRoute && samples.branches && samples.branches.length > 0) {
    const branch = samples.branches[0];
    const span = branch.endProgress - branch.startProgress;
    const rel = (((kart.progress - branch.startProgress) + 1.5) % 1) - 0.5;
    if (span > 1e-6 && rel >= -0.03 && rel <= span * 0.7) {
      const mainLook = kart.progress + lookaheadDist / samples.length;
      const targetProgress = Math.max(branch.startProgress + span * 0.04, Math.min(branch.endProgress - 0.001, mainLook));
      const branchOffset = clamp(desiredLineOffset, -branch.halfWidth * 0.3, branch.halfWidth * 0.3);
      const bp = pointAtBranchProgress(branch, targetProgress, branchOffset, 0);
      tx = bp.point.x;
      tz = bp.point.z;
    }
  }

  const desired = Math.atan2(tx - kart.x, tz - kart.z);
  const diff = normalizeAngle(desired - kart.heading);
  const steer = clamp(-diff * 2.4, -1, 1);

  const baseHeading = Math.atan2(route.tangents[kart.nearestIndex].x, route.tangents[kart.nearestIndex].z);
  let maxCurvature = 0;
  for (const baseDist of [8, 15, 24, 36]) {
    const look = baseDist + speed * 0.35;
    const idx = nextIndex(kart.nearestIndex, look);
    const t = route.tangents[idx];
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
