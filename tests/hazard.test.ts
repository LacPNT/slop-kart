import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/track/tracks';
import { hazardLateralAt, hazardPointAt } from '../src/track/hazards';
import { clearEvents, createRace, updateRace } from '../src/game/race';
import { pointAtProgress } from '../src/track/centerline';
import { KART_ARCHETYPES } from '../src/game/constants';
import type { RaceState } from '../src/game/race';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };

function startRace(): RaceState {
  const race = createRace({
    track: TRACKS[0],
    kartStats: KART_ARCHETYPES[0],
    colorIndex: 0,
    difficulty: 'normal',
    seed: 7,
  });
  let guard = 0;
  while (race.phase === 'countdown' && guard++ < 400) updateRace(race, 1 / 60, NO_INPUT);
  clearEvents(race);
  return race;
}

function placeOnHazard(race: RaceState, time: number): void {
  const hazard = race.hazards[0];
  const hp = hazardPointAt(race.samples, hazard.def, time);
  const tp = pointAtProgress(race.samples, hazard.def.progress, hp.lateral);
  const k = race.player;
  k.x = tp.point.x;
  k.y = tp.point.y;
  k.z = tp.point.z;
  k.heading = Math.atan2(tp.tangent.x, tp.tangent.z);
  k.speed = 15;
  k.nearestIndex = tp.index;
  k.progress = hazard.def.progress;
  k.lateral = hp.lateral;
  k.offroadTime = 0;
  k.hazardCooldown = 0;
}

describe('dynamic hazards', () => {
  it('sweeps laterally on a fixed period', () => {
    const h = { progress: 0.2, lateral: 0, amplitude: 2.5, period: 4, phase: 0, radius: 1.4 };
    expect(hazardLateralAt(h, 0)).toBeCloseTo(0, 6);
    expect(hazardLateralAt(h, 1)).toBeCloseTo(2.5, 6);
    expect(hazardLateralAt(h, 3)).toBeCloseTo(-2.5, 6);
    expect(hazardLateralAt(h, 4)).toBeCloseTo(hazardLateralAt(h, 0), 6);
    expect(hazardLateralAt({ ...h, lateral: 1, phase: 0.25 }, 0)).toBeCloseTo(3.5, 6);
  });

  it('slows a kart on contact, emits an event, and respects its cooldown', () => {
    const race = startRace();
    const step = 1 / 60;
    placeOnHazard(race, race.time + step);
    updateRace(race, step, NO_INPUT);
    const events = clearEvents(race);
    expect(events.some((e) => e.type === 'hazard')).toBe(true);
    expect(race.player.slowTimer).toBeGreaterThan(0.9);
    expect(race.player.hazardCooldown).toBeGreaterThan(1);

    placeOnHazard(race, race.time + step);
    race.player.hazardCooldown = 1.2;
    updateRace(race, step, NO_INPUT);
    expect(clearEvents(race).some((e) => e.type === 'hazard')).toBe(false);
  });

  it('a bubble shield absorbs a sweeper hit', () => {
    const race = startRace();
    const step = 1 / 60;
    placeOnHazard(race, race.time + step);
    race.player.shieldTimer = 5;
    updateRace(race, step, NO_INPUT);
    const events = clearEvents(race);
    expect(events.some((e) => e.type === 'shieldblock')).toBe(true);
    expect(race.player.shieldTimer).toBe(0);
    expect(race.player.slowTimer).toBe(0);
  });
});
