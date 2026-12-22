import type { DifficultyKey, QualityLevel } from '../game/types';
import { DIFFICULTIES } from '../game/constants';

export const STORAGE_KEY = 'slop-kart-save-v1';
export const SAVE_VERSION = 1;

export interface Settings {
  trackId: string;
  kartId: string;
  colorIndex: number;
  difficulty: DifficultyKey;
  quality: QualityLevel;
  reducedEffects: boolean;
  sound: boolean;
}

export interface TrackRecord {
  bestTimeMs: number;
  bestLapMs: number;
}

export interface SaveData {
  version: number;
  settings: Settings;
  records: Record<string, TrackRecord>;
}

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    settings: {
      trackId: 'sunburst',
      kartId: 'balanced',
      colorIndex: 0,
      difficulty: 'normal',
      quality: 'medium',
      reducedEffects: false,
      sound: true,
    },
    records: {},
  };
}

function sanitizeSettings(raw: unknown): Settings {
  const def = createDefaultSave().settings;
  if (!raw || typeof raw !== 'object') return def;
  const s = raw as Record<string, unknown>;
  return {
    trackId: typeof s.trackId === 'string' ? s.trackId : def.trackId,
    kartId: typeof s.kartId === 'string' ? s.kartId : def.kartId,
    colorIndex: typeof s.colorIndex === 'number' && Number.isFinite(s.colorIndex) ? Math.max(0, Math.floor(s.colorIndex)) : def.colorIndex,
    difficulty: typeof s.difficulty === 'string' && s.difficulty in DIFFICULTIES ? (s.difficulty as DifficultyKey) : def.difficulty,
    quality: s.quality === 'low' || s.quality === 'medium' || s.quality === 'high' ? (s.quality as QualityLevel) : def.quality,
    reducedEffects: typeof s.reducedEffects === 'boolean' ? s.reducedEffects : def.reducedEffects,
    sound: typeof s.sound === 'boolean' ? s.sound : def.sound,
  };
}

function sanitizeRecords(raw: unknown): Record<string, TrackRecord> {
  const out: Record<string, TrackRecord> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as Record<string, unknown>;
    const bestTimeMs = typeof v.bestTimeMs === 'number' && Number.isFinite(v.bestTimeMs) && v.bestTimeMs > 0 ? v.bestTimeMs : 0;
    const bestLapMs = typeof v.bestLapMs === 'number' && Number.isFinite(v.bestLapMs) && v.bestLapMs > 0 ? v.bestLapMs : 0;
    if (bestTimeMs > 0) out[key] = { bestTimeMs, bestLapMs: bestLapMs > 0 ? bestLapMs : bestTimeMs };
  }
  return out;
}

export function parseSave(raw: string | null): SaveData {
  const def = createDefaultSave();
  if (!raw) return def;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return def;
  }
  if (!parsed || typeof parsed !== 'object') return def;
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== SAVE_VERSION) return def;
  return {
    version: SAVE_VERSION,
    settings: sanitizeSettings(obj.settings),
    records: sanitizeRecords(obj.records),
  };
}

export function recordKey(trackId: string, difficulty: DifficultyKey): string {
  return trackId + ':' + difficulty;
}

export class SaveStore {
  private backend: StorageBackend | null = null;
  private memory: string | null = null;
  persistent = false;

  constructor(backend?: StorageBackend | null) {
    if (backend !== undefined) {
      this.backend = backend;
      this.persistent = backend !== null;
      return;
    }
    try {
      const ls = globalThis.localStorage;
      if (ls) {
        const probe = '__slop_kart_probe__';
        ls.setItem(probe, '1');
        ls.removeItem(probe);
        this.backend = ls;
        this.persistent = true;
      }
    } catch {
      this.backend = null;
      this.persistent = false;
    }
  }

  readRaw(): string | null {
    if (this.backend) {
      try {
        return this.backend.getItem(STORAGE_KEY);
      } catch {
        return this.memory;
      }
    }
    return this.memory;
  }

  writeRaw(value: string): void {
    if (this.backend) {
      try {
        this.backend.setItem(STORAGE_KEY, value);
        return;
      } catch {
        // fall through to memory
      }
    }
    this.memory = value;
  }

  load(): SaveData {
    return parseSave(this.readRaw());
  }

  save(data: SaveData): void {
    try {
      this.writeRaw(JSON.stringify(data));
    } catch {
      // ignore serialization failure; game continues with in-memory state
    }
  }

  update(mutator: (data: SaveData) => void): SaveData {
    const data = this.load();
    mutator(data);
    this.save(data);
    return data;
  }
}
