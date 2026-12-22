import { TRACKS } from '../src/track/tracks';
import { clearEvents, createRace, updateRace } from '../src/game/race';
import { KART_ARCHETYPES, DIFFICULTIES } from '../src/game/constants';
import type { DifficultyKey } from '../src/game/types';
import type { KartInput } from '../src/game/physics';

const NO_INPUT: KartInput = { accelerate: false, brake: false, steer: 0, drift: false };
const difficulties: DifficultyKey[] = ['easy', 'normal', 'hard'];

interface Result {
  track: string;
  archetype: string;
  difficulty: DifficultyKey;
  finished: number;
  total: number;
  times: string[];
  laps: string[];
  hazardHits: number;
  respawns: number;
  bumps: number;
  wall: string;
  bestLap: number;
}

const results: Result[] = [];

function run(trackIndex: number, archetypeIndex: number, difficulty: DifficultyKey): Result {
  const track = TRACKS[trackIndex];
  const archetype = KART_ARCHETYPES[archetypeIndex];
  const race = createRace({
    track,
    kartStats: archetype,
    colorIndex: 0,
    difficulty,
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
  const bestLap = Math.min(...ai.map((k) => (k.bestLapTime > 0 ? k.bestLapTime : 999)));
  return {
    track: track.name,
    archetype: archetype.name,
    difficulty,
    finished: finished.length,
    total: ai.length,
    times: finished.map((k) => k.finishTime.toFixed(1)),
    laps: finished.map((k) => (k.bestLapTime || 0).toFixed(1)),
    hazardHits,
    respawns,
    bumps,
    wall: (steps / 60).toFixed(0),
    bestLap,
  };
}

// Every track with every archetype on Normal, plus Easy/Hard with the balanced kart.
for (let ti = 0; ti < TRACKS.length; ti++) {
  for (let ai = 0; ai < KART_ARCHETYPES.length; ai++) {
    results.push(run(ti, ai, 'normal'));
  }
  for (const diff of ['easy', 'hard'] as DifficultyKey[]) {
    results.push(run(ti, 0, diff));
  }
}

let failures = 0;
for (const r of results) {
  const ok = r.finished === r.total;
  console.log(
    (ok ? 'OK ' : 'FAIL ') +
      r.track + ' [' + r.difficulty + ' / ' + r.archetype + ']' +
      ': AI finished ' + r.finished + '/' + r.total +
      ' | times ' + r.times.join(', ') + 's' +
      ' | best laps ' + r.laps.join(', ') + 's' +
      ' | hazardHits ' + r.hazardHits +
      ' | respawns ' + r.respawns +
      ' | bumps ' + r.bumps +
      ' | wall ' + r.wall + 's',
  );
  if (!ok) failures++;
}

// Archetype viability per track: the slowest archetype's best AI lap stays close to the fastest.
for (const track of TRACKS) {
  const laps = KART_ARCHETYPES.map((a) => {
    const r = results.find((x) => x.track === track.name && x.archetype === a.name && x.difficulty === 'normal');
    return r ? r.bestLap : Infinity;
  });
  const fastest = Math.min(...laps);
  const slowest = Math.max(...laps);
  const spread = slowest / fastest;
  console.log('Archetype spread on ' + track.name + ': ' + spread.toFixed(2) + 'x (best lap ' + fastest.toFixed(1) + 's..' + slowest.toFixed(1) + 's)');
  if (!(spread <= 1.35)) failures++;
}

console.log('Simulations: ' + results.length + '  |  Failures: ' + failures);
if (failures > 0) throw new Error(failures + ' simulation failure(s) found.');
