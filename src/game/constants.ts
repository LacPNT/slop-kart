import type { DifficultyKey, KartStats, QualityLevel } from './types';

export const FIXED_STEP = 1 / 60;
export const MAX_STEPS_PER_FRAME = 6;
export const MAX_FRAME_DELTA = 0.1;

export const KART_ARCHETYPES: KartStats[] = [
  {
    id: 'balanced',
    name: 'Slop Standard',
    blurb: 'All-rounder. Forgiving handling and steady pace.',
    maxSpeed: 27,
    accel: 18,
    turn: 2.35,
    grip: 1.0,
  },
  {
    id: 'speedster',
    name: 'Rocket Reject',
    blurb: 'Top speed monster with lazy acceleration and wide turns.',
    maxSpeed: 31,
    accel: 14,
    turn: 2.05,
    grip: 0.88,
  },
  {
    id: 'gripper',
    name: 'Grip Gremlin',
    blurb: 'Turns on a coin. Gives up top speed for cornering bite.',
    maxSpeed: 25.5,
    accel: 21,
    turn: 2.75,
    grip: 1.15,
  },
];

export const KART_COLORS: { name: string; hex: string }[] = [
  { name: 'Cherry', hex: '#ff4757' },
  { name: 'Tangerine', hex: '#ffa502' },
  { name: 'Lime', hex: '#2ed573' },
  { name: 'Cobalt', hex: '#1e90ff' },
  { name: 'Grape', hex: '#a55eea' },
  { name: 'Bubblegum', hex: '#ff6b9d' },
  { name: 'Lagoon', hex: '#00d2d3' },
  { name: 'Pearl', hex: '#eef2f7' },
];

export type ItemId = 'boost' | 'shield' | 'projectile' | 'trap' | 'homing';

export interface ItemDef {
  id: ItemId;
  name: string;
  icon: string;
  description: string;
  weight: number;
}

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  boost: { id: 'boost', name: 'Turbo Boost', icon: '⚡', description: 'A burst of speed.', weight: 26 },
  shield: { id: 'shield', name: 'Bubble Shield', icon: '🛡', description: 'Blocks one hit.', weight: 20 },
  projectile: { id: 'projectile', name: 'Slop Shot', icon: '💥', description: 'Fires straight ahead.', weight: 20 },
  trap: { id: 'trap', name: 'Slick Trap', icon: '🕳', description: 'Drops a slow-down slick.', weight: 14 },
  homing: { id: 'homing', name: 'Homing Slime', icon: '🎯', description: 'Chases the kart ahead.', weight: 20 },
};

export const ITEM_IDS: ItemId[] = ['boost', 'shield', 'projectile', 'trap', 'homing'];

export interface DifficultyDef {
  key: DifficultyKey;
  label: string;
  aiSpeed: number;
  aiTurn: number;
  itemDelay: number;
}

export const DIFFICULTIES: Record<DifficultyKey, DifficultyDef> = {
  easy: { key: 'easy', label: 'Easy', aiSpeed: 0.86, aiTurn: 0.9, itemDelay: 2.2 },
  normal: { key: 'normal', label: 'Normal', aiSpeed: 0.95, aiTurn: 1.0, itemDelay: 1.5 },
  hard: { key: 'hard', label: 'Hard', aiSpeed: 1.03, aiTurn: 1.06, itemDelay: 0.9 },
};

export const AI_NAMES = ['Rivet', 'Moss', 'Pixel', 'Bolt', 'Dusty', 'Ziggy', 'Tango', 'Noodle'];
export const AI_LINE_OFFSETS = [-2.2, 1.6, 0, -1.2];

export const TOTAL_LAPS_DEFAULT = 3;
export const ITEM_BOX_RADIUS = 2.4;
export const ITEM_BOX_RESPAWN = 3.0;
export const PROJECTILE_RADIUS = 1.8;
export const TRAP_RADIUS = 1.9;
export const BOOST_PAD_RADIUS = 2.2;
export const OFFROAD_LIMIT = 10;
export const OFFROAD_TIME_LIMIT = 3.5;
export const RESPAWN_INVULN = 1.2;
export const DRIFT_MIN_SPEED = 8;
export const DRIFT_BOOST_THRESHOLD = 0.55;

export const QUALITY_PIXEL_RATIO: Record<QualityLevel, number> = {
  low: 1,
  medium: 1.5,
  high: 2,
};

// Kart-to-kart collision tuning (SPEED_AND_COLLISION_RESEARCH.md §14)
export const KART_COLLIDER_RADIUS = 1.15;
export const BUMP_CONTACT_COOLDOWN = 0.14;
export const BUMP_MIN_CLOSING = 2.0;
export const BUMP_IMPACT_RANGE = 18.0;
export const BUMP_GENTLE_LOSS = 0.02;
export const BUMP_STRONG_LOSS = 0.18;
export const BUMP_MAX_CORRECTION = 1.25;
export const BUMP_WOBBLE_TIME = 0.2;
export const BUMP_HEADING_DEFLECT = 0.12;
