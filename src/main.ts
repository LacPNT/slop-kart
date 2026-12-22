import './style.css';
import { Game } from './game/Game';
import { UI } from './ui/ui';

let game: Game | null = null;

const ui = new UI({
  onSelectionChange: (sel) => game?.handleSelectionChange(sel),
  onStart: () => game?.startRaceFromUI(),
  onResume: () => game?.resumeGame(),
  onRestart: () => game?.restartRace(),
  onQuit: () => game?.toMenu(),
  onAgain: () => game?.restartRace(),
  onSetup: () => game?.toMenu(),
  onTouch: (action, down) => game?.handleTouch(action, down),
  onUserGesture: () => game?.handleUserGesture(),
});

window.addEventListener('error', (event) => {
  const msg = event.error instanceof Error ? event.error.message : event.message;
  console.error('Slop Kart runtime error:', event.error || event.message);
  ui.showFallback('Runtime error: ' + msg);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  console.error('Slop Kart unhandled rejection:', reason);
  ui.showFallback('Runtime error: ' + (reason instanceof Error ? reason.message : String(reason)));
});

function boot(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    ui.showFallback('The game canvas element is missing.');
    return;
  }
  try {
    if (!window.WebGL2RenderingContext) {
      throw new Error('WebGL 2 is not supported in this browser.');
    }
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) {
      throw new Error('A WebGL 2 context could not be created.');
    }
    game = new Game(canvas, ui);
  } catch (err) {
    console.error(err);
    const message = err instanceof Error ? err.message : 'Could not start the 3D renderer.';
    ui.showFallback(
      'Slop Kart could not start the 3D renderer (' + message + '). Try a current version of Chrome, Firefox, Edge, or Safari with hardware acceleration enabled.',
    );
  }
}

boot();
