import type { KartInput } from './physics';
import { clamp } from './math';

export type PressAction = 'useItem' | 'respawn' | 'pause' | 'confirm';

const PREVENT_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight',
]);

export class InputManager {
  private keys = new Set<string>();
  private touch = new Set<string>();
  private pressed = new Set<PressAction>();
  private gamepadSteer = 0;
  private gamepadAccel = false;
  private gamepadBrake = false;
  private gamepadDrift = false;
  private gamepadPrev: boolean[] = [];
  private attached = true;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
    if (PREVENT_CODES.has(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Space' || e.code === 'KeyE') this.pressed.add('useItem');
      if (e.code === 'KeyR') this.pressed.add('respawn');
      if (e.code === 'Escape' || e.code === 'KeyP') this.pressed.add('pause');
      if (e.code === 'Enter') this.pressed.add('confirm');
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.touch.clear();
  };

  setTouch(action: string, down: boolean): void {
    if (down) {
      if (action === 'item') {
        this.pressed.add('useItem');
      } else {
        this.touch.add(action);
      }
    } else {
      this.touch.delete(action);
    }
  }

  private keyDown(action: string): boolean {
    if (this.touch.has(action)) return true;
    switch (action) {
      case 'accelerate':
        return this.keys.has('KeyW') || this.keys.has('ArrowUp');
      case 'brake':
        return this.keys.has('KeyS') || this.keys.has('ArrowDown');
      case 'left':
        return this.keys.has('KeyA') || this.keys.has('ArrowLeft');
      case 'right':
        return this.keys.has('KeyD') || this.keys.has('ArrowRight');
      case 'drift':
        return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      default:
        return false;
    }
  }

  pollGamepad(): void {
    if (this.attached) {
      this.gamepadSteer = 0;
      this.gamepadAccel = false;
      this.gamepadBrake = false;
      this.gamepadDrift = false;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav || typeof nav.getGamepads !== 'function') return;
    let pad: Gamepad | null = null;
    try {
      const pads = nav.getGamepads();
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
    } catch {
      pad = null;
    }
    if (!pad) {
      this.gamepadPrev = [];
      return;
    }
    const ax = pad.axes.length > 0 ? pad.axes[0] : 0;
    this.gamepadSteer = Math.abs(ax) > 0.15 ? clamp(ax, -1, 1) : 0;
    const pressed = (i: number): boolean => {
      const b = pad.buttons[i];
      return !!b && (b.pressed || b.value > 0.45);
    };
    this.gamepadAccel = pressed(7) || pressed(0);
    this.gamepadBrake = pressed(6) || pressed(1);
    this.gamepadDrift = pressed(5) || pressed(4);
    const cur = [pressed(3), pressed(9), pressed(0), pressed(2)];
    const was = this.gamepadPrev;
    if (cur[0] && !was[0]) this.pressed.add('respawn');
    if (cur[1] && !was[1]) this.pressed.add('pause');
    if (cur[2] && !was[2]) this.pressed.add('confirm');
    if (cur[3] && !was[3]) this.pressed.add('useItem');
    this.gamepadPrev = cur;
  }

  getInput(): KartInput {
    let steer = 0;
    if (this.keyDown('left')) steer -= 1;
    if (this.keyDown('right')) steer += 1;
    if (steer === 0 && Math.abs(this.gamepadSteer) > 0.15) steer = this.gamepadSteer;
    return {
      accelerate: this.keyDown('accelerate') || this.gamepadAccel,
      brake: this.keyDown('brake') || this.gamepadBrake,
      steer: clamp(steer, -1, 1),
      drift: this.keyDown('drift') || this.gamepadDrift,
    };
  }

  consume(action: PressAction): boolean {
    if (this.pressed.has(action)) {
      this.pressed.delete(action);
      return true;
    }
    return false;
  }

  clearPressed(): void {
    this.pressed.clear();
  }

  destroy(): void {
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
