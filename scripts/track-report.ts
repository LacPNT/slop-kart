import { TRACKS } from '../src/track/tracks';
import { analyzeTrack, sampleCountFor } from '../src/track/metrics';
import { buildCenterline } from '../src/track/centerline';

let failures = 0;
for (const track of TRACKS) {
  const samples = buildCenterline(track.points, track.width, sampleCountFor(track));
  const a = analyzeTrack(track);
  const cp = a.checkpointSpacing;
  console.log('');
  console.log('Track: ' + track.name + ' (' + track.difficulty + ')');
  console.log('Identity: ' + track.design.identity);
  console.log('Length: ' + a.length.toFixed(0) + 'm  |  Width: ' + a.width + 'm  |  Target lap: ' + track.design.targetLapSeconds + 's');
  console.log('Major corners: ' + a.majorCornerCount + '  |  Tightest radius: ' + a.minRadius.toFixed(1) + 'm  |  Full-throttle: ' + Math.round(a.fullThrottleRatio * 100) + '%');
  console.log('Corners: ' + a.corners.map((c) => c.progress.toFixed(2) + ' ' + c.direction + ' r' + c.radius.toFixed(0)).join(', '));
  console.log('Passing zones: ' + a.passingZoneCount + '  |  Longest straight: ' + Math.max(0, ...a.passingZones.map((p) => p.length)).toFixed(0) + 'm');
  console.log('Checkpoint spacing: ' + cp.min.toFixed(0) + 'm (min/avg/max identical at ' + track.checkpoints + ' gates)');
  console.log('Min section separation: ' + a.minLaneSeparation.toFixed(1) + 'm');
  console.log('Items/boosts/hazards outside road: ' + a.placements.itemBoxesOutside + '/' + a.placements.boostPadsOutside + '/' + a.placements.hazardsOutside);
  console.log('Boost pads before sharp corners: ' + a.placements.boostPadsBeforeSharpCorner + '  |  Pickup overlaps: ' + a.placements.overlappingPickups);
  console.log('Landmarks: ' + track.landmarks.map((l) => l.kind + '@' + l.progress.toFixed(2)).join(', '));
  console.log('Hazards: ' + track.hazards.map((h) => 'amp ' + h.amplitude + 'm / ' + h.period + 's @' + h.progress.toFixed(2)).join(', '));
  console.log('Sampled nodes: ' + samples.count);
  console.log('Issues: ' + (a.issues.length ? a.issues.join('; ') : 'none'));
  failures += a.issues.length;
}
if (failures > 0) {
  throw new Error(failures + ' track issue(s) found.');
}
