export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Authored track point. y is optional so planar tracks stay simple. */
export interface TrackPoint {
  x: number;
  z: number;
  y?: number;
}

export type SurfaceKind = 'road' | 'offroad';
export type DifficultyKey = 'easy' | 'normal' | 'hard';
export type QualityLevel = 'low' | 'medium' | 'high';
export type TrackMode = 'ground' | 'space';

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
  scenery: 'trees' | 'cactus' | 'neon' | 'space';
}

export interface PadDef {
  progress: number;
  lateral: number;
  /** Offset along the road's local up vector (space lanes, elevated pickups). */
  height?: number;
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
  /** Offset along the road's local up vector. */
  height?: number;
}

export type LandmarkKind = 'arch' | 'windmill' | 'tower' | 'ring' | 'beacon' | 'gate' | 'station';

export interface LandmarkDef {
  progress: number;
  lateral?: number;
  height?: number;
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

export interface ElevationKey {
  progress: number;
  height: number;
}

export interface BankKey {
  progress: number;
  angle: number;
}

/** Route-graph section. start/end are normalized progress along the route. */
export interface OffsetKey {
  t: number;
  value: number;
}

/** A separate route branch that splits from and rejoins the main centerline. */
export interface TrackBranchDef {
  id: string;
  /** Main-route progress where the branch departs. */
  startProgress: number;
  /** Main-route progress where the branch rejoins. */
  endProgress: number;
  width: number;
  /** Lateral offset from the main centerline along the branch (t 0..1). */
  lateral: OffsetKey[];
  /** Vertical offset along the local up vector along the branch (t 0..1). */
  lift: OffsetKey[];
  layer?: 'lower' | 'upper';
  sector?: number;
  itemBoxes?: PadDef[];
  boostPads?: PadDef[];
  hazards?: HazardDef[];
  landmarks?: LandmarkDef[];
}

export interface TrackSectionDef {
  id: string;
  start: number;
  end: number;
  layer?: 'lower' | 'upper' | 'single';
  sector?: number;
  next?: string[];
  previous?: string[];
}

export interface SpaceConfig {
  /** Linear drag per second (low, arcade-friendly). */
  drag: number;
  /** Route attraction acceleration inside the corridor. */
  attraction: number;
  /** Stronger attraction applied outside the corridor. */
  recoveryAttraction: number;
  /** 3D distance from the route at which the craft recovers to its last gate. */
  recoveryRadius: number;
  /** Vertical tolerance for gates. */
  gateHeight: number;
}

export interface TrackDefinition {
  id: string;
  name: string;
  blurb: string;
  difficulty: 'easy' | 'medium' | 'hard';
  width: number;
  laps: number;
  checkpoints: number;
  points: TrackPoint[];
  theme: TrackTheme;
  itemBoxes: PadDef[];
  boostPads: PadDef[];
  hazards: HazardDef[];
  landmarks: LandmarkDef[];
  design: TrackDesignMeta;
  mode?: TrackMode;
  elevation?: ElevationKey[];
  banking?: BankKey[];
  sections?: TrackSectionDef[];
  branches?: TrackBranchDef[];
  space?: SpaceConfig;
}

export interface TrackSectionRuntime {
  id: string;
  start: number;
  end: number;
  startIndex: number;
  endIndex: number;
  layer: 'lower' | 'upper' | 'single';
  sector: number;
  next: string[];
  previous: string[];
}

export interface TrackSamples {
  /** 3D centerline positions (x, y, z). Planar tracks keep y = 0. */
  points: Vec3[];
  /** Unit 3D tangents along the route. */
  tangents: Vec3[];
  /** Lateral (binormal) unit vectors across the road; includes banking. */
  normals: Vec3[];
  /** Road-local up unit vectors; includes banking. */
  ups: Vec3[];
  /** Bank angle in radians at each sample. */
  banking: number[];
  sectionIds: string[];
  sections: TrackSectionRuntime[];
  s: number[];
  length: number;
  width: number;
  halfWidth: number;
  count: number;
  spacing: number;
  mode: TrackMode;
  /** False for open branch samples. */
  closed: boolean;
  /** Explicit main-route progress per sample (used by branch samples). */
  progressByIndex?: number[];
  /** Branch routes attached to the main route. */
  branches?: BranchSamples[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; minY: number; maxY: number };
}

export interface BranchSamples extends TrackSamples {
  id: string;
  startProgress: number;
  endProgress: number;
  progressByIndex: number[];
}

export interface NearestInfo {
  index: number;
  s: number;
  progress: number;
  lateral: number;
  /** 3D distance from the centerline. */
  distance: number;
  /** Signed vertical distance along the road's local up vector. */
  heightError: number;
  y: number;
  point: Vec3;
  tangent: Vec3;
  normal: Vec3;
  up: Vec3;
  sectionId: string;
}
