import type { RaceKart, RaceState } from './race';
import type { KartInput } from './physics';
import { clamp, normalizeAngle } from './math';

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

  const lookaheadDist = 11 + speed * 0.75;
  const lookIndex = (kart.nearestIndex + Math.round(lookaheadDist / spacing)) % count;
  const p = samples.points[lookIndex];
  const n = samples.normals[lookIndex];
  const offset = clamp(kart.aiLineOffset, -samples.halfWidth * 0.55, samples.halfWidth * 0.55);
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
  const targetSpeed = Math.max(8, Math.min(kart.stats.maxSpeed, safeSpeed * 0.92 * cornerFactor));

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
    const gain = kart.raceDistance - kart.aiStuckProgress;
    if (gain < 2.0 && !kart.finished) respawn = true;
    kart.aiStuckTimer = 0;
    kart.aiStuckProgress = kart.raceDistance;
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
