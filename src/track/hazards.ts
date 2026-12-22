import type { HazardDef, TrackSamples, Vec3 } from '../game/types';
import { pointAtProgress } from './centerline';

export const DEFAULT_HAZARD_RADIUS = 1.5;

/** Lateral center of a hazard at a point in race time. */
export function hazardLateralAt(hazard: HazardDef, time: number): number {
  const phase = hazard.phase ?? 0;
  return (hazard.lateral ?? 0) + Math.sin((time / hazard.period + phase) * Math.PI * 2) * hazard.amplitude;
}

export interface HazardPoint {
  point: Vec3;
  tangent: Vec3;
  normal: Vec3;
  height: number;
  lateral: number;
  radius: number;
}

/** World-space position of a hazard at a point in race time (3D, bank-aware). */
export function hazardPointAt(samples: TrackSamples, hazard: HazardDef, time: number): HazardPoint {
  const lateral = hazardLateralAt(hazard, time);
  const height = hazard.height ?? 0;
  const tp = pointAtProgress(samples, hazard.progress, lateral, height);
  return {
    point: tp.point,
    tangent: tp.tangent,
    normal: tp.normal,
    height,
    lateral,
    radius: hazard.radius ?? DEFAULT_HAZARD_RADIUS,
  };
}
