import { TRACKS } from '../src/track/tracks';
import { clearEvents, createRace, updateRace } from '../src/game/race';
import { KART_ARCHETYPES } from '../src/game/constants';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };

for (const track of TRACKS) {
  const race = createRace({
    track,
    kartStats: KART_ARCHETYPES[0],
    colorIndex: 0,
    difficulty: 'normal',
    seed: 12345,
  });
  let steps = 0;
  let hazardHits = 0;
  let respawns = 0;
  let bumps = 0;
  while (steps < 60 * 180) {
    updateRace(race, 1 / 60, NO_INPUT);
    steps++;
    for (const e of clearEvents(race)) {
      if (e.type === 'hazard') hazardHits++;
      if (e.type === 'respawn') respawns++;
      if (e.type === 'kartBump') bumps++;
    }
    if (race.phase === 'racing') {
      const ai = race.karts.filter((k) => !k.isPlayer);
      if (ai.every((k) => k.finished)) break;
    }
  }
  const ai = race.karts.filter((k) => !k.isPlayer);
  const finished = ai.filter((k) => k.finished);
  const times = finished.map((k) => k.finishTime.toFixed(1));
  const laps = finished.map((k) => (k.bestLapTime || 0).toFixed(1));
  console.log(track.name + ': AI finished ' + finished.length + '/' + ai.length +
    ' | times ' + times.join(', ') + 's | best laps ' + laps.join(', ') + 's | hazardHits ' + hazardHits +
    ' | respawns ' + respawns + ' | bumps ' + bumps + ' | wall ' + (steps / 60).toFixed(0) + 's');
  if (finished.length !== ai.length) throw new Error('AI failed to finish on ' + track.name);
}
