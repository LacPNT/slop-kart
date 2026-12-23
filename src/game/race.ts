import type { DifficultyKey, HazardDef, KartStats, SurfaceKind, TrackDefinition, TrackSamples, Vec2 } from './types';
import {
  branchLocalProgress,
  buildTrackSamples,
  getBranchSamples,
  nearestOnTrack,
  pointAtBranchProgress,
  pointAtProgress,
} from '../track/centerline';
import { hazardPointAt } from '../track/hazards';
import type { NearestInfo } from './types';
import {
  AI_LINE_OFFSETS,
  AI_NAMES,
  BOOST_PAD_RADIUS,
  BUMP_CONTACT_COOLDOWN,
  DIFFICULTIES,
  ITEM_BOX_RADIUS,
  ITEM_BOX_RESPAWN,
  ITEM_DEFS,
  ITEM_IDS,
  KART_ARCHETYPES,
  KART_COLLIDER_RADIUS,
  KART_COLORS,
  OFFROAD_LIMIT,
  OFFROAD_TIME_LIMIT,
  PROJECTILE_RADIUS,
  RESPAWN_INVULN,
  TRAP_RADIUS,
} from './constants';
import type { ItemId } from './constants';
import { clamp, mulberry32, normalizeAngle, wrap01, wrapDelta } from './math';
import { stepKartPhysics, stepSpacePhysics } from './physics';
import type { KartInput } from './physics';
import { chooseAIInput } from './ai';
import { pairKey, resolveKartPair } from './collision';

export type RacePhase = 'countdown' | 'racing' | 'finished';

export interface RaceEvent {
  type: string;
  kartId?: number;
  otherId?: number;
  item?: ItemId;
  value?: number;
  text?: string;
  impact?: number;
  x?: number;
  y?: number;
  z?: number;
}

export interface RaceKart {
  id: number;
  name: string;
  isPlayer: boolean;
  stats: KartStats;
  colorIndex: number;
  color: string;
  x: number;
  y: number;
  z: number;
  prevX: number;
  prevY: number;
  prevZ: number;
  heading: number;
  /** Attitude from the route frame (ground) or flight state (space). */
  pitch: number;
  roll: number;
  /** Space-mode velocity; unused (zero) in ground mode. */
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  radius: number;
  sectionId: string;
  heightError: number;
  /** Route branch id, or null when on the main route. */
  branchId: string | null;
  /** AI preference for the high branch when one is available. */
  aiHighRoute: boolean;
  wobbleTimer: number;
  lap: number;
  nextCheckpoint: number;
  lastCheckpointS: number;
  progress: number;
  progressMeters: number;
  lateral: number;
  nearestIndex: number;
  raceDistance: number;
  position: number;
  finished: boolean;
  finishTime: number;
  offroad: boolean;
  surface: SurfaceKind;
  offroadTime: number;
  invulnTimer: number;
  respawnCooldown: number;
  padCooldown: number;
  hazardCooldown: number;
  driftCharge: number;
  drifting: boolean;
  driftDir: number;
  boostTimer: number;
  shieldTimer: number;
  slowTimer: number;
  stunTimer: number;
  item: ItemId | null;
  itemCooldown: number;
  lapStartTime: number;
  lastLapTime: number;
  bestLapTime: number;
  aiLineOffset: number;
  aiStuckTimer: number;
  aiStuckX: number;
  aiStuckZ: number;
  aiItemTimer: number;
  aiItemDelay: number;
}

export interface Projectile {
  id: number;
  slot: number;
  ownerId: number;
  kind: 'straight' | 'homing';
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch: number;
  speed: number;
  life: number;
  targetId: number | null;
  dead: boolean;
}

export interface Trap {
  id: number;
  slot: number;
  ownerId: number;
  x: number;
  y: number;
  z: number;
  life: number;
  branchId: string | null;
  dead: boolean;
}

export interface RuntimeBox {
  active: boolean;
  timer: number;
  x: number;
  y: number;
  z: number;
  branchId: string | null;
}

export interface RuntimePad {
  progress: number;
  lateral: number;
  height: number;
  x: number;
  y: number;
  z: number;
  index: number;
  branchId: string | null;
}

export interface RuntimeHazard {
  def: HazardDef;
  x: number;
  y: number;
  z: number;
  radius: number;
  branchId: string | null;
}

export interface RaceState {
  track: TrackDefinition;
  samples: TrackSamples;
  karts: RaceKart[];
  player: RaceKart;
  phase: RacePhase;
  countdown: number;
  countdownLast: number;
  time: number;
  difficulty: DifficultyKey;
  itemBoxes: RuntimeBox[];
  boostPads: RuntimePad[];
  hazards: RuntimeHazard[];
  projectiles: Projectile[];
  traps: Trap[];
  events: RaceEvent[];
  contactCooldowns: Record<string, number>;
  nextEntityId: number;
  finishOrder: number[];
  rng: () => number;
}

const samplesCache = new Map<string, TrackSamples>();

export function getTrackSamples(track: TrackDefinition): TrackSamples {
  const key = track.id + '|' + track.width + '|' + track.points.length + '|' + (track.mode ?? 'ground');
  let cached = samplesCache.get(key);
  if (!cached) {
    cached = buildTrackSamples(track, track.checkpoints >= 12 ? 560 : 480);
    samplesCache.set(key, cached);
  }
  return cached;
}

export interface CreateRaceOptions {
  track: TrackDefinition;
  kartStats: KartStats;
  colorIndex: number;
  difficulty: DifficultyKey;
  seed?: number;
  playerName?: string;
}

function gridSlotLateral(slot: number): number {
  return slot % 2 === 0 ? -2.2 : 2.2;
}

export function createRace(opts: CreateRaceOptions): RaceState {
  const { track, kartStats, colorIndex, difficulty } = opts;
  const samples = getTrackSamples(track);
  const rng = mulberry32(opts.seed ?? 1337);
  const diff = DIFFICULTIES[difficulty];
  const L = samples.length;
  const totalKarts = 4;
  const playerSlot = totalKarts - 1;

  const usedColors = new Set<number>([colorIndex]);
  const pickColor = (): number => {
    for (let i = 0; i < KART_COLORS.length; i++) {
      const idx = (colorIndex + 1 + i) % KART_COLORS.length;
      if (!usedColors.has(idx)) {
        usedColors.add(idx);
        return idx;
      }
    }
    return 0;
  };

  const kartArchetypeIndex = Math.max(0, KART_ARCHETYPES.findIndex((a) => a.id === kartStats.id));
  const karts: RaceKart[] = [];

  for (let slot = 0; slot < totalKarts; slot++) {
    const isPlayer = slot === playerSlot;
    let stats: KartStats;
    let name: string;
    let colorIdx: number;

    if (isPlayer) {
      stats = { ...kartStats };
      name = opts.playerName ?? 'YOU';
      colorIdx = colorIndex;
    } else {
      const arch = KART_ARCHETYPES[(kartArchetypeIndex + slot + 1) % KART_ARCHETYPES.length];
      const slotFactor = 0.96 + (slot % 3) * 0.02;
      stats = {
        ...arch,
        maxSpeed: kartStats.maxSpeed * diff.aiSpeed * slotFactor,
        accel: arch.accel * (0.92 + diff.aiSpeed * 0.08),
        turn: arch.turn * diff.aiTurn,
      };
      name = AI_NAMES[(slot + Math.floor(rng() * AI_NAMES.length)) % AI_NAMES.length];
      colorIdx = pickColor();
    }

    const startS = 4 + (totalKarts - 1 - slot) * 4.5;
    const startProgress = wrap01(startS / L);
    const tp = pointAtProgress(samples, startProgress, gridSlotLateral(slot));
    const heading = Math.atan2(tp.tangent.x, tp.tangent.z);
    const pitch = Math.asin(clamp(tp.tangent.y, -1, 1));
    const aiLine = isPlayer ? 0 : AI_LINE_OFFSETS[slot % AI_LINE_OFFSETS.length];

    const kart: RaceKart = {
      id: slot,
      name,
      isPlayer,
      stats,
      colorIndex: colorIdx,
      color: KART_COLORS[colorIdx].hex,
      x: tp.point.x,
      y: tp.point.y,
      z: tp.point.z,
      prevX: tp.point.x,
      prevY: tp.point.y,
      prevZ: tp.point.z,
      heading,
      pitch,
      roll: samples.banking[tp.index],
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      radius: KART_COLLIDER_RADIUS,
      sectionId: tp.sectionId,
      heightError: 0,
      branchId: null,
      aiHighRoute: !isPlayer && (slot % 2 === 0 || stats.id === 'speedster'),
      wobbleTimer: 0,
      lap: 1,
      nextCheckpoint: 1 % track.checkpoints,
      lastCheckpointS: startProgress * L,
      progress: startProgress,
      progressMeters: startProgress * L,
      lateral: gridSlotLateral(slot),
      nearestIndex: tp.index,
      raceDistance: startProgress * L,
      position: slot + 1,
      finished: false,
      finishTime: 0,
      offroad: false,
      surface: 'road',
      offroadTime: 0,
      invulnTimer: 0,
      respawnCooldown: 0,
      padCooldown: 0,
      hazardCooldown: 0,
      driftCharge: 0,
      drifting: false,
      driftDir: 0,
      boostTimer: 0,
      shieldTimer: 0,
      slowTimer: 0,
      stunTimer: 0,
      item: null,
      itemCooldown: 0,
      lapStartTime: 0,
      lastLapTime: 0,
      bestLapTime: 0,
      aiLineOffset: aiLine,
      aiStuckTimer: 0,
      aiStuckX: tp.point.x,
      aiStuckZ: tp.point.z,
      aiItemTimer: 1.2 + rng() * 1.5,
      aiItemDelay: diff.itemDelay,
    };
    karts.push(kart);
  }

  const itemBoxes: RuntimeBox[] = track.itemBoxes.map((b) => {
    const tp = pointAtProgress(samples, b.progress, b.lateral, b.height ?? 0);
    return { active: true, timer: 0, x: tp.point.x, y: tp.point.y, z: tp.point.z, branchId: null };
  });

  const boostPads: RuntimePad[] = track.boostPads.map((p) => {
    const height = p.height ?? 0;
    const tp = pointAtProgress(samples, p.progress, p.lateral, height);
    return {
      progress: p.progress,
      lateral: p.lateral,
      height,
      x: tp.point.x,
      y: tp.point.y,
      z: tp.point.z,
      index: tp.index,
      branchId: null,
    };
  });

  const hazards: RuntimeHazard[] = track.hazards.map((def) => {
    const hp = hazardPointAt(samples, def, 0);
    return { def, x: hp.point.x, y: hp.point.y, z: hp.point.z, radius: hp.radius, branchId: null };
  });

  // Branch-specific pickups, pads and hazards live on their own route.
  for (const branch of samples.branches ?? []) {
    const def = track.branches?.find((b) => b.id === branch.id);
    if (!def) continue;
    for (const b of def.itemBoxes ?? []) {
      const tp = pointAtBranchProgress(branch, b.progress, b.lateral, b.height ?? 0);
      itemBoxes.push({ active: true, timer: 0, x: tp.point.x, y: tp.point.y, z: tp.point.z, branchId: branch.id });
    }
    for (const p of def.boostPads ?? []) {
      const height = p.height ?? 0;
      const tp = pointAtBranchProgress(branch, p.progress, p.lateral, height);
      boostPads.push({
        progress: p.progress,
        lateral: p.lateral,
        height,
        x: tp.point.x,
        y: tp.point.y,
        z: tp.point.z,
        index: tp.index,
        branchId: branch.id,
      });
    }
    for (const hdef of def.hazards ?? []) {
      const localDef = { ...hdef, progress: branchLocalProgress(branch, hdef.progress) };
      const hp = hazardPointAt(branch, localDef, 0);
      hazards.push({ def: hdef, x: hp.point.x, y: hp.point.y, z: hp.point.z, radius: hp.radius, branchId: branch.id });
    }
  }

  const player = karts[playerSlot];

  const race: RaceState = {
    track,
    samples,
    karts,
    player,
    phase: 'countdown',
    countdown: 3,
    countdownLast: 3,
    time: 0,
    difficulty,
    itemBoxes,
    boostPads,
    hazards,
    projectiles: [],
    traps: [],
    events: [],
    contactCooldowns: {},
    nextEntityId: 1,
    finishOrder: [],
    rng,
  };

  computeStandings(race);
  return race;
}

export function computeStandings(race: RaceState): void {
  const sorted = race.karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.raceDistance - a.raceDistance;
  });
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].position = i + 1;
  }
}

function updateCheckpoints(race: RaceState, k: RaceKart, near: NearestInfo): void {
  const M = race.track.checkpoints;
  const L = race.samples.length;
  const cpIndex = k.nextCheckpoint;
  const cpProgress = cpIndex / M;
  const dMeters = Math.abs(wrapDelta(k.progress - cpProgress)) * L;
  const gateHalf = race.samples.halfWidth + 2.5;
  const gateY = pointAtProgress(race.samples, cpProgress, 0).point.y;
  const gateHeight = race.track.mode === 'space' ? (race.track.space?.gateHeight ?? 6) : 3.5;
  const cosP = Math.cos(k.pitch);
  const forwardDot =
    Math.sin(k.heading) * cosP * near.tangent.x +
    Math.sin(k.pitch) * near.tangent.y +
    Math.cos(k.heading) * cosP * near.tangent.z;
  const verticalOk = Math.abs(k.y - gateY) <= gateHeight;
  if (dMeters < 8 && Math.abs(k.lateral) <= gateHalf && verticalOk && k.speed > 0.2 && forwardDot > 0.25) {
    if (cpIndex === 0) {
      const lapTime = race.time - k.lapStartTime;
      k.lastLapTime = lapTime;
      if (k.bestLapTime <= 0 || lapTime < k.bestLapTime) k.bestLapTime = lapTime;
      k.lapStartTime = race.time;
      if (k.lap >= race.track.laps) {
        k.finished = true;
        k.finishTime = race.time;
        race.finishOrder.push(k.id);
        race.events.push({ type: 'finish', kartId: k.id });
        if (k.isPlayer) race.phase = 'finished';
      } else {
        k.lap += 1;
        k.nextCheckpoint = 1 % M;
        k.lastCheckpointS = 0;
        race.events.push({ type: 'lap', kartId: k.id, value: k.lap });
      }
    } else {
      k.lastCheckpointS = cpProgress * L;
      k.nextCheckpoint = (cpIndex + 1) % M;
      if (k.isPlayer) race.events.push({ type: 'checkpoint', kartId: k.id, value: cpIndex });
    }
  }
}

export function respawnKart(race: RaceState, kart: RaceKart): void {
  const L = race.samples.length;
  const progress = wrap01(kart.lastCheckpointS / L);
  const tp = pointAtProgress(race.samples, progress, 0);
  kart.x = tp.point.x;
  kart.y = tp.point.y;
  kart.z = tp.point.z;
  kart.prevX = tp.point.x;
  kart.prevY = tp.point.y;
  kart.prevZ = tp.point.z;
  kart.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
  kart.pitch = Math.asin(clamp(tp.tangent.y, -1, 1));
  kart.roll = race.samples.banking[tp.index];
  kart.vx = 0;
  kart.vy = 0;
  kart.vz = 0;
  kart.speed = 0;
  kart.wobbleTimer = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftDir = 0;
  kart.stunTimer = 0;
  kart.slowTimer = 0;
  kart.offroadTime = 0;
  kart.offroad = false;
  kart.surface = 'road';
  kart.invulnTimer = RESPAWN_INVULN;
  kart.respawnCooldown = 1.0;
  kart.nearestIndex = tp.index;
  kart.progress = progress;
  kart.progressMeters = progress * L;
  kart.lateral = 0;
  kart.heightError = 0;
  kart.sectionId = tp.sectionId;
  kart.branchId = null;
  kart.raceDistance = (kart.lap - 1) * L + kart.progressMeters;
  kart.aiStuckTimer = 0;
  kart.aiStuckX = kart.x;
  kart.aiStuckZ = kart.z;
  race.events.push({ type: 'respawn', kartId: kart.id });
}

function rollItem(race: RaceState, k: RaceKart): ItemId {
  const weights: Record<ItemId, number> = {
    boost: ITEM_DEFS.boost.weight,
    shield: ITEM_DEFS.shield.weight,
    projectile: ITEM_DEFS.projectile.weight,
    trap: ITEM_DEFS.trap.weight,
    homing: ITEM_DEFS.homing.weight,
  };
  if (k.position === 1) {
    weights.shield += 14;
    weights.boost -= 8;
    weights.homing -= 10;
  } else if (k.position >= race.karts.length - 1) {
    weights.boost += 14;
    weights.homing += 8;
    weights.shield -= 6;
    weights.trap -= 8;
  } else {
    weights.projectile += 4;
  }
  let total = 0;
  for (const id of ITEM_IDS) total += Math.max(0, weights[id]);
  let roll = race.rng() * total;
  for (const id of ITEM_IDS) {
    roll -= Math.max(0, weights[id]);
    if (roll <= 0) return id;
  }
  return 'boost';
}

function freeSlot(items: { slot: number }[], max: number): number {
  const used = new Set<number>();
  for (const it of items) used.add(it.slot);
  for (let i = 0; i < max; i++) {
    if (!used.has(i)) return i;
  }
  return -1;
}

export function useItem(race: RaceState, kart: RaceKart): boolean {
  const item = kart.item;
  if (!item || kart.itemCooldown > 0 || kart.finished || race.phase !== 'racing') return false;
  const cosP = Math.cos(kart.pitch);
  const fx = Math.sin(kart.heading) * cosP;
  const fy = Math.sin(kart.pitch);
  const fz = Math.cos(kart.heading) * cosP;

  if (item === 'boost') {
    kart.boostTimer = Math.max(kart.boostTimer, 2.4);
  } else if (item === 'shield') {
    kart.shieldTimer = Math.max(kart.shieldTimer, 6.0);
  } else if (item === 'projectile') {
    const slot = freeSlot(race.projectiles, 12);
    if (slot >= 0) {
      race.projectiles.push({
        id: race.nextEntityId++,
        slot,
        ownerId: kart.id,
        kind: 'straight',
        x: kart.x + fx * 2.8,
        y: kart.y + fy * 2.8,
        z: kart.z + fz * 2.8,
        heading: kart.heading,
        pitch: kart.pitch,
        speed: 44,
        life: 4.5,
        targetId: null,
        dead: false,
      });
    }
  } else if (item === 'homing') {
    const slot = freeSlot(race.projectiles, 12);
    if (slot >= 0) {
      let target: RaceKart | null = null;
      const aheadPos = kart.position - 1;
      if (aheadPos >= 1) {
        target = race.karts.find((k) => k.position === aheadPos && !k.finished) ?? null;
      }
      race.projectiles.push({
        id: race.nextEntityId++,
        slot,
        ownerId: kart.id,
        kind: 'homing',
        x: kart.x + fx * 2.4,
        y: kart.y + fy * 2.4,
        z: kart.z + fz * 2.4,
        heading: kart.heading,
        pitch: kart.pitch,
        speed: 33,
        life: 6.0,
        targetId: target ? target.id : null,
        dead: false,
      });
    }
  } else if (item === 'trap') {
    const slot = freeSlot(race.traps, 10);
    if (slot >= 0) {
      race.traps.push({
        id: race.nextEntityId++,
        slot,
        ownerId: kart.id,
        x: kart.x - Math.sin(kart.heading) * 3.4,
        y: kart.y,
        z: kart.z - Math.cos(kart.heading) * 3.4,
        life: 14,
        branchId: kart.branchId,
        dead: false,
      });
    }
  }

  kart.item = null;
  kart.itemCooldown = 0.6;
  race.events.push({ type: 'use', kartId: kart.id, item });
  return true;
}

function applyHit(race: RaceState, kart: RaceKart, kind: 'projectile' | 'trap'): boolean {
  if (kart.invulnTimer > 0 || kart.finished) return false;
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    race.events.push({ type: 'shieldblock', kartId: kart.id });
    return false;
  }
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftDir = 0;
  if (kind === 'projectile') {
    kart.stunTimer = Math.max(kart.stunTimer, 0.85);
    kart.slowTimer = Math.max(kart.slowTimer, 1.0);
    kart.speed *= 0.45;
  } else {
    kart.slowTimer = Math.max(kart.slowTimer, 2.2);
    kart.stunTimer = Math.max(kart.stunTimer, 0.15);
    kart.speed *= 0.55;
  }
  race.events.push({ type: 'hit', kartId: kart.id, text: kind });
  return true;
}

function hazardPointFor(race: RaceState, h: RuntimeHazard, time: number) {
  if (h.branchId) {
    const branch = getBranchSamples(race.samples, h.branchId);
    if (branch) {
      const localDef = { ...h.def, progress: branchLocalProgress(branch, h.def.progress) };
      return hazardPointAt(branch, localDef, time);
    }
  }
  return hazardPointAt(race.samples, h.def, time);
}

function updateSweepers(race: RaceState): void {
  for (const h of race.hazards) {
    const hp = hazardPointFor(race, h, race.time);
    h.x = hp.point.x;
    h.y = hp.point.y;
    h.z = hp.point.z;
    h.radius = hp.radius;
  }
  const space = race.track.mode === 'space';
  for (const k of race.karts) {
    if (k.finished || k.hazardCooldown > 0 || k.invulnTimer > 0) continue;
    for (const h of race.hazards) {
      if ((h.branchId ?? null) !== (k.branchId ?? null)) continue;
      const dx = k.x - h.x;
      const dy = k.y - h.y;
      const dz = k.z - h.z;
      const reach = h.radius + k.radius * 0.7;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > reach * reach) continue;
      if (k.shieldTimer > 0) {
        k.shieldTimer = 0;
        race.events.push({ type: 'shieldblock', kartId: k.id });
        k.hazardCooldown = 1.0;
        break;
      }
      k.drifting = false;
      k.driftCharge = 0;
      k.driftDir = 0;
      k.stunTimer = Math.max(k.stunTimer, 0.22);
      k.slowTimer = Math.max(k.slowTimer, 1.1);
      if (space) {
        k.vx *= 0.55;
        k.vy *= 0.55;
        k.vz *= 0.55;
      } else {
        k.speed *= 0.55;
      }
      k.hazardCooldown = 1.4;
      race.events.push({ type: 'hazard', kartId: k.id, x: h.x, y: h.y, z: h.z });
      const d = Math.sqrt(d2) || 1;
      const push = reach - d + 0.05;
      k.x += (dx / d) * push;
      k.z += (dz / d) * push;
      if (space) k.y += (dy / d) * push;
      break;
    }
  }
}

function updateHazards(race: RaceState, dt: number): void {
  for (const p of race.projectiles) {
    if (p.dead) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.dead = true;
      continue;
    }
    if (p.kind === 'homing' && p.targetId !== null) {
      const target = race.karts.find((k) => k.id === p.targetId);
      if (target && !target.finished) {
        const dx = target.x - p.x;
        const dy = target.y - p.y;
        const dz = target.z - p.z;
        const desired = Math.atan2(dx, dz);
        const desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
        const diff = normalizeAngle(desired - p.heading);
        const maxTurn = 3.4 * dt;
        p.heading += clamp(diff, -maxTurn, maxTurn);
        p.pitch += clamp(desiredPitch - p.pitch, -2.4 * dt, 2.4 * dt);
        p.pitch = clamp(p.pitch, -0.9, 0.9);
      }
    }
    const pCos = Math.cos(p.pitch);
    p.x += Math.sin(p.heading) * pCos * p.speed * dt;
    p.z += Math.cos(p.heading) * pCos * p.speed * dt;
    p.y += Math.sin(p.pitch) * p.speed * dt;
    if (race.track.mode !== 'space') {
      // Ground shots follow road height so hills and overpasses do not make them miss.
      const near = nearestOnTrack(race.samples, p.x, p.z, -1, 60, p.y);
      p.y = near.y;
    }

    for (const k of race.karts) {
      if (k.id === p.ownerId || k.finished) continue;
      const dx = k.x - p.x;
      const dy = k.y - p.y;
      const dz = k.z - p.z;
      const d2 = race.track.mode === 'space' ? dx * dx + dy * dy + dz * dz : dx * dx + dz * dz;
      const inRange = race.track.mode === 'space' ? d2 < PROJECTILE_RADIUS * PROJECTILE_RADIUS : d2 < PROJECTILE_RADIUS * PROJECTILE_RADIUS && Math.abs(dy) < 2.5;
      if (inRange) {
        applyHit(race, k, 'projectile');
        p.dead = true;
        break;
      }
    }
  }
  race.projectiles = race.projectiles.filter((p) => !p.dead);

  for (const t of race.traps) {
    if (t.dead) continue;
    t.life -= dt;
    if (t.life <= 0) {
      t.dead = true;
      continue;
    }
    for (const k of race.karts) {
      if (k.finished) continue;
      if (k.id === t.ownerId && t.life > 13.4) continue;
      if ((t.branchId ?? null) !== (k.branchId ?? null)) continue;
      const dx = k.x - t.x;
      const dy = k.y - t.y;
      const dz = k.z - t.z;
      const d2 = race.track.mode === 'space' ? dx * dx + dy * dy + dz * dz : dx * dx + dz * dz;
      const inRange = race.track.mode === 'space' ? d2 < TRAP_RADIUS * TRAP_RADIUS : d2 < TRAP_RADIUS * TRAP_RADIUS && Math.abs(dy) < 2.5;
      if (inRange) {
        const triggered = applyHit(race, k, 'trap');
        if (triggered) {
          t.dead = true;
          break;
        }
      }
    }
  }
  race.traps = race.traps.filter((t) => !t.dead);
}

function updateItemBoxes(race: RaceState, dt: number): void {
  for (let i = 0; i < race.itemBoxes.length; i++) {
    const box = race.itemBoxes[i];
    if (box.active) {
      for (const k of race.karts) {
        if (k.finished || k.item !== null || k.itemCooldown > 0) continue;
        if ((box.branchId ?? null) !== (k.branchId ?? null)) continue;
        const dx = k.x - box.x;
        const dy = k.y - box.y;
        const dz = k.z - box.z;
        if (dx * dx + dy * dy + dz * dz < ITEM_BOX_RADIUS * ITEM_BOX_RADIUS) {
          k.item = rollItem(race, k);
          k.itemCooldown = 0.3;
          k.aiItemTimer = k.aiItemDelay * (0.6 + race.rng() * 0.8);
          box.active = false;
          box.timer = ITEM_BOX_RESPAWN;
          race.events.push({ type: 'pickup', kartId: k.id, item: k.item });
          break;
        }
      }
    } else {
      box.timer -= dt;
      if (box.timer <= 0) {
        box.active = true;
        box.timer = 0;
      }
    }
  }
}

function resolveKartCollisions(race: RaceState): void {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i++) {
    const a = karts[i];
    for (let j = i + 1; j < karts.length; j++) {
      const b = karts[j];
      if (a.finished || b.finished) continue;
      if (a.invulnTimer > 0 || b.invulnTimer > 0) continue;
      // Karts on different road layers (overpass) do not collide.
      if (Math.abs(a.y - b.y) > 2.5) continue;
      const key = pairKey(a.id, b.id);
      const cooldown = race.contactCooldowns[key] ?? 0;
      const res = resolveKartPair(
        {
          id: a.id,
          x: a.x,
          z: a.z,
          prevX: a.prevX,
          prevZ: a.prevZ,
          heading: a.heading,
          speed: a.speed,
          radius: a.radius,
        },
        {
          id: b.id,
          x: b.x,
          z: b.z,
          prevX: b.prevX,
          prevZ: b.prevZ,
          heading: b.heading,
          speed: b.speed,
          radius: b.radius,
        },
        { allowImpulse: cooldown <= 0 },
      );
      if (!res) continue;
      if (res.correction > 0) {
        a.x -= res.nx * res.correction;
        a.z -= res.nz * res.correction;
        b.x += res.nx * res.correction;
        b.z += res.nz * res.correction;
      }
      if (res.impact > 0 && cooldown <= 0) {
        if (race.track.mode === 'space') {
          const la = 1 - res.speedLoss;
          const lb = 1 - res.speedLoss;
          a.vx *= la;
          a.vy *= la;
          a.vz *= la;
          b.vx *= lb;
          b.vy *= lb;
          b.vz *= lb;
        }
        a.speed *= 1 - res.speedLoss;
        b.speed *= 1 - res.speedLoss;
        a.heading = normalizeAngle(a.heading + res.headingDeltaA);
        b.heading = normalizeAngle(b.heading + res.headingDeltaB);
        a.wobbleTimer = Math.max(a.wobbleTimer, res.wobbleTime);
        b.wobbleTimer = Math.max(b.wobbleTimer, res.wobbleTime);
        race.contactCooldowns[key] = BUMP_CONTACT_COOLDOWN;
        race.events.push({
          type: 'kartBump',
          kartId: a.id,
          otherId: b.id,
          impact: res.impact,
          x: res.x,
          y: (a.y + b.y) / 2,
          z: res.z,
        });
      }
    }
  }
}

interface ResolvedNear {
  near: NearestInfo;
  branchId: string | null;
}

function getRouteSamples(main: TrackSamples, branchId: string | null): TrackSamples {
  if (!branchId) return main;
  return getBranchSamples(main, branchId) ?? main;
}

/**
 * Route selection: stay on the current route, enter a branch only inside its
 * split corridor, and merge back to the main route near the branch end.
 */
function resolveKartNear(race: RaceState, k: RaceKart, windowSize = 60): ResolvedNear {
  const main = race.samples;
  const branches = main.branches ?? [];
  if (k.branchId) {
    const branch = getBranchSamples(main, k.branchId);
    if (branch) {
      const bn = nearestOnTrack(branch, k.x, k.z, k.nearestIndex, windowSize, k.y, branch.id);
      if (bn.progress >= branch.endProgress - 0.003) {
        const mn = nearestOnTrack(main, k.x, k.z, -1, 60, k.y);
        if (mn.distance <= bn.distance + 0.35) return { near: mn, branchId: null };
      }
      return { near: bn, branchId: branch.id };
    }
  }
  const mn = nearestOnTrack(main, k.x, k.z, k.nearestIndex, windowSize, k.y, k.sectionId);
  for (const branch of branches) {
    const span = branch.endProgress - branch.startProgress;
    if (span <= 1e-6) continue;
    // Signed progress relative to the split, plus approach window before it.
    const rel = (((mn.progress - branch.startProgress) + 1.5) % 1) - 0.5;
    if (rel < -0.02 || rel > span * 0.55) continue;
    const bn = nearestOnTrack(branch, k.x, k.z, -1, branch.count, k.y, branch.id);
    if (Math.abs(bn.lateral) > branch.halfWidth + 1.5) continue;
    if (main.mode === 'space') {
      if (Math.abs(bn.heightError) > 6.5) continue;
    } else if (Math.abs(bn.heightError) > 1.2) {
      continue;
    }
    if (k.aiHighRoute) {
      // AI that chose the high branch may commit as soon as it is inside the corridor.
      if (bn.distance <= mn.distance + 0.8) return { near: bn, branchId: branch.id };
    } else {
      // Everyone else must be measurably closer to the branch after it has separated.
      const separation = Math.hypot(bn.point.x - mn.point.x, bn.point.y - mn.point.y, bn.point.z - mn.point.z);
      if (separation >= 2.5 && bn.distance + 1.2 < mn.distance) return { near: bn, branchId: branch.id };
    }
  }
  return { near: mn, branchId: null };
}

export function updateRace(race: RaceState, dt: number, playerInput: KartInput, useItemPressed = false): void {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const display = Math.max(0, Math.ceil(race.countdown));
    if (display !== race.countdownLast && display > 0) {
      race.countdownLast = display;
      race.events.push({ type: 'countdown', value: display });
    }
    if (race.countdown <= 0) {
      race.countdown = 0;
      race.phase = 'racing';
      race.time = 0;
      for (const k of race.karts) k.lapStartTime = 0;
      race.events.push({ type: 'go' });
    }
    return;
  }
  if (race.phase !== 'racing') return;

  const step = Math.min(dt, 0.05);
  race.time += step;

  for (const k of race.karts) {
    k.itemCooldown = Math.max(0, k.itemCooldown - step);
    k.invulnTimer = Math.max(0, k.invulnTimer - step);
    k.respawnCooldown = Math.max(0, k.respawnCooldown - step);
    k.padCooldown = Math.max(0, k.padCooldown - step);
    k.hazardCooldown = Math.max(0, k.hazardCooldown - step);
    k.aiItemTimer = Math.max(0, k.aiItemTimer - step);
    k.wobbleTimer = Math.max(0, k.wobbleTimer - step);
  }
  for (const key of Object.keys(race.contactCooldowns)) {
    const next = race.contactCooldowns[key] - step;
    if (next <= 0) delete race.contactCooldowns[key];
    else race.contactCooldowns[key] = next;
  }

  // 1-4: sample surface, choose input, remember previous position, step physics
  const samples = race.samples;
  const space = race.track.mode === 'space';
  const spaceCfg = race.track.space ?? { drag: 0.16, attraction: 0.7, recoveryAttraction: 2.8, recoveryRadius: 26, gateHeight: 6 };
  for (const k of race.karts) {
    const resolved = resolveKartNear(race, k, 60);
    if (resolved.branchId !== k.branchId) k.branchId = resolved.branchId;
    let near = resolved.near;
    const route = getRouteSamples(samples, k.branchId);
    k.lateral = near.lateral;
    k.heightError = near.heightError;
    k.nearestIndex = near.index;
    k.progress = near.progress;
    k.progressMeters = near.s;
    k.sectionId = near.sectionId;
    if (space) {
      k.offroad = Math.abs(near.lateral) > route.halfWidth + 1.5 || Math.abs(near.heightError) > 3.5;
    } else {
      k.offroad = Math.abs(near.lateral) > route.halfWidth + 0.4;
    }
    k.surface = k.offroad ? 'offroad' : 'road';

    if (k.padCooldown <= 0 && Math.abs(k.speed) > 2) {
      for (const pad of race.boostPads) {
        if ((pad.branchId ?? null) !== (k.branchId ?? null)) continue;
        const dMeters = Math.abs(wrapDelta(near.progress - pad.progress)) * samples.length;
        if (dMeters < 3.2 && Math.abs(near.lateral - pad.lateral) < BOOST_PAD_RADIUS && Math.abs(k.y - pad.y) < 2.6) {
          k.boostTimer = Math.max(k.boostTimer, 1.3);
          k.padCooldown = 1.2;
          race.events.push({ type: 'boostpad', kartId: k.id });
          break;
        }
      }
    }

    let input: KartInput;
    if (k.isPlayer) {
      input = playerInput;
      if (useItemPressed) useItem(race, k);
    } else if (k.finished) {
      input = { accelerate: false, brake: false, steer: 0, drift: false };
    } else {
      const out = chooseAIInput(k, race, step);
      input = out.input;
      if (out.useItem) useItem(race, k);
      if (out.respawn && k.respawnCooldown <= 0) respawnKart(race, k);
    }

    k.prevX = k.x;
    k.prevY = k.y;
    k.prevZ = k.z;
    if (space) {
      const count = route.count;
      const spacing = route.spacing;
      const speedAbs = Math.hypot(k.vx, k.vy, k.vz);
      const lookDist = 12 + speedAbs * 0.45;
      const rawAhead = near.index + Math.max(1, Math.round(lookDist / spacing));
      const aheadIdx = route.closed ? rawAhead % count : Math.min(count - 1, rawAhead);
      const aheadTangent = route.tangents[aheadIdx];
      const targetPitch = Math.asin(clamp(aheadTangent.y, -1, 1)) * 0.85;
      const targetRoll = route.banking[near.index];
      const corridor = route.halfWidth * 0.75;
      const outside = Math.abs(near.lateral) > corridor || Math.abs(near.heightError) > 2.5;
      const pull = outside ? spaceCfg.recoveryAttraction : spaceCfg.attraction;
      const tangentPull = outside ? pull * 0.6 : 0;
      const ax = -near.normal.x * near.lateral * pull - near.up.x * near.heightError * pull * 0.8 + near.tangent.x * tangentPull;
      const ay = -near.normal.y * near.lateral * pull - near.up.y * near.heightError * pull * 0.8 + near.tangent.y * tangentPull;
      const az = -near.normal.z * near.lateral * pull - near.up.z * near.heightError * pull * 0.8 + near.tangent.z * tangentPull;
      stepSpacePhysics(k, input, {
        stats: k.stats,
        dt: step,
        targetPitch,
        targetRoll,
        attractionX: ax,
        attractionY: ay,
        attractionZ: az,
        drag: spaceCfg.drag,
      });
    } else {
      const res = stepKartPhysics(k, input, { surface: k.surface, stats: k.stats, dt: step });
      if (res.driftBoosted && k.isPlayer) {
        race.events.push({ type: 'driftboost', kartId: k.id });
      }
    }
  }

  // 5: resolve kart-to-kart solid collisions after movement, before track rules
  resolveKartCollisions(race);

  // 6-8: re-sample positions/surfaces, apply off-road/respawn rules, update checkpoints
  for (const k of race.karts) {
    const resolved = resolveKartNear(race, k, 60);
    if (resolved.branchId !== k.branchId) k.branchId = resolved.branchId;
    let near = resolved.near;
    const route = getRouteSamples(samples, k.branchId);
    k.nearestIndex = near.index;
    k.progress = near.progress;
    k.progressMeters = near.s;
    k.lateral = near.lateral;
    k.heightError = near.heightError;
    k.sectionId = near.sectionId;
    if (space) {
      // Space mode permits flight above the road, but the kart must not
      // tunnel through the road surface and remain underneath it until the
      // delayed recovery timer fires.
      const roadClearance = k.radius * 0.35;
      if (Math.abs(near.lateral) <= route.halfWidth + k.radius && near.heightError < roadClearance) {
        const correction = roadClearance - near.heightError;
        k.x += near.up.x * correction;
        k.y += near.up.y * correction;
        k.z += near.up.z * correction;
        const inwardVelocity = k.vx * near.up.x + k.vy * near.up.y + k.vz * near.up.z;
        if (inwardVelocity < 0) {
          k.vx -= near.up.x * inwardVelocity;
          k.vy -= near.up.y * inwardVelocity;
          k.vz -= near.up.z * inwardVelocity;
        }
        near = nearestOnTrack(samples, k.x, k.z, near.index, 20, k.y, k.sectionId);
      }
      k.offroad = Math.abs(near.lateral) > route.halfWidth + 1.5 || Math.abs(near.heightError) > 3.5;
      // Re-target attitude from the post-movement route frame. The physics
      // step used the pre-movement sample, which otherwise leaves the kart one
      // frame behind when entering a new bank or slope.
      if (k.stunTimer <= 0) {
        const speedAbs = Math.hypot(k.vx, k.vy, k.vz);
        const lookDist = 12 + speedAbs * 0.45;
        const rawAhead = near.index + Math.max(1, Math.round(lookDist / route.spacing));
        const aheadIdx = route.closed ? rawAhead % route.count : Math.min(route.count - 1, rawAhead);
        const targetPitch = Math.asin(clamp(route.tangents[aheadIdx].y, -1, 1)) * 0.85;
        const targetRoll = route.banking[near.index];
        k.pitch += clamp(targetPitch - k.pitch, -1.4 * step, 1.4 * step);
        k.roll += clamp(targetRoll - k.roll, -2.2 * step, 2.2 * step);
      }
    } else {
      k.offroad = Math.abs(near.lateral) > route.halfWidth + 0.4;
      k.y = near.y + near.normal.y * near.lateral;
      k.pitch = Math.asin(clamp(near.tangent.y, -1, 1));
      k.roll = route.banking[near.index];
    }
    k.surface = k.offroad ? 'offroad' : 'road';

    if (k.offroad) k.offroadTime += step;
    else k.offroadTime = 0;

    if (!k.finished && k.respawnCooldown <= 0) {
      const far = space && near.distance > spaceCfg.recoveryRadius;
      const groundLost = !space && (Math.abs(near.lateral) > route.halfWidth + OFFROAD_LIMIT || k.offroadTime > OFFROAD_TIME_LIMIT);
      const spaceLost = space && k.offroadTime > 4.5;
      if (far || groundLost || spaceLost) {
        respawnKart(race, k);
        k.branchId = null;
        near = nearestOnTrack(samples, k.x, k.z, k.nearestIndex, 20, k.y, k.sectionId);
        k.nearestIndex = near.index;
        k.progress = near.progress;
        k.progressMeters = near.s;
        k.lateral = near.lateral;
        k.heightError = near.heightError;
        k.sectionId = near.sectionId;
        k.offroad = false;
        k.surface = 'road';
      }
    }

    k.raceDistance = (k.lap - 1) * samples.length + k.progressMeters;

    if (!k.finished) {
      updateCheckpoints(race, k, near);
    }
  }

  // 9-10: triggers, hazards, standings
  updateSweepers(race);
  updateItemBoxes(race, step);
  updateHazards(race, step);
  computeStandings(race);
}

export function clearEvents(race: RaceState): RaceEvent[] {
  const events = race.events;
  race.events = [];
  return events;
}

export function playerForward(k: RaceKart): Vec2 {
  return { x: Math.sin(k.heading), z: Math.cos(k.heading) };
}
