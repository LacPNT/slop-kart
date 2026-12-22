import { describe, expect, it } from 'vitest';
import { SaveStore, createDefaultSave, parseSave } from '../src/persistence/storage';
import type { StorageBackend } from '../src/persistence/storage';

function fakeBackend(): StorageBackend & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => (map.has(k) ? (map.get(k) as string) : null),
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('save storage', () => {
  it('defaults on missing or corrupted data', () => {
    expect(parseSave(null)).toEqual(createDefaultSave());
    expect(parseSave('{not json')).toEqual(createDefaultSave());
    expect(parseSave('[]')).toEqual(createDefaultSave());
    expect(parseSave('{"version":99,"settings":{"quality":"low"}}')).toEqual(createDefaultSave());
  });

  it('sanitizes invalid fields while keeping valid ones', () => {
    const save = parseSave(JSON.stringify({
      version: 1,
      settings: { trackId: 'neon', kartId: 'speedster', colorIndex: 3, difficulty: 'nope', quality: 'low', reducedEffects: true, sound: 'yes' },
      records: { 'neon:normal': { bestTimeMs: 61000, bestLapMs: -5 }, broken: { bestTimeMs: 'fast' } },
    }));
    expect(save.settings.trackId).toBe('neon');
    expect(save.settings.difficulty).toBe('normal');
    expect(save.settings.quality).toBe('low');
    expect(save.settings.reducedEffects).toBe(true);
    expect(save.settings.sound).toBe(true);
    expect(save.records['neon:normal']).toEqual({ bestTimeMs: 61000, bestLapMs: 61000 });
    expect(save.records.broken).toBeUndefined();
  });

  it('persists and updates records', () => {
    const backend = fakeBackend();
    const store = new SaveStore(backend);
    expect(store.persistent).toBe(true);
    store.update((d) => { d.records['sunburst:normal'] = { bestTimeMs: 70000, bestLapMs: 23000 }; });
    const again = new SaveStore(backend);
    expect(again.load().records['sunburst:normal'].bestTimeMs).toBe(70000);
  });

  it('falls back to memory when storage throws', () => {
    const throwing: StorageBackend = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
      removeItem: () => { throw new Error('denied'); },
    };
    const store = new SaveStore(throwing);
    store.save({ ...createDefaultSave(), records: { a: { bestTimeMs: 1, bestLapMs: 1 } } });
    expect(store.load().records.a.bestTimeMs).toBe(1);
  });
});
