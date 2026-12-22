import type { DifficultyKey, HazardDef, KartStats, SurfaceKind, TrackDefinition, TrackSamples, Vec2 } from './types';
import { buildCenterline, nearestOnTrack, pointAtProgress } from '../track/centerline';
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
import { stepKartPhysics } from './physics';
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
  z: number;
  prevX: number;
  prevZ: number;
  heading: number;
  speed: number;
  radius: number;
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
  z: number;
  heading: number;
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
  z: number;
  life: number;
  dead: boolean;
}

export interface RuntimeBox {
  active: boolean;
  timer: number;
  x: number;
  z: number;
}

export interface RuntimePad {
  progress: number;
  lateral: number;
  x: number;
  z: number;
  index: number;
}

export interface RuntimeHazard {
  def: HazardDef;
  x: number;
  z: number;
  radius: number;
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
  const key = track.id + '|' + track.width + '|' + track.points.length;
  let cached = samplesCache.get(key);
  if (!cached) {
    cached = buildCenterline(track.points, track.width, track.checkpoints >= 12 ? 560 : 480);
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
    const aiLine = isPlayer ? 0 : AI_LINE_OFFSETS[slot % AI_LINE_OFFSETS.length];

    const kart: RaceKart = {
      id: slot,
      name,
      isPlayer,
      stats,
      colorIndex: colorIdx,
      color: KART_COLORS[colorIdx].hex,
      x: tp.point.x,
      z: tp.point.z,
      prevX: tp.point.x,
      prevZ: tp.point.z,
      heading,
      speed: 0,
      radius: KART_COLLIDER_RADIUS,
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
    const tp = pointAtProgress(samples, b.progress, b.lateral);
    return { active: true, timer: 0, x: tp.point.x, z: tp.point.z };
  });

  const boostPads: RuntimePad[] = track.boostPads.map((p) => {
    const tp = pointAtProgress(samples, p.progress, p.lateral);
    return { progress: p.progress, lateral: p.lateral, x: tp.point.x, z: tp.point.z, index: tp.index };
  });

  const hazards: RuntimeHazard[] = track.hazards.map((def) => {
    const hp = hazardPointAt(samples, def, 0);
    return { def, x: hp.point.x, z: hp.point.z, radius: hp.radius };
  });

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
  const fx = Math.sin(k.heading);
  const fz = Math.cos(k.heading);
  const forwardDot = fx * near.tangent.x + fz * near.tangent.z;
  if (dMeters < 8 && Math.abs(k.lateral) <= gateHalf && k.speed > 0.2 && forwardDot > 0.25) {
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
  kart.z = tp.point.z;
  kart.prevX = tp.point.x;
  kart.prevZ = tp.point.z;
  kart.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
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
  const fx = Math.sin(kart.heading);
  const fz = Math.cos(kart.heading);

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
        z: kart.z + fz * 2.8,
        heading: kart.heading,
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
        z: kart.z + fz * 2.4,
        heading: kart.heading,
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
        x: kart.x - fx * 3.4,
        z: kart.z - fz * 3.4,
        life: 14,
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

function updateSweepers(race: RaceState): void {
  for (const h of race.hazards) {
    const hp = hazardPointAt(race.samples, h.def, race.time);
    h.x = hp.point.x;
    h.z = hp.point.z;
    h.radius = hp.radius;
  }
  for (const k of race.karts) {
    if (k.finished || k.hazardCooldown > 0 || k.invulnTimer > 0) continue;
    for (const h of race.hazards) {
      const dx = k.x - h.x;
      const dz = k.z - h.z;
      const reach = h.radius + k.radius * 0.7;
      const d2 = dx * dx + dz * dz;
      if (d2 > reach * reach) continue;
      if (k.shieldTimer > 0) {
        k.shieldTimer = 0;
        race.events.push({ type: 'shieldblock', kartId: k.id });
        k.hazardCooldown = 1.0;
      } else {
        k.drifting = false;
        k.driftCharge = 0;
        k.driftDir = 0;
        k.stunTimer = Math.max(k.stunTimer, 0.22);
        k.slowTimer = Math.max(k.slowTimer, 1.1);
        k.speed *= 0.55;
        k.hazardCooldown = 1.4;
        race.events.push({ type: 'hazard', kartId: k.id, x: h.x, z: h.z });
      }
      const d = Math.sqrt(d2) || 1;
      k.x += (dx / d) * (reach - d + 0.05);
      k.z += (dz / d) * (reach - d + 0.05);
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
        const desired = Math.atan2(target.x - p.x, target.z - p.z);
        const diff = normalizeAngle(desired - p.heading);
        const maxTurn = 3.4 * dt;
        p.heading += clamp(diff, -maxTurn, maxTurn);
      }
    }
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;

    for (const k of race.karts) {
      if (k.id === p.ownerId || k.finished) continue;
      const dx = k.x - p.x;
      const dz = k.z - p.z;
      if (dx * dx + dz * dz < PROJECTILE_RADIUS * PROJECTILE_RADIUS) {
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
      const dx = k.x - t.x;
      const dz = k.z - t.z;
      if (dx * dx + dz * dz < TRAP_RADIUS * TRAP_RADIUS) {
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
        const dx = k.x - box.x;
        const dz = k.z - box.z;
        if (dx * dx + dz * dz < ITEM_BOX_RADIUS * ITEM_BOX_RADIUS) {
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
          z: res.z,
        });
      }
    }
  }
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
  for (const k of race.karts) {
    let near = nearestOnTrack(race.samples, k.x, k.z, k.nearestIndex, 60);
    k.offroad = Math.abs(near.lateral) > race.samples.halfWidth + 0.4;
    k.surface = k.offroad ? 'offroad' : 'road';
    k.lateral = near.lateral;
    k.nearestIndex = near.index;
    k.progress = near.progress;
    k.progressMeters = near.s;

    if (k.padCooldown <= 0 && k.speed > 2) {
      for (const pad of race.boostPads) {
        const dMeters = Math.abs(wrapDelta(near.progress - pad.progress)) * race.samples.length;
        if (dMeters < 3.2 && Math.abs(near.lateral - pad.lateral) < BOOST_PAD_RADIUS) {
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
    k.prevZ = k.z;
    const res = stepKartPhysics(k, input, { surface: k.surface, stats: k.stats, dt: step });
    if (res.driftBoosted && k.isPlayer) {
      race.events.push({ type: 'driftboost', kartId: k.id });
    }
  }

  // 5: resolve kart-to-kart solid collisions after movement, before track rules
  resolveKartCollisions(race);

  // 6-8: re-sample positions/surfaces, apply off-road/respawn rules, update checkpoints
  for (const k of race.karts) {
    let near = nearestOnTrack(race.samples, k.x, k.z, k.nearestIndex, 60);
    k.nearestIndex = near.index;
    k.progress = near.progress;
    k.progressMeters = near.s;
    k.lateral = near.lateral;
    k.offroad = Math.abs(near.lateral) > race.samples.halfWidth + 0.4;
    k.surface = k.offroad ? 'offroad' : 'road';

    if (k.offroad) k.offroadTime += step;
    else k.offroadTime = 0;

    if (!k.finished && k.respawnCooldown <= 0 && (Math.abs(near.lateral) > race.samples.halfWidth + OFFROAD_LIMIT || k.offroadTime > OFFROAD_TIME_LIMIT)) {
      respawnKart(race, k);
      near = nearestOnTrack(race.samples, k.x, k.z, k.nearestIndex, 20);
      k.nearestIndex = near.index;
      k.progress = near.progress;
      k.progressMeters = near.s;
      k.lateral = near.lateral;
      k.offroad = false;
      k.surface = 'road';
    }

    k.raceDistance = (k.lap - 1) * race.samples.length + k.progressMeters;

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
