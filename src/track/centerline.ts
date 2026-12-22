import type {
  BankKey,
  BranchSamples,
  ElevationKey,
  NearestInfo,
  OffsetKey,
  TrackBranchDef,
  TrackDefinition,
  TrackPoint,
  TrackSamples,
  TrackSectionDef,
  TrackSectionRuntime,
  Vec3,
} from '../game/types';
import { clamp, wrap01 } from '../game/math';

function catmullRom(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth cyclic interpolation of a keyed profile (progress 0..1). */
function profileAt(keys: { progress: number; value: number }[] | undefined, progress: number): number {
  if (!keys || keys.length === 0) return 0;
  if (keys.length === 1) return keys[0].value;
  const sorted = keys.slice().sort((a, b) => a.progress - b.progress);
  const u = wrap01(progress);
  let a = sorted[sorted.length - 1];
  let b = sorted[0];
  let span = b.progress + 1 - a.progress;
  let t = (u + 1 - a.progress) / span;
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const nxt = sorted[(i + 1) % sorted.length];
    const end = nxt.progress + (i === sorted.length - 1 ? 1 : 0);
    if (u >= cur.progress && u <= end) {
      a = cur;
      b = nxt;
      span = Math.max(1e-6, end - cur.progress);
      t = (u - cur.progress) / span;
      break;
    }
  }
  const s = t * t * (3 - 2 * t);
  return a.value + (b.value - a.value) * s;
}

function elevationAt(keys: ElevationKey[] | undefined, progress: number): number {
  if (!keys) return 0;
  return profileAt(keys.map((k) => ({ progress: k.progress, value: k.height })), progress);
}

function bankAt(keys: BankKey[] | undefined, progress: number): number {
  if (!keys) return 0;
  return profileAt(keys.map((k) => ({ progress: k.progress, value: k.angle })), progress);
}

/** Smooth clamped interpolation for branch offset profiles (t 0..1). */
function offsetAt(keys: OffsetKey[] | undefined, t: number): number {
  if (!keys || keys.length === 0) return 0;
  const sorted = keys.slice().sort((a, b) => a.t - b.t);
  const u = clamp(t, 0, 1);
  if (u <= sorted[0].t) return sorted[0].value;
  if (u >= sorted[sorted.length - 1].t) return sorted[sorted.length - 1].value;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (u >= a.t && u <= b.t) {
      const k = (u - a.t) / Math.max(1e-6, b.t - a.t);
      const s = k * k * (3 - 2 * k);
      return a.value + (b.value - a.value) * s;
    }
  }
  return sorted[sorted.length - 1].value;
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Rotate v around unit axis k by angle (Rodrigues). */
function rotateAround(v: Vec3, k: Vec3, angle: number): Vec3 {
  if (Math.abs(angle) < 1e-9) return v;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kv = cross3(k, v);
  const kd = dot3(k, v) * (1 - c);
  return { x: v.x * c + kv.x * s + k.x * kd, y: v.y * c + kv.y * s + k.y * kd, z: v.z * c + kv.z * s + k.z * kd };
}

export interface CenterlineOptions {
  elevation?: ElevationKey[];
  banking?: BankKey[];
  sections?: TrackSectionDef[];
  mode?: 'ground' | 'space';
}

/** Shared resolution rule so metrics and live race samples match. */
export function trackResolution(track: TrackDefinition): number {
  return track.checkpoints >= 12 ? 560 : 480;
}

export function buildCenterline(
  points: TrackPoint[],
  width: number,
  resolution = 480,
  opts: CenterlineOptions = {},
): TrackSamples {
  const n = points.length;
  const densePer = 32;
  const dense: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < densePer; j++) {
      const t = j / densePer;
      dense.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        y: catmullRom(p0.y ?? 0, p1.y ?? 0, p2.y ?? 0, p3.y ?? 0, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      });
    }
  }
  const m = dense.length;
  const cum = new Array<number>(m + 1);
  cum[0] = 0;
  for (let i = 0; i < m; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const total = cum[m];
  const count = resolution;
  const xz: Vec3[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k * total) / count;
    while (seg < m - 1 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg];
    const t = segLen > 1e-9 ? (target - cum[seg]) / segLen : 0;
    const a = dense[seg];
    const b = dense[(seg + 1) % m];
    xz.push({
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
    });
  }

  // Apply the keyed elevation profile, then rebuild arc length in 3D so samples stay uniform.
  const out: Vec3[] = xz.map((p, i) => ({
    x: p.x,
    y: p.y + elevationAt(opts.elevation, i / count),
    z: p.z,
  }));
  const s: number[] = new Array(count);
  let total3d = 0;
  for (let i = 0; i < count; i++) {
    s[i] = total3d;
    const a = out[i];
    const b = out[(i + 1) % count];
    total3d += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const spacing = total3d / count;

  const tangents: Vec3[] = [];
  const normals: Vec3[] = [];
  const ups: Vec3[] = [];
  const banking: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let prevBinormal: Vec3 = { x: -1, y: 0, z: 0 };
  for (let i = 0; i < count; i++) {
    const prev = out[(i - 1 + count) % count];
    const next = out[(i + 1) % count];
    const tangent = normalize3({ x: next.x - prev.x, y: next.y - prev.y, z: next.z - prev.z });
    const worldUp: Vec3 = { x: 0, y: 1, z: 0 };
    let binormal = cross3(tangent, worldUp);
    if (Math.hypot(binormal.x, binormal.y, binormal.z) < 1e-4) binormal = prevBinormal;
    binormal = normalize3(binormal);
    let up = normalize3(cross3(binormal, tangent));
    const bank = bankAt(opts.banking, i / count);
    if (Math.abs(bank) > 1e-6) {
      binormal = normalize3(rotateAround(binormal, tangent, bank));
      up = normalize3(rotateAround(up, tangent, bank));
    }
    prevBinormal = binormal;
    tangents.push(tangent);
    normals.push(binormal);
    ups.push(up);
    banking.push(bank);
    const p = out[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const sectionDefs: TrackSectionDef[] = opts.sections && opts.sections.length > 0
    ? opts.sections
    : [{ id: 'main', start: 0, end: 1, layer: 'single', sector: 0 }];
  const ordered = sectionDefs.slice().sort((a, b) => a.start - b.start);
  const sections: TrackSectionRuntime[] = ordered.map((def, i) => {
    const start = wrap01(def.start);
    const end = def.end <= def.start ? def.end + 1 : def.end;
    const startIndex = Math.round(wrap01(def.start) * count) % count;
    const endIndex = Math.round(wrap01(def.end) * count) % count;
    const nxt = ordered[(i + 1) % ordered.length];
    const prv = ordered[(i - 1 + ordered.length) % ordered.length];
    return {
      id: def.id,
      start: def.start,
      end: def.end,
      startIndex,
      endIndex,
      layer: def.layer ?? 'lower',
      sector: def.sector ?? i,
      next: def.next ?? (ordered.length > 1 ? [nxt.id] : [def.id]),
      previous: def.previous ?? (ordered.length > 1 ? [prv.id] : [def.id]),
    };
  });
  const sectionIds: string[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const p = i / count;
    let found = ordered[0];
    for (const def of ordered) {
      const start = def.start;
      const end = def.end <= def.start ? def.end + 1 : def.end;
      const pp = p < start ? p + 1 : p;
      if (pp >= start && pp < end) {
        found = def;
        break;
      }
    }
    sectionIds[i] = found.id;
  }

  return {
    points: out,
    tangents,
    normals,
    ups,
    banking,
    sectionIds,
    sections,
    s,
    length: total3d,
    width,
    halfWidth: width / 2,
    count,
    spacing,
    mode: opts.mode ?? 'ground',
    closed: true,
    bounds: { minX, maxX, minZ, maxZ, minY, maxY },
  };
}

/** Samples an open branch route offset from the main centerline between two progress anchors. */
export function buildBranchSamples(main: TrackSamples, def: TrackBranchDef): BranchSamples {
  const A = def.startProgress;
  const B = def.endProgress;
  const n = Math.max(12, Math.round(Math.abs(B - A) * main.count * 1.5)) + 1;
  const progressByIndex: number[] = [];
  const raw: Vec3[] = [];
  const bankValues: number[] = [];
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1);
    const p = A + (B - A) * f;
    const base = pointAtProgress(main, p, 0, 0);
    const lateral = offsetAt(def.lateral, f);
    const lift = offsetAt(def.lift, f);
    raw.push({
      x: base.point.x + base.normal.x * lateral + base.up.x * lift,
      y: base.point.y + base.normal.y * lateral + base.up.y * lift,
      z: base.point.z + base.normal.z * lateral + base.up.z * lift,
    });
    progressByIndex.push(wrap01(p));
    bankValues.push(main.banking[base.index]);
  }
  const count = n;
  const points = raw;
  const tangents: Vec3[] = [];
  const normals: Vec3[] = [];
  const ups: Vec3[] = [];
  let prevBinormal: Vec3 = { x: -1, y: 0, z: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(count - 1, i + 1)];
    const tangent = normalize3({ x: next.x - prev.x, y: next.y - prev.y, z: next.z - prev.z });
    let binormal = cross3(tangent, { x: 0, y: 1, z: 0 });
    if (Math.hypot(binormal.x, binormal.y, binormal.z) < 1e-4) binormal = prevBinormal;
    binormal = normalize3(binormal);
    let up = normalize3(cross3(binormal, tangent));
    const bank = bankValues[i];
    if (Math.abs(bank) > 1e-6) {
      binormal = normalize3(rotateAround(binormal, tangent, bank));
      up = normalize3(rotateAround(up, tangent, bank));
    }
    prevBinormal = binormal;
    tangents.push(tangent);
    normals.push(binormal);
    ups.push(up);
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const s: number[] = new Array(count);
  let total = 0;
  for (let i = 0; i < count; i++) {
    s[i] = total;
    if (i < count - 1) {
      const a = points[i];
      const b = points[i + 1];
      total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
  }
  const spacing = count > 1 ? total / (count - 1) : 0;
  const sectionId = def.id;
  const section: TrackSectionRuntime = {
    id: def.id,
    start: A,
    end: B,
    startIndex: 0,
    endIndex: count - 1,
    layer: def.layer ?? 'upper',
    sector: def.sector ?? 0,
    next: [],
    previous: [],
  };
  return {
    points,
    tangents,
    normals,
    ups,
    banking: bankValues,
    sectionIds: new Array(count).fill(sectionId),
    sections: [section],
    s,
    length: total,
    width: def.width,
    halfWidth: def.width / 2,
    count,
    spacing,
    mode: main.mode,
    closed: false,
    progressByIndex,
    bounds: { minX, maxX, minZ, maxZ, minY, maxY },
    id: def.id,
    startProgress: A,
    endProgress: B,
  };
}

export function buildTrackSamples(track: TrackDefinition, resolution = trackResolution(track)): TrackSamples {
  const main = buildCenterline(track.points, track.width, resolution, {
    elevation: track.elevation,
    banking: track.banking,
    sections: track.sections,
    mode: track.mode,
  });
  const branches = (track.branches ?? []).map((def) => buildBranchSamples(main, def));
  if (branches.length > 0) main.branches = branches;
  return main;
}

export interface TrackPoint3D {
  point: Vec3;
  tangent: Vec3;
  normal: Vec3;
  up: Vec3;
  index: number;
  s: number;
  progress: number;
  sectionId: string;
}

/** Interpolated route frame at normalized progress; lateral/height follow the local banked frame. */
export function pointAtProgress(samples: TrackSamples, progress: number, lateral = 0, height = 0): TrackPoint3D {
  const u = samples.closed ? wrap01(progress) : clamp(progress, 0, 1);
  let i: number;
  let j: number;
  let f: number;
  if (samples.closed) {
    const p = u * samples.count;
    const base = Math.floor(p);
    f = p - base;
    i = base % samples.count;
    j = (i + 1) % samples.count;
  } else {
    const p = u * (samples.count - 1);
    const base = Math.min(samples.count - 1, Math.floor(p));
    i = base;
    j = Math.min(samples.count - 1, base + 1);
    f = base === samples.count - 1 ? 0 : p - base;
  }
  const a = samples.points[i];
  const b = samples.points[j];
  const cx = lerp(a.x, b.x, f);
  const cy = lerp(a.y, b.y, f);
  const cz = lerp(a.z, b.z, f);
  const ta = samples.tangents[i];
  const tb = samples.tangents[j];
  const tangent = normalize3({ x: lerp(ta.x, tb.x, f), y: lerp(ta.y, tb.y, f), z: lerp(ta.z, tb.z, f) });
  const na = samples.normals[i];
  const nb = samples.normals[j];
  let normal = { x: lerp(na.x, nb.x, f), y: lerp(na.y, nb.y, f), z: lerp(na.z, nb.z, f) };
  const d = dot3(normal, tangent);
  normal = normalize3({ x: normal.x - tangent.x * d, y: normal.y - tangent.y * d, z: normal.z - tangent.z * d });
  const up = normalize3(cross3(normal, tangent));
  const idx = f < 0.5 ? i : j;
  return {
    point: {
      x: cx + normal.x * lateral + up.x * height,
      y: cy + normal.y * lateral + up.y * height,
      z: cz + normal.z * lateral + up.z * height,
    },
    tangent,
    normal,
    up,
    index: idx,
    s: u * samples.length,
    progress: u,
    sectionId: samples.sectionIds[idx],
  };
}

/** Map a main-route progress value to local progress (0..1) on a branch. */
export function branchLocalProgress(branch: BranchSamples, mainProgress: number): number {
  const span = branch.endProgress - branch.startProgress;
  if (Math.abs(span) < 1e-9) return 0;
  return clamp((mainProgress - branch.startProgress) / span, 0, 1);
}

/** Interpolated branch frame for a main-route progress value. */
export function pointAtBranchProgress(
  branch: BranchSamples,
  mainProgress: number,
  lateral = 0,
  height = 0,
): TrackPoint3D {
  return pointAtProgress(branch, branchLocalProgress(branch, mainProgress), lateral, height);
}

export function getBranchSamples(samples: TrackSamples, id: string | null | undefined): BranchSamples | null {
  if (!id || !samples.branches) return null;
  return samples.branches.find((b) => b.id === id) ?? null;
}

export interface NearestQueryOptions {
  /** Height of the query position. Omit for a planar XZ lookup. */
  y?: number;
}

/**
 * Layer-aware nearest route sample. With a y value, two roads that share an XZ
 * projection stay distinct because every candidate is measured in 3D.
 */
export function nearestOnTrack(
  samples: TrackSamples,
  x: number,
  z: number,
  hint = -1,
  windowSize = 60,
  y?: number,
  preferredSection?: string,
): NearestInfo {
  const count = samples.count;
  const useY = y !== undefined;
  const qy = useY ? (y as number) : 0;
  let bestIndex = 0;
  let bestD2 = Infinity;

  const sampleD2 = (i: number): number => {
    const p = samples.points[i];
    const dx = x - p.x;
    const dz = z - p.z;
    if (useY) {
      const dy = qy - p.y;
      return dx * dx + dy * dy + dz * dz;
    }
    return dx * dx + dz * dz;
  };

  const scan = (from: number, to: number, wrap: boolean) => {
    for (let k = from; k < to; k++) {
      const i = wrap ? ((k % count) + count) % count : k;
      const d2 = sampleD2(i);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIndex = i;
      }
    }
  };

  if (hint >= 0) {
    // Without a height, restrict the window to the current section so an XZ-only
    // query cannot jump to a stacked road. With a height, 3D distance separates layers.
    const hintIndex = samples.closed ? ((hint % count) + count) % count : clamp(hint, 0, count - 1);
    const section = preferredSection ?? samples.sectionIds[hintIndex];
    const from = samples.closed ? hint - windowSize : Math.max(0, hint - windowSize);
    const to = samples.closed ? hint + windowSize + 1 : Math.min(count, hint + windowSize + 1);
    for (let k = from; k < to; k++) {
      const i = samples.closed ? ((k % count) + count) % count : k;
      if (!useY && samples.sectionIds[i] !== section) continue;
      const d2 = sampleD2(i);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIndex = i;
      }
    }
    const corridor = samples.halfWidth * samples.halfWidth * 36;
    if (bestD2 > corridor) {
      bestD2 = Infinity;
      scan(0, count, false);
    }
  } else {
    scan(0, count, false);
  }

  let bestS = samples.s[bestIndex];
  let bestPx = samples.points[bestIndex].x;
  let bestPy = samples.points[bestIndex].y;
  let bestPz = samples.points[bestIndex].z;
  let bestTx = samples.tangents[bestIndex].x;
  let bestTy = samples.tangents[bestIndex].y;
  let bestTz = samples.tangents[bestIndex].z;
  let bestNx = samples.normals[bestIndex].x;
  let bestNy = samples.normals[bestIndex].y;
  let bestNz = samples.normals[bestIndex].z;
  let bestUx = samples.ups[bestIndex].x;
  let bestUy = samples.ups[bestIndex].y;
  let bestUz = samples.ups[bestIndex].z;
  let bestSegD2 = bestD2;
  let bestIndexFinal = bestIndex;
  let bestProgress: number | null = null;

  for (const segStart of [bestIndex - 1, bestIndex]) {
    let i: number;
    let j: number;
    if (samples.closed) {
      i = ((segStart % count) + count) % count;
      j = (i + 1) % count;
    } else {
      if (segStart < 0 || segStart >= count - 1) continue;
      i = segStart;
      j = i + 1;
      if (j >= count) continue;
    }
    const a = samples.points[i];
    const b = samples.points[j];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const ez = b.z - a.z;
    const len2 = ex * ex + ey * ey + ez * ez;
    if (len2 < 1e-9) continue;
    const t = clamp(((x - a.x) * ex + (useY ? (qy - a.y) * ey : 0) + (z - a.z) * ez) / len2, 0, 1);
    const px = a.x + ex * t;
    const py = a.y + ey * t;
    const pz = a.z + ez * t;
    const dx = x - px;
    const dy = qy - py;
    const dz = z - pz;
    const d2 = useY ? dx * dx + dy * dy + dz * dz : dx * dx + dz * dz;
    if (d2 <= bestSegD2 + 1e-6) {
      bestSegD2 = d2;
      bestPx = px;
      bestPy = py;
      bestPz = pz;
      const segLen = Math.sqrt(len2);
      bestTx = ex / segLen;
      bestTy = ey / segLen;
      bestTz = ez / segLen;
      bestS = samples.s[i] + segLen * t;
      if (samples.closed && bestS >= samples.length) bestS -= samples.length;
      if (samples.progressByIndex) {
        const pa = samples.progressByIndex[i];
        const pb = samples.progressByIndex[j];
        const dp = pb - pa;
        bestProgress = samples.closed ? wrap01(pa + dp * t) : pa + dp * t;
      }
      const na = samples.normals[i];
      const nb = samples.normals[j];
      let nx = lerp(na.x, nb.x, t);
      let ny = lerp(na.y, nb.y, t);
      let nz = lerp(na.z, nb.z, t);
      const nd = nx * bestTx + ny * bestTy + nz * bestTz;
      nx -= bestTx * nd;
      ny -= bestTy * nd;
      nz -= bestTz * nd;
      const nl = Math.hypot(nx, ny, nz) || 1;
      bestNx = nx / nl;
      bestNy = ny / nl;
      bestNz = nz / nl;
      bestUx = bestNy * bestTz - bestNz * bestTy;
      bestUy = bestNz * bestTx - bestNx * bestTz;
      bestUz = bestNx * bestTy - bestNy * bestTx;
      bestIndexFinal = t < 0.5 ? i : j;
    }
  }

  const tx = bestTx;
  const ty = bestTy;
  const tz = bestTz;
  const tl = Math.hypot(tx, ty, tz) || 1;
  const tangent: Vec3 = { x: tx / tl, y: ty / tl, z: tz / tl };
  const normal: Vec3 = { x: bestNx, y: bestNy, z: bestNz };
  const up: Vec3 = { x: bestUx, y: bestUy, z: bestUz };
  const deltaX = x - bestPx;
  const deltaY = qy - bestPy;
  const deltaZ = z - bestPz;
  const lateral = deltaX * normal.x + deltaY * normal.y + deltaZ * normal.z;
  const heightError = deltaX * up.x + deltaY * up.y + deltaZ * up.z;
  const progress = samples.progressByIndex
    ? (bestProgress ?? samples.progressByIndex[bestIndexFinal])
    : wrap01(bestS / samples.length);
  const index = samples.progressByIndex
    ? bestIndexFinal
    : ((Math.round(progress * count) % count) + count) % count;
  return {
    index,
    s: bestS,
    progress,
    lateral,
    distance: Math.sqrt(Math.max(0, bestSegD2)),
    heightError,
    y: bestPy,
    point: { x: bestPx, y: bestPy, z: bestPz },
    tangent,
    normal,
    up,
    sectionId: samples.sectionIds[bestIndexFinal],
  };
}

/** Kept for older 2D callers: returns an XZ point on the route. */
export function pointAtProgress2D(samples: TrackSamples, progress: number, lateral = 0): { point: { x: number; z: number }; tangent: { x: number; z: number }; normal: { x: number; z: number } } {
  const tp = pointAtProgress(samples, progress, lateral);
  return {
    point: { x: tp.point.x, z: tp.point.z },
    tangent: { x: tp.tangent.x, z: tp.tangent.z },
    normal: { x: tp.normal.x, z: tp.normal.z },
  };
}
