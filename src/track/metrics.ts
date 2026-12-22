import type { TrackDefinition, TrackSamples, Vec2 } from '../game/types';
import { buildCenterline } from './centerline';
import { normalizeAngle } from '../game/math';

export interface CornerInfo {
  progress: number;
  radius: number;
  direction: 'left' | 'right';
  /** Signed peak curvature magnitude (1/radius). */
  curvature: number;
}

export interface PassingZone {
  start: number;
  end: number;
  length: number;
}

export interface TrackAnalysis {
  length: number;
  width: number;
  minRadius: number;
  maxCurvature: number;
  corners: CornerInfo[];
  majorCornerCount: number;
  fullThrottleRatio: number;
  straightLength: number;
  passingZones: PassingZone[];
  passingZoneCount: number;
  checkpointSpacing: { min: number; avg: number; max: number };
  minLaneSeparation: number;
  placements: {
    itemBoxesOutside: number;
    boostPadsOutside: number;
    hazardsOutside: number;
    overlappingPickups: number;
    boostPadsBeforeSharpCorner: number;
  };
  issues: string[];
}

function lateralLimit(track: TrackDefinition, kind: 'item' | 'boost' | 'hazard'): number {
  const half = track.width / 2;
  if (kind === 'item') return half - 1.4;
  if (kind === 'boost') return half - 1.9;
  return half;
}

/** Shared resolution rule so metrics match the live race samples. */
export function sampleCountFor(track: TrackDefinition): number {
  return track.checkpoints >= 12 ? 560 : 480;
}

export function analyzeSamples(track: TrackDefinition, samples: TrackSamples): TrackAnalysis {
  const count = samples.count;
  const spacing = samples.spacing;
  const smoothWindow = Math.max(1, Math.round(8 / spacing));
  const straightRadius = 55;
  const cornerRadius = 52;
  const minPassingLength = 26;

  // Raw signed turn rate per sample.
  const signedRate: number[] = new Array(count);
  const rawRate: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = samples.tangents[i];
    const b = samples.tangents[(i + 1) % count];
    const cross = a.x * b.z - a.z * b.x;
    const dot = a.x * b.x + a.z * b.z;
    const dAngle = Math.atan2(cross, dot);
    signedRate[i] = dAngle / spacing;
    rawRate[i] = Math.abs(dAngle) / spacing;
  }

  // Smoothed signed curvature so one noisy sample does not create a false corner.
  const smoothed: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    let acc = 0;
    for (let k = -smoothWindow; k <= smoothWindow; k++) {
      acc += signedRate[(i + k + count) % count];
    }
    smoothed[i] = acc / (smoothWindow * 2 + 1);
  }

  let minRadius = Infinity;
  let minRadiusAt = 0;
  for (let i = 0; i < count; i++) {
    const curv = Math.abs(smoothed[i]);
    if (curv > 1e-6) {
      const r = 1 / curv;
      if (r < minRadius) {
        minRadius = r;
        minRadiusAt = i;
      }
    }
  }
  let rawMinRadius = Infinity;
  for (let i = 0; i < count; i++) {
    if (rawRate[i] > 1e-6) rawMinRadius = Math.min(rawMinRadius, 1 / rawRate[i]);
  }

  // Corners: local peaks of smoothed curvature, thinned so one corner is not counted
  // several times along a slightly uneven arc.
  const peakWindow = Math.max(1, Math.round(14 / spacing));
  const candidates: { index: number; curvature: number; direction: 'left' | 'right' }[] = [];
  for (let i = 0; i < count; i++) {
    const curv = Math.abs(smoothed[i]);
    if (curv < 1 / cornerRadius) continue;
    let isPeak = true;
    for (let k = -peakWindow; k <= peakWindow; k++) {
      const j = (i + k + count) % count;
      const other = Math.abs(smoothed[j]);
      if (other > curv + 1e-6 || (Math.abs(other - curv) < 1e-6 && k < 0)) {
        isPeak = false;
        break;
      }
    }
    if (isPeak) {
      candidates.push({ index: i, curvature: curv, direction: smoothed[i] < 0 ? 'left' : 'right' });
    }
  }
  candidates.sort((a, b) => b.curvature - a.curvature);
  const mergeMeters = 38;
  const kept: { index: number; curvature: number; direction: 'left' | 'right' }[] = [];
  for (const c of candidates) {
    const tooClose = kept.some((k) => {
      const d = Math.abs(c.index - k.index) * spacing;
      const wrapped = Math.min(d, samples.length - d);
      return wrapped < mergeMeters;
    });
    if (!tooClose) kept.push(c);
  }
  kept.sort((a, b) => a.index - b.index);
  const corners: CornerInfo[] = kept.map((c) => ({
    progress: c.index / count,
    radius: 1 / c.curvature,
    direction: c.direction,
    curvature: c.curvature,
  }));

  let straightSamples = 0;
  const passingZones: PassingZone[] = [];
  let runStart = -1;
  for (let i = 0; i <= count; i++) {
    const radius = i < count ? 1 / Math.max(Math.abs(smoothed[i % count]), 1e-9) : 0;
    const isStraight = i < count && radius >= straightRadius;
    if (isStraight) {
      straightSamples++;
      if (runStart < 0) runStart = i;
    } else if (runStart >= 0) {
      const len = (i - runStart) * spacing;
      if (len >= minPassingLength) {
        passingZones.push({ start: runStart / count, end: (i % count) / count, length: len });
      }
      runStart = -1;
    }
  }

  // Minimum distance between track sections at least 1/6 lap apart.
  let minLaneSeparation = Infinity;
  const skip = Math.floor(count / 6);
  for (let i = 0; i < count; i++) {
    for (let j = i + skip; j < count; j++) {
      if (count - (j - i) < skip) break;
      const a = samples.points[i];
      const b = samples.points[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < minLaneSeparation) minLaneSeparation = d;
    }
  }

  const checkpointCount = track.checkpoints;
  const cpSpacing = checkpointCount > 0 ? samples.length / checkpointCount : samples.length;

  let itemOutside = 0;
  let boostOutside = 0;
  let hazardOutside = 0;
  let overlappingPickups = 0;
  let boostBeforeSharp = 0;
  const half = samples.halfWidth;
  for (const b of track.itemBoxes) {
    if (Math.abs(b.lateral) > lateralLimit(track, 'item')) itemOutside++;
  }
  for (const p of track.boostPads) {
    if (Math.abs(p.lateral) > lateralLimit(track, 'boost')) boostOutside++;
    // A boost immediately before a sharp corner launches karts into an unreadable turn.
    for (const corner of corners) {
      if (corner.radius < 24) {
        const d = ((corner.progress - p.progress + 1) % 1) * samples.length;
        if (d > 0 && d < 18) boostBeforeSharp++;
      }
    }
  }
  for (const h of track.hazards ?? []) {
    const r = h.radius ?? 1.5;
    if (Math.abs(h.lateral ?? 0) + h.amplitude + r > half) hazardOutside++;
  }
  for (const b of track.itemBoxes) {
    for (const p of track.boostPads) {
      const dp = Math.abs((((b.progress - p.progress + 0.5) % 1) + 1) % 1 - 0.5) * samples.length;
      const dl = Math.abs(b.lateral - p.lateral);
      if (dp < 4 && dl < 3) overlappingPickups++;
    }
  }

  const issues: string[] = [];
  if (rawMinRadius <= 7) issues.push('raw corner radius <= 7 at ' + (minRadiusAt / count).toFixed(2));
  if (minLaneSeparation <= track.width * 1.3) issues.push('track sections nearly overlap (' + minLaneSeparation.toFixed(1) + 'm)');
  if (itemOutside > 0) issues.push(itemOutside + ' item box(es) outside the road');
  if (boostOutside > 0) issues.push(boostOutside + ' boost pad(s) outside the road');
  if (hazardOutside > 0) issues.push(hazardOutside + ' hazard(s) leave the road');
  if (overlappingPickups > 0) issues.push(overlappingPickups + ' item/boost overlap(s)');
  if (boostBeforeSharp > 0) issues.push(boostBeforeSharp + ' boost pad(s) immediately before a sharp corner');
  if (cpSpacing < 25) issues.push('checkpoint spacing below 25m');
  if (passingZones.length < 2) issues.push('fewer than two passing zones');

  const fullThrottleRatio = straightSamples / count;

  return {
    length: samples.length,
    width: track.width,
    minRadius,
    maxCurvature: 1 / minRadius,
    corners,
    majorCornerCount: corners.length,
    fullThrottleRatio,
    straightLength: straightSamples * spacing,
    passingZones,
    passingZoneCount: passingZones.length,
    checkpointSpacing: {
      min: cpSpacing,
      avg: cpSpacing,
      max: cpSpacing,
    },
    minLaneSeparation,
    placements: {
      itemBoxesOutside: itemOutside,
      boostPadsOutside: boostOutside,
      hazardsOutside: hazardOutside,
      overlappingPickups,
      boostPadsBeforeSharpCorner: boostBeforeSharp,
    },
    issues,
  };
}

export function analyzeTrack(track: TrackDefinition): TrackAnalysis {
  const samples = buildCenterline(track.points, track.width, sampleCountFor(track));
  return analyzeSamples(track, samples);
}
