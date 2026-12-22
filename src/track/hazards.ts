import type { HazardDef, TrackSamples, Vec2 } from '../game/types';
import { pointAtProgress } from './centerline';

export const DEFAULT_HAZARD_RADIUS = 1.5;

/** Lateral center of a hazard at a point in race time. */
export function hazardLateralAt(hazard: HazardDef, time: number): number {
  const phase = hazard.phase ?? 0;
  return (hazard.lateral ?? 0) + Math.sin((time / hazard.period + phase) * Math.PI * 2) * hazard.amplitude;
}

export interface HazardPoint {
  point: Vec2;
  tangent: Vec2;
  lateral: number;
  radius: number;
}

/** World-space position of a hazard at a point in race time. */
export function hazardPointAt(samples: TrackSamples, hazard: HazardDef, time: number): HazardPoint {
  const lateral = hazardLateralAt(hazard, time);
  const tp = pointAtProgress(samples, hazard.progress, lateral);
  return {
    point: tp.point,
    tangent: tp.tangent,
    lateral,
    radius: hazard.radius ?? DEFAULT_HAZARD_RADIUS,
  };
}
