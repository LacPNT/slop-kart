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
