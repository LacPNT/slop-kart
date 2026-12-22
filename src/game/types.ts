export interface Vec2 {
  x: number;
  z: number;
}

export type SurfaceKind = 'road' | 'offroad';
export type DifficultyKey = 'easy' | 'normal' | 'hard';
export type QualityLevel = 'low' | 'medium' | 'high';

export interface KartStats {
  id: string;
  name: string;
  blurb: string;
  maxSpeed: number;
  accel: number;
  turn: number;
  grip: number;
}

export interface TrackTheme {
  sky: number;
  fog: number;
  ground: number;
  road: number;
  curbA: number;
  curbB: number;
  accent: number;
  sun: number;
  hemisphere: number;
  scenery: 'trees' | 'cactus' | 'neon';
}

export interface PadDef {
  progress: number;
  lateral: number;
}

/** A telegraphed sweeper that crosses the road on a fixed cycle. */
export interface HazardDef {
  progress: number;
  /** Center of the lateral sweep; defaults to 0. */
  lateral?: number;
  /** Half-range of the lateral sweep in meters. */
  amplitude: number;
  /** Seconds for one full back-and-forth cycle. */
  period: number;
  /** Cycle offset in 0..1. */
  phase?: number;
  radius?: number;
}

export type LandmarkKind = 'arch' | 'windmill' | 'tower' | 'ring' | 'beacon';

export interface LandmarkDef {
  progress: number;
  lateral?: number;
  kind: LandmarkKind;
}

export interface TrackDesignMeta {
  /** One-sentence driving identity used to keep layout and tuning aligned. */
  identity: string;
  /** Ordered section rhythm, one short phrase per beat. */
  rhythm: string[];
  targetLapSeconds: number;
  passingZoneCount: number;
}

export interface TrackDefinition {
  id: string;
  name: string;
  blurb: string;
  difficulty: 'easy' | 'medium' | 'hard';
  width: number;
  laps: number;
  checkpoints: number;
  points: Vec2[];
  theme: TrackTheme;
  itemBoxes: PadDef[];
  boostPads: PadDef[];
  hazards: HazardDef[];
  landmarks: LandmarkDef[];
  design: TrackDesignMeta;
}

export interface TrackSamples {
  points: Vec2[];
  tangents: Vec2[];
  normals: Vec2[];
  s: number[];
  length: number;
  width: number;
  halfWidth: number;
  count: number;
  spacing: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface NearestInfo {
  index: number;
  s: number;
  progress: number;
  lateral: number;
  distance: number;
  tangent: Vec2;
  normal: Vec2;
}
