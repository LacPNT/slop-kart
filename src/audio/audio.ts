import type { SurfaceKind } from '../game/types';

function midi(n: number): number {
  return 440 * Math.pow(2, (n - 69) / 12);
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private boostOsc: OscillatorNode | null = null;
  private boostGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleSource: AudioBufferSourceNode | null = null;
  private enabled = true;
  private musicRunning = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextNoteTime = 0;
  private engineRunning = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    this.master.connect(ctx.destination);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.master);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.55;
    this.musicGain.connect(this.master);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    this.startMusic();
    this.startEngine();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.03);
    }
  }

  private startEngine(): void {
    if (!this.ctx || !this.sfxGain || this.engineRunning) return;
    const ctx = this.ctx;
    this.engineRunning = true;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 58;
    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 29;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start();
    osc2.start();
    this.engineOsc = osc;
    this.engineOsc2 = osc2;
    this.engineFilter = filter;
    this.engineGain = gain;

    // Shared noise buffer for wind and off-road rumble layers.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 650;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.sfxGain);
    windSource.start();
    this.windSource = windSource;
    this.windFilter = windFilter;
    this.windGain = windGain;

    const rumbleSource = ctx.createBufferSource();
    rumbleSource.buffer = buffer;
    rumbleSource.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 170;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumbleSource.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.sfxGain);
    rumbleSource.start();
    this.rumbleSource = rumbleSource;
    this.rumbleGain = rumbleGain;

    const boostOsc = ctx.createOscillator();
    boostOsc.type = 'sawtooth';
    boostOsc.frequency.value = 116;
    const boostGain = ctx.createGain();
    boostGain.gain.value = 0;
    boostOsc.connect(boostGain);
    boostGain.connect(this.sfxGain);
    boostOsc.start();
    this.boostOsc = boostOsc;
    this.boostGain = boostGain;
  }

  updateEngine(speedRatio: number, throttle: boolean, active: boolean, boost: boolean, surface: SurfaceKind = 'road'): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineOsc2 || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    const ratio = Math.max(0, Math.min(1.2, speedRatio));
    const load = throttle ? 1 : 0;
    const freq = 52 + ratio * 150 + load * 16 + (boost ? 20 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(320 + ratio * 900 + load * 220 + (boost ? 260 : 0), t, 0.08);
    const target = active ? 0.02 + ratio * 0.034 + load * 0.014 : 0;
    this.engineGain.gain.setTargetAtTime(target, t, 0.06);

    if (this.boostOsc && this.boostGain) {
      this.boostOsc.frequency.setTargetAtTime(freq * 2.02, t, 0.05);
      this.boostGain.gain.setTargetAtTime(active && boost ? 0.016 : 0, t, 0.08);
    }
    if (this.windGain && this.windFilter) {
      this.windFilter.frequency.setTargetAtTime(520 + ratio * 900, t, 0.1);
      const windTarget = active ? Math.min(0.06, ratio * ratio * 0.032 + (boost ? 0.018 : 0)) : 0;
      this.windGain.gain.setTargetAtTime(windTarget, t, 0.12);
    }
    if (this.rumbleGain) {
      const rumbleTarget = active && surface === 'offroad' ? 0.03 + ratio * 0.02 : 0;
      this.rumbleGain.gain.setTargetAtTime(rumbleTarget, t, 0.08);
    }
  }

  playBump(impact: number): void {
    if (!this.ctx) return;
    const amount = Math.max(0, Math.min(1, impact));
    const dur = 0.07 + amount * 0.09;
    this.tone(150 + amount * 70, dur, 'triangle', 0.03 + amount * 0.07, 72 + amount * 30);
    if (amount > 0.55) this.tone(90, dur * 1.2, 'square', 0.015 + amount * 0.035, 55);
  }

  private startMusic(): void {
    if (!this.ctx || this.musicRunning) return;
    this.musicRunning = true;
    this.nextNoteTime = this.ctx.currentTime + 0.15;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 90);
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || ctx.state !== 'running') return;
    const stepDur = 0.16;
    const bass = [45, 0, 45, 0, 52, 0, 45, 0, 48, 0, 48, 0, 50, 0, 52, 0, 45, 0, 45, 0, 52, 0, 55, 0, 53, 0, 52, 0, 50, 0, 48, 0];
    const lead = [69, 0, 72, 0, 76, 0, 72, 0, 74, 0, 72, 0, 69, 0, 0, 0, 69, 0, 72, 0, 76, 0, 79, 0, 77, 0, 76, 0, 74, 0, 72, 0];
    while (this.nextNoteTime < ctx.currentTime + 0.28) {
      const i = this.musicStep % 32;
      if (bass[i] > 0) this.scheduleNote(midi(bass[i]), 0.24, this.nextNoteTime, 'triangle', 0.06);
      if (lead[i] > 0) this.scheduleNote(midi(lead[i]), 0.15, this.nextNoteTime, 'square', 0.022);
      this.musicStep++;
      this.nextNoteTime += stepDur;
    }
  }

  private scheduleNote(freq: number, dur: number, time: number, type: OscillatorType, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.07, freqEnd?: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  play(name: string): void {
    if (!this.ctx) return;
    switch (name) {
      case 'countdown':
        this.tone(440, 0.16, 'square', 0.06);
        break;
      case 'go':
        this.tone(880, 0.34, 'square', 0.08);
        this.tone(1320, 0.3, 'triangle', 0.045);
        break;
      case 'pickup':
        this.tone(620, 0.09, 'triangle', 0.07, 980);
        break;
      case 'use':
        this.tone(520, 0.18, 'sawtooth', 0.045, 880);
        break;
      case 'driftboost':
        this.tone(380, 0.2, 'sawtooth', 0.05, 920);
        break;
      case 'boostpad':
        this.tone(480, 0.22, 'triangle', 0.055, 1100);
        break;
      case 'hit':
        this.tone(170, 0.28, 'square', 0.08, 55);
        break;
      case 'trap':
        this.tone(140, 0.24, 'sawtooth', 0.07, 60);
        break;
      case 'shieldblock':
        this.tone(760, 0.16, 'sine', 0.07, 320);
        break;
      case 'lap':
        this.tone(880, 0.11, 'square', 0.06);
        this.tone(1100, 0.2, 'triangle', 0.055, undefined, 0.09);
        break;
      case 'final':
        this.tone(660, 0.11, 'square', 0.06);
        this.tone(880, 0.11, 'square', 0.06, undefined, 0.1);
        this.tone(1320, 0.26, 'triangle', 0.06, undefined, 0.2);
        break;
      case 'finish':
        this.tone(660, 0.13, 'square', 0.07);
        this.tone(880, 0.13, 'square', 0.07, undefined, 0.13);
        this.tone(1100, 0.13, 'square', 0.07, undefined, 0.26);
        this.tone(1320, 0.4, 'triangle', 0.07, undefined, 0.39);
        break;
      case 'respawn':
        this.tone(320, 0.2, 'sine', 0.045, 150);
        break;
      case 'click':
        this.tone(640, 0.05, 'triangle', 0.04);
        break;
      default:
        break;
    }
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.engineOsc?.stop();
      this.engineOsc2?.stop();
      this.boostOsc?.stop();
      this.windSource?.stop();
      this.rumbleSource?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
