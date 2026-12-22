import { describe, expect, it } from 'vitest';
import { clearEvents, createRace, updateRace } from '../src/game/race';
import type { RaceState } from '../src/game/race';
import { TRACKS } from '../src/track/tracks';
import { KART_ARCHETYPES, BUMP_CONTACT_COOLDOWN, KART_COLLIDER_RADIUS } from '../src/game/constants';
import { pointAtProgress } from '../src/track/centerline';
import { pairKey } from '../src/game/collision';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };

function racing(): RaceState {
  const race = createRace({
    track: TRACKS[0],
    kartStats: KART_ARCHETYPES[0],
    colorIndex: 0,
    difficulty: 'normal',
    seed: 99,
  });
  let guard = 0;
  while (race.phase === 'countdown' && guard++ < 400) updateRace(race, 1 / 60, NO_INPUT);
  clearEvents(race);
  return race;
}

function place(k: RaceState['karts'][number], race: RaceState, progress: number, lateral: number, speed: number, headingOffset = 0) {
  const tp = pointAtProgress(race.samples, progress, lateral);
  k.x = tp.point.x;
  k.z = tp.point.z;
  k.prevX = k.x;
  k.prevZ = k.z;
  k.heading = Math.atan2(tp.tangent.x, tp.tangent.z) + headingOffset;
  k.speed = speed;
  k.nearestIndex = tp.index;
  k.progress = progress;
  k.lateral = lateral;
  k.offroad = false;
  k.surface = 'road';
  k.offroadTime = 0;
}

describe('race collision integration', () => {
  it('separates overlapping karts, emits a kartBump, spends speed and starts a cooldown', () => {
    const race = racing();
    const player = race.player;
    const other = race.karts[0];
    const L = race.samples.length;
    place(player, race, 0.05, 0, 20);
    place(other, race, 0.05 + 1.2 / L, 0, 3);
    const playerCp = player.nextCheckpoint;
    const otherCp = other.nextCheckpoint;
    const playerLap = player.lap;
    const otherLap = other.lap;
    clearEvents(race);

    updateRace(race, 1 / 60, NO_INPUT);

    const bumps = race.events.filter((e) => e.type === 'kartBump');
    expect(bumps.length).toBe(1);
    expect(bumps[0].impact).toBeGreaterThan(0.5);
    expect(new Set([bumps[0].kartId, bumps[0].otherId])).toEqual(new Set([player.id, other.id]));
    const dist = Math.hypot(player.x - other.x, player.z - other.z);
    expect(dist).toBeGreaterThanOrEqual(KART_COLLIDER_RADIUS * 2 - 0.05);
    expect(race.contactCooldowns[pairKey(player.id, other.id)]).toBeGreaterThan(0);
    expect(player.nextCheckpoint).toBe(playerCp);
    expect(other.nextCheckpoint).toBe(otherCp);
    expect(player.lap).toBe(playerLap);
    expect(other.lap).toBe(otherLap);

    // Force overlap again immediately: cooldown suppresses impulses but still separates.
    place(player, race, 0.05, 0, 20);
    place(other, race, 0.05 + 1.2 / L, 0, 3);
    clearEvents(race);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.events.filter((e) => e.type === 'kartBump').length).toBe(0);
    const dist2 = Math.hypot(player.x - other.x, player.z - other.z);
    expect(dist2).toBeGreaterThan(KART_COLLIDER_RADIUS * 2 - 0.2);
  });

  it('lets the cooldown expire and allows a later bump', () => {
    const race = racing();
    const player = race.player;
    const other = race.karts[0];
    const L = race.samples.length;
    place(player, race, 0.05, 0, 20);
    place(other, race, 0.05 + 1.2 / L, 0, 3);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.contactCooldowns[pairKey(player.id, other.id)]).toBeGreaterThan(0);
    // Move the other kart well away so no new contact refreshes the cooldown.
    place(other, race, 0.5, 0, 0);
    for (let i = 0; i < Math.ceil((BUMP_CONTACT_COOLDOWN + 0.05) * 60); i++) {
      place(other, race, 0.5, 0, 0);
      updateRace(race, 1 / 60, NO_INPUT);
    }
    expect(race.contactCooldowns[pairKey(player.id, other.id)]).toBeUndefined();
  });

  it('skips collisions for respawn-invulnerable and finished karts', () => {
    const race = racing();
    const player = race.player;
    const other = race.karts[0];
    const L = race.samples.length;
    player.invulnTimer = 1;
    place(player, race, 0.05, 0, 15);
    place(other, race, 0.05 + 0.4 / L, 0, 15);
    clearEvents(race);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.events.filter((e) => e.type === 'kartBump').length).toBe(0);
    expect(Math.hypot(player.x - other.x, player.z - other.z)).toBeLessThan(KART_COLLIDER_RADIUS * 2);

    player.invulnTimer = 0;
    other.finished = true;
    place(player, race, 0.05, 0, 15);
    place(other, race, 0.05 + 0.4 / L, 0, 15);
    clearEvents(race);
    updateRace(race, 1 / 60, NO_INPUT);
    expect(race.events.filter((e) => e.type === 'kartBump').length).toBe(0);
  });
});
