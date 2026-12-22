import type { NearestInfo, TrackSamples, Vec2 } from '../game/types';
import { clamp, wrap01 } from '../game/math';

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  const z = 0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
  return { x, z };
}

export function buildCenterline(points: Vec2[], width: number, resolution = 480): TrackSamples {
  const n = points.length;
  const densePer = 32;
  const dense: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < densePer; j++) {
      dense.push(catmullRom(p0, p1, p2, p3, j / densePer));
    }
  }
  const m = dense.length;
  const cum = new Array<number>(m + 1);
  cum[0] = 0;
  for (let i = 0; i < m; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.z - a.z);
  }
  const total = cum[m];
  const count = resolution;
  const out: Vec2[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k * total) / count;
    while (seg < m - 1 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen > 1e-9 ? (target - cum[seg]) / segLen : 0;
    const a = dense[seg];
    const b = dense[(seg + 1) % m];
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }

  const tangents: Vec2[] = [];
  const normals: Vec2[] = [];
  const s: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const prev = out[(i - 1 + count) % count];
    const next = out[(i + 1) % count];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    tangents.push({ x: tx, z: tz });
    normals.push({ x: -tz, z: tx });
    s.push((i * total) / count);
    const p = out[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  return {
    points: out,
    tangents,
    normals,
    s,
    length: total,
    width,
    halfWidth: width / 2,
    count,
    spacing: total / count,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

export interface TrackPoint {
  point: Vec2;
  tangent: Vec2;
  normal: Vec2;
  index: number;
  s: number;
}

export function pointAtProgress(samples: TrackSamples, progress: number, lateral = 0): TrackPoint {
  const p = wrap01(progress) * samples.count;
  const base = Math.floor(p);
  const f = p - base;
  const i = base % samples.count;
  const j = (i + 1) % samples.count;
  const a = samples.points[i];
  const b = samples.points[j];
  let tx = samples.tangents[i].x + (samples.tangents[j].x - samples.tangents[i].x) * f;
  let tz = samples.tangents[i].z + (samples.tangents[j].z - samples.tangents[i].z) * f;
  const tlen = Math.hypot(tx, tz) || 1;
  tx /= tlen;
  tz /= tlen;
  const nx = -tz;
  const nz = tx;
  return {
    point: {
      x: a.x + (b.x - a.x) * f + nx * lateral,
      z: a.z + (b.z - a.z) * f + nz * lateral,
    },
    tangent: { x: tx, z: tz },
    normal: { x: nx, z: nz },
    index: i,
    s: wrap01(progress) * samples.length,
  };
}

export function nearestOnTrack(samples: TrackSamples, x: number, z: number, hint = -1, windowSize = 60): NearestInfo {
  const count = samples.count;
  let bestIndex = 0;
  let bestD2 = Infinity;

  const scan = (from: number, to: number, wrap: boolean) => {
    for (let k = from; k < to; k++) {
      const i = wrap ? ((k % count) + count) % count : k;
      const p = samples.points[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIndex = i;
      }
    }
  };

  if (hint >= 0) {
    scan(hint - windowSize, hint + windowSize + 1, true);
    if (bestD2 > samples.halfWidth * samples.halfWidth * 36) {
      bestD2 = Infinity;
      scan(0, count, false);
    }
  } else {
    scan(0, count, false);
  }

  let bestS = samples.s[bestIndex];
  let bestPx = samples.points[bestIndex].x;
  let bestPz = samples.points[bestIndex].z;
  let bestTx = samples.tangents[bestIndex].x;
  let bestTz = samples.tangents[bestIndex].z;
  let bestSegD2 = bestD2;

  for (const segStart of [bestIndex - 1, bestIndex]) {
    const i = ((segStart % count) + count) % count;
    const j = (i + 1) % count;
    const a = samples.points[i];
    const b = samples.points[j];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const len2 = ex * ex + ez * ez;
    if (len2 < 1e-9) continue;
    const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / len2, 0, 1);
    const px = a.x + ex * t;
    const pz = a.z + ez * t;
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 <= bestSegD2 + 1e-6) {
      bestSegD2 = d2;
      bestPx = px;
      bestPz = pz;
      const segLen = Math.sqrt(len2);
      bestTx = ex / segLen;
      bestTz = ez / segLen;
      bestS = samples.s[i] + segLen * t;
      if (bestS >= samples.length) bestS -= samples.length;
    }
  }

  const nx = -bestTz;
  const nz = bestTx;
  const lateral = (x - bestPx) * nx + (z - bestPz) * nz;
  const progress = wrap01(bestS / samples.length);
  const index = ((Math.round(progress * count) % count) + count) % count;
  return {
    index,
    s: bestS,
    progress,
    lateral,
    distance: Math.sqrt(Math.max(0, bestSegD2)),
    tangent: { x: bestTx, z: bestTz },
    normal: { x: nx, z: nz },
  };
}
