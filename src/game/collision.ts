import { clamp, lerp } from './math';
import {
  BUMP_GENTLE_LOSS,
  BUMP_HEADING_DEFLECT,
  BUMP_IMPACT_RANGE,
  BUMP_MAX_CORRECTION,
  BUMP_MIN_CLOSING,
  BUMP_STRONG_LOSS,
  BUMP_WOBBLE_TIME,
} from './constants';

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  heading?: number;
  speed?: number;
}

export interface CircleOverlap {
  nx: number;
  nz: number;
  penetration: number;
  dist: number;
}

export interface SweepHit {
  t: number;
  nx: number;
  nz: number;
}

export interface SegmentSweepHit extends SweepHit {
  cx: number;
  cz: number;
}

export interface KartPairBody {
  id: number;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  heading: number;
  speed: number;
  radius: number;
}

export interface KartPairResolution {
  aId: number;
  bId: number;
  nx: number;
  nz: number;
  penetration: number;
  closingSpeed: number;
  impact: number;
  speedLoss: number;
  correction: number;
  swept: boolean;
  x: number;
  z: number;
  headingDeltaA: number;
  headingDeltaB: number;
  wobbleTime: number;
}

export interface ResolveKartPairOptions {
  allowImpulse: boolean;
  maxCorrection?: number;
}

function fallbackNormal(a: CircleCollider): { nx: number; nz: number } {
  const h = a.heading ?? 0;
  let nx = Math.sin(h);
  let nz = Math.cos(h);
  if (!Number.isFinite(nx) || !Number.isFinite(nz) || (nx === 0 && nz === 0)) {
    nx = 1;
    nz = 0;
  }
  return { nx, nz };
}

export function circleOverlap(a: CircleCollider, b: CircleCollider): CircleOverlap | null {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return null;
  if (distSq < 1e-8) {
    const fb = fallbackNormal(a);
    return { nx: fb.nx, nz: fb.nz, penetration: minDist, dist: 0 };
  }
  const dist = Math.sqrt(distSq);
  return { nx: dx / dist, nz: dz / dist, penetration: minDist - dist, dist };
}

export function velocityOf(c: CircleCollider): { x: number; z: number } {
  const speed = c.speed ?? 0;
  const h = c.heading ?? 0;
  return { x: Math.sin(h) * speed, z: Math.cos(h) * speed };
}

/** Positive when the two karts are moving toward each other along n (n points from a to b). */
export function closingSpeed(a: CircleCollider, b: CircleCollider, nx: number, nz: number): number {
  const va = velocityOf(a);
  const vb = velocityOf(b);
  return (va.x - vb.x) * nx + (va.z - vb.z) * nz;
}

export function impactMagnitude(
  closing: number,
  minClosing = BUMP_MIN_CLOSING,
  range = BUMP_IMPACT_RANGE,
): number {
  if (!Number.isFinite(closing) || closing <= minClosing) return 0;
  return clamp((closing - minClosing) / Math.max(1e-6, range), 0, 1);
}

export function bumpSpeedLoss(impact: number): number {
  const i = clamp(impact, 0, 1);
  return lerp(BUMP_GENTLE_LOSS, BUMP_STRONG_LOSS, i * i);
}

export function sweepCircleAgainstCircle(
  ax0: number,
  az0: number,
  ax1: number,
  az1: number,
  bx0: number,
  bz0: number,
  bx1: number,
  bz1: number,
  minDist: number,
): SweepHit | null {
  const rx = bx0 - ax0;
  const rz = bz0 - az0;
  const dx = bx1 - ax1 - (bx0 - ax0);
  const dz = bz1 - az1 - (bz0 - az0);
  const c = rx * rx + rz * rz - minDist * minDist;
  if (c <= 0) {
    const d = Math.hypot(rx, rz);
    if (d < 1e-6) return { t: 0, nx: 1, nz: 0 };
    return { t: 0, nx: rx / d, nz: rz / d };
  }
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return null;
  const b = 2 * (rx * dx + rz * dz);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const t1 = (-b - root) / (2 * a);
  const t2 = (-b + root) / (2 * a);
  const t = t1 >= 0 && t1 <= 1 ? t1 : t2 >= 0 && t2 <= 1 ? t2 : -1;
  if (t < 0) return null;
  const cx = rx + dx * t;
  const cz = rz + dz * t;
  const d = Math.hypot(cx, cz);
  if (d < 1e-6) {
    const dn = Math.hypot(dx, dz) || 1;
    return { t, nx: -dx / dn, nz: -dz / dn };
  }
  return { t, nx: cx / d, nz: cz / d };
}

function closestPointOnSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { x: number; z: number; distSq: number } {
  const ex = bx - ax;
  const ez = bz - az;
  const len2 = ex * ex + ez * ez;
  let t = 0;
  if (len2 > 1e-12) {
    t = clamp(((px - ax) * ex + (pz - az) * ez) / len2, 0, 1);
  }
  const x = ax + ex * t;
  const z = az + ez * t;
  const dx = px - x;
  const dz = pz - z;
  return { x, z, distSq: dx * dx + dz * dz };
}

export function sweepCircleAgainstSegment(
  px0: number,
  pz0: number,
  px1: number,
  pz1: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  radius: number,
): SegmentSweepHit | null {
  const radiusSq = radius * radius;
  const candidates: number[] = [];
  const startCp = closestPointOnSegment(px0, pz0, ax, az, bx, bz);
  if (startCp.distSq <= radiusSq) candidates.push(0);
  const endA = sweepCircleAgainstCircle(px0, pz0, px1, pz1, ax, az, ax, az, radius);
  if (endA) candidates.push(endA.t);
  const endB = sweepCircleAgainstCircle(px0, pz0, px1, pz1, bx, bz, bx, bz, radius);
  if (endB) candidates.push(endB.t);

  const sx = bx - ax;
  const sz = bz - az;
  const segLen = Math.hypot(sx, sz);
  if (segLen > 1e-9) {
    const lnx = -sz / segLen;
    const lnz = sx / segLen;
    const c0 = (px0 - ax) * lnx + (pz0 - az) * lnz;
    const c1 = (px1 - px0) * lnx + (pz1 - pz0) * lnz;
    if (Math.abs(c1) > 1e-9) {
      for (const target of [radius, -radius]) {
        const t = (target - c0) / c1;
        if (t < 0 || t > 1) continue;
        const x = px0 + (px1 - px0) * t;
        const z = pz0 + (pz1 - pz0) * t;
        const proj = ((x - ax) * sx + (z - az) * sz) / (segLen * segLen);
        if (proj < 0 || proj > 1) continue;
        const cp = closestPointOnSegment(x, z, ax, az, bx, bz);
        if (cp.distSq <= radiusSq + 1e-6) candidates.push(t);
      }
    }
  }

  candidates.sort((u, v) => u - v);
  for (const t of candidates) {
    if (t < 0 || t > 1) continue;
    const x = px0 + (px1 - px0) * t;
    const z = pz0 + (pz1 - pz0) * t;
    const cp = closestPointOnSegment(x, z, ax, az, bx, bz);
    if (cp.distSq > radiusSq + 1e-6) continue;
    const dx = x - cp.x;
    const dz = z - cp.z;
    const d = Math.hypot(dx, dz);
    let nx: number;
    let nz: number;
    if (d > 1e-6) {
      nx = dx / d;
      nz = dz / d;
    } else if (segLen > 1e-9) {
      nx = -sz / segLen;
      nz = sx / segLen;
    } else {
      nx = 1;
      nz = 0;
    }
    return { t, nx, nz, cx: cp.x, cz: cp.z };
  }
  return null;
}

export function resolveKartPair(
  a: KartPairBody,
  b: KartPairBody,
  options: ResolveKartPairOptions,
): KartPairResolution | null {
  const overlap = circleOverlap(a, b);
  let nx: number;
  let nz: number;
  let penetration = 0;
  let swept = false;
  let contactX: number;
  let contactZ: number;
  let closing: number;

  if (overlap) {
    nx = overlap.nx;
    nz = overlap.nz;
    penetration = overlap.penetration;
    closing = closingSpeed(a, b, nx, nz);
    contactX = b.x - nx * b.radius;
    contactZ = b.z - nz * b.radius;
  } else {
    const hit = sweepCircleAgainstCircle(
      a.prevX, a.prevZ, a.x, a.z,
      b.prevX, b.prevZ, b.x, b.z,
      a.radius + b.radius,
    );
    if (!hit) return null;
    nx = hit.nx;
    nz = hit.nz;
    closing = closingSpeed(a, b, nx, nz);
    if (closing <= 0) return null;
    swept = true;
    contactX = a.x + nx * a.radius;
    contactZ = a.z + nz * a.radius;
  }

  const impact = options.allowImpulse ? impactMagnitude(closing) : 0;
  const speedLoss = impact > 0 ? bumpSpeedLoss(impact) : 0;
  const maxCorrection = options.maxCorrection ?? BUMP_MAX_CORRECTION;
  const correction = overlap ? Math.min(penetration * 0.52 + 0.01, maxCorrection) : 0;

  let headingDeltaA = 0;
  let headingDeltaB = 0;
  let wobbleTime = 0;
  if (impact > 0) {
    const rightAx = -Math.cos(a.heading);
    const rightAz = Math.sin(a.heading);
    const sideA = nx * rightAx + nz * rightAz;
    const rightBx = -Math.cos(b.heading);
    const rightBz = Math.sin(b.heading);
    const sideB = -nx * rightBx - nz * rightBz;
    if (Math.abs(sideA) > 0.05) headingDeltaA = Math.sign(sideA) * impact * BUMP_HEADING_DEFLECT;
    if (Math.abs(sideB) > 0.05) headingDeltaB = Math.sign(sideB) * impact * BUMP_HEADING_DEFLECT * 0.9;
    wobbleTime = impact * BUMP_WOBBLE_TIME;
  }

  return {
    aId: a.id,
    bId: b.id,
    nx,
    nz,
    penetration,
    closingSpeed: closing,
    impact,
    speedLoss,
    correction,
    swept,
    x: contactX,
    z: contactZ,
    headingDeltaA,
    headingDeltaB,
    wobbleTime,
  };
}

export function pairKey(aId: number, bId: number): string {
  return aId < bId ? aId + ':' + bId : bId + ':' + aId;
}
