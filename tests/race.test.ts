import { describe, expect, it } from 'vitest';
import { clearEvents, createRace, getTrackSamples, respawnKart, updateRace, useItem } from '../src/game/race';
import type { RaceState } from '../src/game/race';
import { TRACKS } from '../src/track/tracks';
import { KART_ARCHETYPES, KART_COLORS } from '../src/game/constants';
import { pointAtProgress } from '../src/track/centerline';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };

function newRace(trackIdx = 0, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): RaceState {
  const race = createRace({
    track: TRACKS[trackIdx],
    kartStats: KART_ARCHETYPES[0],
    colorIndex: 0,
    difficulty,
    seed: 42,
  });
  let guard = 0;
  while (race.phase === 'countdown' && guard++ < 400) {
    updateRace(race, 1 / 60, NO_INPUT);
  }
  clearEvents(race);
  return race;
}

function placePlayer(race: RaceState, progress: number): void {
  const samples = race.samples;
  const tp = pointAtProgress(samples, progress, 0);
  const k = race.player;
  k.x = tp.point.x;
  k.z = tp.point.z;
  k.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
  k.speed = 3;
  k.nearestIndex = tp.index;
  k.progress = progress;
  k.lateral = 0;
  k.offroadTime = 0;
}

describe('race rules', () => {
  it('counts laps only through ordered checkpoints', () => {
    const race = newRace(0);
    const M = race.track.checkpoints;
    const L = race.samples.length;
    expect(race.player.lap).toBe(1);

    // Skipping checkpoints and crossing the line does not count.
    placePlayer(race, 0);
    race.player.nextCheckpoint = 1;
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.player.lap).toBe(1);

    // Drive through checkpoints in order.
    for (let cp = 1; cp < M; cp++) {
      placePlayer(race, cp / M);
      updateRace(race, 1 / 60, NO_INPUT);
    }
    expect(race.player.nextCheckpoint).toBe(0);
    placePlayer(race, 0);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.player.lap).toBe(2);
    expect(race.player.nextCheckpoint).toBe(1);
    expect(race.player.lastLapTime).toBeGreaterThan(0);
    void L;
  });

  it('finishes after the final lap', () => {
    const race = newRace(0);
    const M = race.track.checkpoints;
    for (let lap = 0; lap < race.track.laps; lap++) {
      for (let cp = 1; cp < M; cp++) {
        placePlayer(race, cp / M);
        updateRace(race, 1 / 60, NO_INPUT);
      }
      placePlayer(race, 0);
      updateRace(race, 1 / 60, NO_INPUT);
    }
    expect(race.player.finished).toBe(true);
    expect(race.phase).toBe('finished');
  });

  it('respawn restores the last checkpoint without granting one', () => {
    const race = newRace(1);
    const M = race.track.checkpoints;
    const L = race.samples.length;
    placePlayer(race, 1 / M);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.player.nextCheckpoint).toBe(2);
    race.player.x += 100;
    race.player.z += 100;
    respawnKart(race, race.player);
    expect(race.player.speed).toBe(0);
    expect(race.player.nextCheckpoint).toBe(2);
    expect(race.player.invulnTimer).toBeGreaterThan(0);
    const expected = pointAtProgress(race.samples, 1 / M, 0);
    expect(Math.hypot(race.player.x - expected.point.x, race.player.z - expected.point.z)).toBeLessThan(0.5);
    expect(Math.abs(race.player.progressMeters - (1 / M) * L)).toBeLessThan(1);
  });

  it('items apply, expire, and reset safely', () => {
    const race = newRace(0);
    const k = race.player;
    k.item = 'boost';
    expect(useItem(race, k)).toBe(true);
    expect(k.item).toBeNull();
    expect(k.boostTimer).toBeGreaterThan(1);
    k.item = 'shield';
    k.itemCooldown = 0;
    useItem(race, k);
    expect(k.shieldTimer).toBeGreaterThan(5);

    const victim = race.karts[0];
    const before = victim.speed = 20;
    victim.shieldTimer = 0;
    k.item = 'projectile';
    k.itemCooldown = 0;
    k.heading = Math.atan2(victim.x - k.x, victim.z - k.z);
    useItem(race, k);
    race.projectiles[0].x = victim.x;
    race.projectiles[0].z = victim.z;
    updateRace(race, 1 / 60, NO_INPUT);
    expect(victim.stunTimer).toBeGreaterThan(0.5);
    expect(victim.speed).toBeLessThan(before);
  });

  for (let ti = 0; ti < TRACKS.length; ti++) {
    it('AI finishes a full race on ' + TRACKS[ti].name, () => {
      const race = createRace({
        track: TRACKS[ti],
        kartStats: KART_ARCHETYPES[0],
        colorIndex: 0,
        difficulty: 'normal',
        seed: 12345,
      });
      let steps = 0;
      const maxSteps = 60 * 180;
      while (steps < maxSteps) {
        updateRace(race, 1 / 60, NO_INPUT);
        steps++;
        if (race.phase === 'racing') {
          const ai = race.karts.filter((k) => !k.isPlayer);
          if (ai.every((k) => k.finished)) break;
        }
      }
      const ai = race.karts.filter((k) => !k.isPlayer);
      for (const k of ai) {
        expect(k.finished, k.name + ' finished on ' + TRACKS[ti].name).toBe(true);
        expect(k.finishTime).toBeLessThan(180);
        expect(Number.isFinite(k.x) && Number.isFinite(k.z)).toBe(true);
      }
      expect(race.karts.length).toBe(4);
      void KART_COLORS;
      void getTrackSamples;
    });
  }
});
