import * as THREE from 'three';
import type { DifficultyKey, QualityLevel, TrackDefinition } from './types';
import {
  FIXED_STEP,
  ITEM_DEFS,
  KART_ARCHETYPES,
  KART_COLORS,
  MAX_FRAME_DELTA,
  MAX_STEPS_PER_FRAME,
  QUALITY_PIXEL_RATIO,
} from './constants';
import { clamp, normalizeAngle } from './math';
import { clearEvents, createRace, getTrackSamples, respawnKart, updateRace } from './race';
import type { RaceState } from './race';
import { cameraDistance, cameraLookAhead, createSpeedFeelState, speedFov, updateSpeedFeel } from './speedFeel';
import type { SpeedFeelState } from './speedFeel';
import { SpeedStreaks } from '../rendering/speedStreaks';
import { InputManager } from './input';
import { AudioManager } from '../audio/audio';
import { buildTrackVisuals } from '../rendering/trackBuilder';
import { buildKartModel } from '../entities/kartModel';
import type { KartModel } from '../entities/kartModel';
import { ParticlePool } from '../entities/particles';
import { TRACKS, getTrack } from '../track/tracks';
import { SaveStore, createDefaultSave, recordKey } from '../persistence/storage';
import type { SaveData, Settings } from '../persistence/storage';
import type { TrackVisuals } from '../rendering/trackBuilder';
import type { UI, UISelection } from '../ui/ui';
import { getBranchSamples, nearestOnTrack } from '../track/centerline';

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private ui: UI;
  private input = new InputManager();
  private audio = new AudioManager();
  private store = new SaveStore();
  private save: SaveData;
  private settings: Settings;
  private mode: 'menu' | 'race' = 'menu';
  private paused = false;
  private race: RaceState | null = null;
  private trackVisuals: TrackVisuals | null = null;
  private kartModels = new Map<number, KartModel>();
  private prevHeadings = new Map<number, number>();
  private particles: ParticlePool | null = null;
  private speedStreaks: SpeedStreaks | null = null;
  private speedFeel: SpeedFeelState = createSpeedFeelState();
  private previewBounds = { cx: 0, cy: 2, cz: 0, radius: 160 };
  private accumulator = 0;
  private lastFrame = performance.now();
  private elapsed = 0;
  private emitAcc = 0;
  private cameraPos = new THREE.Vector3(0, 50, 150);
  private cameraLook = new THREE.Vector3(0, 0, 0);
  private cameraRoll = 0;
  private goTimer = 0;
  private shake = 0;
  private resultsTimer = -1;
  private resultsShown = false;
  private finishRecorded = false;
  private finishBestMs: number | null = null;
  private newRecord = false;
  private minimapFrame = 0;

  constructor(canvas: HTMLCanvasElement, ui: UI) {
    this.ui = ui;
    this.save = this.store.load();
    this.settings = { ...createDefaultSave().settings, ...this.save.settings };
    if (!TRACKS.some((t) => t.id === this.settings.trackId)) this.settings.trackId = 'sunburst';
    if (!KART_ARCHETYPES.some((k) => k.id === this.settings.kartId)) this.settings.kartId = 'balanced';
    if (this.settings.colorIndex < 0 || this.settings.colorIndex >= KART_COLORS.length) this.settings.colorIndex = 0;
    this.save.settings = { ...this.settings };
    ui.setSelection(this.settings);
    ui.setBestTime(this.getBestMs(), this.settings.difficulty);
    this.audio.setEnabled(this.settings.sound);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x0d0f1e, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.applyRendererQuality();
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 900);

    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    this.ui.showMenu();
    this.buildPreview();
    this.lastFrame = performance.now();
    this.renderer.setAnimationLoop(this.frame);
  }

  // ---------- Public callbacks ----------

  public handleUserGesture(): void {
    this.audio.unlock();
  }

  public handleTouch(action: string, down: boolean): void {
    this.input.setTouch(action, down);
  }

  public handleSelectionChange(sel: UISelection): void {
    const prevTrack = this.settings.trackId;
    const prevQuality = this.settings.quality;
    const prevReduced = this.settings.reducedEffects;
    this.settings = { ...this.settings, ...sel };
    this.save.settings = { ...this.settings };
    this.store.save(this.save);
    this.audio.setEnabled(this.settings.sound);
    if (this.mode === 'menu') {
      if (prevTrack !== this.settings.trackId || prevQuality !== this.settings.quality || prevReduced !== this.settings.reducedEffects) {
        this.applyRendererQuality();
        this.buildPreview();
      }
      this.ui.setBestTime(this.getBestMs(), this.settings.difficulty);
    }
  }

  public startRaceFromUI(): void {
    this.audio.unlock();
    this.startRace();
  }

  public restartRace(): void {
    this.startRace();
  }

  public resumeGame(): void {
    if (this.mode !== 'race' || !this.paused) return;
    this.paused = false;
    this.ui.setPaused(false);
    this.ui.setTouchVisible(true);
    this.lastFrame = performance.now();
    this.accumulator = 0;
    this.input.clearPressed();
  }

  public pauseGame(): void {
    if (this.mode !== 'race' || this.paused || !this.race || this.race.phase === 'finished') return;
    this.paused = true;
    this.ui.setPaused(true);
    this.ui.setTouchVisible(false);
    this.ui.setBoostVignette(false);
    this.speedStreaks?.update(this.camera, false, 0, 0, 0);
    this.audio.updateEngine(0, false, false, false);
    this.input.clearPressed();
  }

  public toMenu(): void {
    this.mode = 'menu';
    this.race = null;
    this.paused = false;
    this.resultsShown = false;
    this.resultsTimer = -1;
    this.finishRecorded = false;
    this.ui.hideResults();
    this.ui.setPaused(false);
    this.ui.hideHud();
    this.ui.hideCountdown();
    this.ui.setTouchVisible(false);
    this.ui.setBoostVignette(false);
    this.ui.showMenu();
    this.audio.updateEngine(0, false, false, false);
    this.input.clearPressed();
    this.buildPreview();
    this.lastFrame = performance.now();
  }

  // ---------- Setup ----------

  private getBestMs(): number | null {
    const rec = this.save.records[recordKey(this.settings.trackId, this.settings.difficulty)];
    return rec ? rec.bestTimeMs : null;
  }

  private applyRendererQuality(): void {
    const q: QualityLevel = this.settings.quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_PIXEL_RATIO[q]));
    this.renderer.setSize(window.innerWidth, Math.max(1, window.innerHeight), false);
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_PIXEL_RATIO[this.settings.quality]));
    this.renderer.setSize(window.innerWidth, Math.max(1, window.innerHeight), false);
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      this.pauseGame();
    } else {
      this.lastFrame = performance.now();
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.renderer.setAnimationLoop(null);
    this.ui.showFallback('The graphics context was lost. Reload the page to restart Slop Kart.');
  };

  private onContextRestored = (): void => {
    window.location.reload();
  };

  private buildPreview(): void {
    const track = getTrack(this.settings.trackId);
    this.buildSceneForTrack(track);
    const samples = getTrackSamples(track);
    const b = samples.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const cy = Math.max(2, (b.minY + b.maxY) * 0.35);
    const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    this.previewBounds = { cx, cy, cz, radius: span * 0.8 + 28 };
    this.ui.setBestTime(this.getBestMs(), this.settings.difficulty);
  }

  private buildSceneForTrack(track: TrackDefinition): void {
    if (this.trackVisuals) {
      this.trackVisuals.dispose();
      this.trackVisuals = null;
    }
    for (const model of this.kartModels.values()) model.dispose();
    this.kartModels.clear();
    this.prevHeadings.clear();
    this.particles?.dispose();
    this.particles = null;
    this.speedStreaks?.dispose();
    this.speedStreaks = null;

    const scene = new THREE.Scene();
    const theme = track.theme;
    const samples = getTrackSamples(track);
    const isSpace = track.mode === 'space';
    scene.background = new THREE.Color(theme.sky);
    scene.fog = isSpace ? new THREE.Fog(theme.fog, 320, 900) : new THREE.Fog(theme.fog, 150, 430);
    const hemi = new THREE.HemisphereLight(theme.hemisphere, theme.ground, theme.scenery === 'neon' || isSpace ? 1.15 : 0.95);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(theme.sun, theme.scenery === 'neon' || isSpace ? 1.0 : 1.35);
    dir.position.set(70, 130, 45);
    const shadows = this.settings.quality !== 'low' && !isSpace;
    dir.castShadow = shadows;
    if (shadows) {
      const size = this.settings.quality === 'high' ? 2048 : 1024;
      dir.shadow.mapSize.set(size, size);
      const cam = dir.shadow.camera as THREE.OrthographicCamera;
      const b = samples.bounds;
      const extent = Math.max(150, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 0.62);
      cam.left = -extent;
      cam.right = extent;
      cam.top = extent;
      cam.bottom = -extent;
      cam.near = 10;
      cam.far = 620;
      dir.shadow.bias = -0.0006;
      cam.updateProjectionMatrix();
    }
    scene.add(dir);
    scene.add(dir.target);
    const visuals = buildTrackVisuals(track, samples, this.settings.quality, this.settings.reducedEffects);
    this.trackVisuals = visuals;
    scene.add(visuals.group);
    const particles = new ParticlePool(this.settings.reducedEffects ? 80 : this.settings.quality === 'low' ? 140 : 260);
    this.particles = particles;
    scene.add(particles.points);
    const streaks = new SpeedStreaks(this.settings.quality === 'low' ? 24 : 44);
    this.speedStreaks = streaks;
    scene.add(streaks.object);
    this.scene = scene;
  }

  private getPlayerModel(): KartModel | undefined {
    if (!this.race) return undefined;
    return this.kartModels.get(this.race.player.id);
  }

  // ---------- Race lifecycle ----------

  private startRace(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();

    const sel = this.ui.getSelection();
    this.settings = { ...this.settings, ...sel };
    this.save.settings = { ...this.settings };
    this.store.save(this.save);
    this.audio.unlock();
    this.audio.setEnabled(this.settings.sound);

    const track = getTrack(this.settings.trackId);
    const stats = KART_ARCHETYPES.find((a) => a.id === this.settings.kartId) ?? KART_ARCHETYPES[0];
    this.buildSceneForTrack(track);
    const seed = (((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 1e9)) >>> 0) || 1;
    const race = createRace({
      track,
      kartStats: stats,
      colorIndex: this.settings.colorIndex,
      difficulty: this.settings.difficulty,
      seed,
    });
    this.race = race;
    this.speedFeel = createSpeedFeelState();
    updateSpeedFeel(this.speedFeel, {
      speed: 0,
      maxSpeed: race.player.stats.maxSpeed,
      maxAccel: race.player.stats.accel,
      boosting: false,
      surface: 'road',
      dt: 1 / 60,
      reducedEffects: this.settings.reducedEffects,
    });

    for (const k of race.karts) {
      const model = buildKartModel(k.color);
      model.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.castShadow = this.settings.quality !== 'low';
      });
      model.shield.castShadow = false;
      model.flame.castShadow = false;
      model.contactShadow.castShadow = false;
      model.group.rotation.order = 'YXZ';
      model.group.position.set(k.x, k.y, k.z);
      model.group.rotation.set(-k.pitch, k.heading, k.roll);
      this.scene.add(model.group);
      this.kartModels.set(k.id, model);
      this.prevHeadings.set(k.id, k.heading);
    }

    this.mode = 'race';
    this.paused = false;
    this.resultsShown = false;
    this.resultsTimer = -1;
    this.finishRecorded = false;
    this.finishBestMs = null;
    this.newRecord = false;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.emitAcc = 0;
    this.goTimer = 0;
    this.shake = 0;
    this.minimapFrame = 0;
    this.input.clearPressed();

    this.ui.hideMenu();
    this.ui.hideResults();
    this.ui.setPaused(false);
    this.ui.showHud();
    this.ui.setTouchVisible(true);
    this.ui.setBoostVignette(false);
    this.ui.showCountdown('3');
    this.audio.play('countdown');

    this.syncKartModels(race, 0);
    this.updateCamera(race, 0, true);
    this.animateTrackVisuals(0, race);
    this.syncHud(race);
  }

  private recordFinish(race: RaceState): void {
    const player = race.player;
    const totalMs = Math.max(1, Math.round(player.finishTime * 1000));
    const lapMs = Math.max(1, Math.round(player.bestLapTime * 1000));
    const key = recordKey(race.track.id, race.difficulty);
    const prev = this.save.records[key];
    if (!prev || totalMs < prev.bestTimeMs) {
      this.save.records[key] = {
        bestTimeMs: totalMs,
        bestLapMs: prev ? Math.min(prev.bestLapMs || lapMs, lapMs) : lapMs,
      };
      this.newRecord = true;
    } else {
      this.save.records[key] = {
        bestTimeMs: prev.bestTimeMs,
        bestLapMs: Math.min(prev.bestLapMs || lapMs, lapMs),
      };
      this.newRecord = false;
    }
    this.store.save(this.save);
    this.finishBestMs = this.save.records[key].bestTimeMs;
    this.finishRecorded = true;
    this.resultsTimer = 0.95;
    this.ui.setTouchVisible(false);
  }

  private showResultsScreen(race: RaceState): void {
    this.resultsShown = true;
    this.ui.hideHud();
    this.ui.setTouchVisible(false);
    const rows = race.karts
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((k) => ({
        position: k.position,
        name: k.name,
        isPlayer: k.isPlayer,
        color: k.color,
        timeSec: k.finished ? k.finishTime : null,
        finished: k.finished,
      }));
    this.ui.showResults({
      trackName: race.track.name,
      difficulty: race.difficulty,
      position: race.player.position,
      totalSec: race.player.finishTime,
      bestLapSec: race.player.bestLapTime,
      rows,
      bestTimeMs: this.finishBestMs,
      newRecord: this.newRecord,
    });
  }

  // ---------- Frame loop ----------

  private frame = (): void => {
    const now = performance.now();
    let dt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > MAX_FRAME_DELTA) dt = MAX_FRAME_DELTA;
    this.elapsed += dt;
    this.input.pollGamepad();

    if (this.mode === 'menu') {
      if (this.input.consume('confirm')) {
        this.audio.unlock();
        this.startRace();
        return;
      }
      this.renderPreview(dt);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const race = this.race;
    if (!race) {
      this.toMenu();
      return;
    }

    if (this.paused) {
      if (this.input.consume('pause')) {
        this.resumeGame();
        return;
      }
      this.animateTrackVisuals(dt, race);
      this.speedStreaks?.update(this.camera, false, 0, 0, dt);
      this.ui.setBoostVignette(false);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.input.consume('pause') && race.phase !== 'finished' && !this.resultsShown) {
      this.pauseGame();
      return;
    }

    const playerInput = this.input.getInput();

    if (race.phase === 'countdown' || race.phase === 'racing') {
      this.accumulator += dt;
      let usePressed = this.input.consume('useItem');
      let respawnPressed = this.input.consume('respawn');
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
        if (respawnPressed && race.phase === 'racing') {
          respawnKart(race, race.player);
          respawnPressed = false;
        }
        updateRace(race, FIXED_STEP, playerInput, usePressed);
        usePressed = false;
        this.accumulator -= FIXED_STEP;
        steps++;
      }
      if (steps >= MAX_STEPS_PER_FRAME) this.accumulator = 0;
      this.processEvents(race);
    }

    if (race.phase === 'finished') {
      if (!this.finishRecorded) {
        this.recordFinish(race);
        this.audio.updateEngine(0, false, false, false);
      }
      if (!this.resultsShown) {
        this.resultsTimer -= dt;
        if (this.resultsTimer <= 0) this.showResultsScreen(race);
      }
    }

    if (this.goTimer > 0) {
      this.goTimer -= dt;
      if (this.goTimer <= 0 && race.phase === 'racing') this.ui.hideCountdown();
    }

    const playerKart = race.player;
    const ignition = updateSpeedFeel(this.speedFeel, {
      speed: playerKart.speed,
      maxSpeed: playerKart.stats.maxSpeed,
      maxAccel: playerKart.stats.accel,
      boosting: playerKart.boostTimer > 0,
      surface: playerKart.surface,
      dt,
      reducedEffects: this.settings.reducedEffects,
    });
    if (ignition && !this.settings.reducedEffects) {
      this.shake = Math.max(this.shake, 0.1);
    }

    this.syncKartModels(race, dt);
    this.updateCamera(race, dt, false);
    const streaksActive = race.phase === 'racing' && !this.resultsShown && !this.settings.reducedEffects;
    this.speedStreaks?.update(
      this.camera,
      streaksActive,
      this.speedFeel.smoothSpeedRatio,
      this.speedFeel.boostStrength,
      dt,
    );
    const vignetteOn = streaksActive && (playerKart.boostTimer > 0 || this.speedFeel.boostStrength > 0.2 || this.speedFeel.smoothSpeedRatio > 0.84);
    this.ui.setBoostVignette(vignetteOn);
    this.animateTrackVisuals(dt, race);
    this.emitParticles(race, dt);
    this.particles?.update(dt);
    this.syncHud(race);

    const active = race.phase !== 'finished' && !this.resultsShown && !this.paused;
    if (active) {
      this.updateEngineAudio(race, playerInput);
    } else if (race.phase === 'finished') {
      this.audio.updateEngine(0, false, false, false);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private renderPreview(dt: number): void {
    const tb = this.previewBounds;
    const ang = this.elapsed * 0.085;
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(
      tb.cx + Math.cos(ang) * tb.radius,
      58 + tb.cy + Math.sin(this.elapsed * 0.12) * 8,
      tb.cz + Math.sin(ang) * tb.radius,
    );
    this.camera.lookAt(tb.cx, tb.cy, tb.cz);
    this.animateTrackVisuals(dt, null);
    this.particles?.update(dt);
    this.speedStreaks?.update(this.camera, false, 0, 0, dt);
    this.ui.setBoostVignette(false);
  }

  // ---------- Per-frame systems ----------

  private processEvents(race: RaceState): void {
    const events = clearEvents(race);
    const player = race.player;
    for (const e of events) {
      switch (e.type) {
        case 'countdown':
          this.ui.showCountdown(String(e.value));
          this.audio.play('countdown');
          break;
        case 'go':
          this.ui.showCountdown('GO!');
          this.goTimer = 0.9;
          this.audio.play('go');
          break;
        case 'lap':
          if (e.kartId === player.id) {
            const nextLap = e.value ?? player.lap;
            if (nextLap >= race.track.laps) {
              this.ui.showToast('FINAL LAP!');
              this.audio.play('final');
            } else {
              this.ui.showToast('LAP ' + nextLap);
              this.audio.play('lap');
            }
          }
          break;
        case 'respawn':
          if (e.kartId === player.id) this.audio.play('respawn');
          break;
        case 'pickup':
          if (e.kartId === player.id && e.item) {
            this.audio.play('pickup');
            this.ui.showToast(ITEM_DEFS[e.item].name.toUpperCase());
          }
          break;
        case 'use':
          if (e.kartId === player.id) this.audio.play('use');
          break;
        case 'driftboost':
          if (e.kartId === player.id) this.audio.play('driftboost');
          break;
        case 'boostpad':
          if (e.kartId === player.id) this.audio.play('boostpad');
          break;
        case 'hit':
          if (e.kartId === player.id) {
            this.audio.play(e.text === 'trap' ? 'trap' : 'hit');
            this.shake = this.settings.reducedEffects ? 0 : 0.55;
            this.ui.showToast(e.text === 'trap' ? 'SLICKED!' : 'OUCH!');
          }
          break;
        case 'hazard':
          if (e.kartId === player.id) {
            this.audio.play('hit');
            this.shake = this.settings.reducedEffects ? 0 : 0.45;
            this.ui.showToast('SWEPT!');
          }
          break;
        case 'shieldblock':
          if (e.kartId === player.id) {
            this.audio.play('shieldblock');
            this.ui.showToast('BLOCKED!');
          }
          break;
        case 'finish':
          if (e.kartId === player.id) this.audio.play('finish');
          break;
        case 'kartBump': {
          const involvesPlayer = e.kartId === player.id || e.otherId === player.id;
          if (involvesPlayer) {
            const impact = e.impact ?? 0;
            this.audio.playBump(impact);
            if (!this.settings.reducedEffects) {
              this.shake = Math.max(this.shake, impact * 0.18);
              if (this.particles && e.x !== undefined && e.z !== undefined) {
                for (let n = 0; n < 5; n++) {
                  this.particles.spawn(
                    e.x + (Math.random() - 0.5) * 0.8,
                    (e.y ?? player.y) + 0.45 + Math.random() * 0.5,
                    e.z + (Math.random() - 0.5) * 0.8,
                    (Math.random() - 0.5) * 3.2,
                    0.5 + Math.random() * 1.4,
                    (Math.random() - 0.5) * 3.2,
                    new THREE.Color(0xffe08a),
                    0.32,
                  );
                }
              }
            }
          }
          break;
        }
        default:
          break;
      }
    }
  }

  private updateEngineAudio(race: RaceState, playerInput: { accelerate: boolean; brake: boolean; steer: number; drift: boolean }): void {
    const k = race.player;
    const ratio = Math.abs(k.speed) / k.stats.maxSpeed;
    this.audio.updateEngine(ratio, playerInput.accelerate, true, k.boostTimer > 0, k.surface);
    void race;
  }

  private syncHud(race: RaceState): void {
    const k = race.player;
    const lapTime = k.finished ? k.lastLapTime : Math.max(0, race.time - k.lapStartTime);
    this.ui.updateHud({
      lap: k.lap,
      laps: race.track.laps,
      time: race.time,
      lapTime,
      position: k.position,
      totalKarts: race.karts.length,
      speedKmh: Math.abs(k.speed) * 3.6,
      item: k.item,
      driftCharge: k.driftCharge,
      drifting: k.drifting,
    });
    this.minimapFrame++;
    if (this.minimapFrame % 2 === 0 || race.phase !== 'racing') {
      this.ui.drawMinimap(
        race.samples,
        race.karts.map((rk) => ({ x: rk.x, z: rk.z, color: rk.color, isPlayer: rk.isPlayer })),
      );
    }
  }

  private syncKartModels(race: RaceState, dt: number): void {
    for (const k of race.karts) {
      const model = this.kartModels.get(k.id);
      if (!model) continue;
      model.group.position.set(k.x, k.y, k.z);
      const prev = this.prevHeadings.get(k.id) ?? k.heading;
      const dh = normalizeAngle(k.heading - prev);
      this.prevHeadings.set(k.id, k.heading);
      let steerVisual = 0;
      if (dt > 0.0001) steerVisual = clamp(dh / (dt * 2.8), -1, 1);
      let yaw = k.heading;
      if (k.stunTimer > 0) {
        const prog = clamp(1 - k.stunTimer / 0.85, 0, 1);
        yaw += prog * Math.PI * 4;
      } else if (k.drifting) {
        yaw += (k.driftDir || 0) * 0.2;
      }
      const wobble = k.wobbleTimer > 0 ? Math.sin(this.elapsed * 46) * k.wobbleTimer * 0.9 : 0;
      const spaceOrientation = race.track.mode === 'space' && k.stunTimer <= 0;
      if (spaceOrientation) {
        const route = k.branchId ? (getBranchSamples(race.samples, k.branchId) ?? race.samples) : race.samples;
        const near = nearestOnTrack(route, k.x, k.z, k.nearestIndex, 60, k.y, k.sectionId);
        const roadUp = new THREE.Vector3(near.up.x, near.up.y, near.up.z).normalize();
        const flightForward = new THREE.Vector3(
          Math.sin(k.heading) * Math.cos(k.pitch),
          Math.sin(k.pitch),
          Math.cos(k.heading) * Math.cos(k.pitch),
        ).normalize();
        // Keep the current travel direction, but remove its component into
        // the road so the kart's local -Y always faces the road surface.
        const projectedForward = flightForward
          .addScaledVector(roadUp, -flightForward.dot(roadUp));
        if (projectedForward.lengthSq() < 1e-5) projectedForward.copy(near.tangent);
        projectedForward.normalize();
        const right = new THREE.Vector3().crossVectors(roadUp, projectedForward).normalize();
        const forward = new THREE.Vector3().crossVectors(right, roadUp).normalize();
        const frame = new THREE.Matrix4().makeBasis(right, roadUp, forward);
        model.group.quaternion.setFromRotationMatrix(frame);
      } else {
        model.group.rotation.x = -k.pitch;
        model.group.rotation.y = yaw + (k.wobbleTimer > 0 ? Math.sin(this.elapsed * 40) * k.wobbleTimer * 0.3 : 0);
        model.group.rotation.z = k.roll;
      }
      model.body.rotation.z = -steerVisual * 0.1 * Math.min(1, Math.abs(k.speed) / 18) + wobble;
      model.body.rotation.x = k.boostTimer > 0 ? -0.035 : 0;
      model.frontLeft.rotation.y = steerVisual * 0.48;
      model.frontRight.rotation.y = steerVisual * 0.48;
      const spin = (k.speed / 0.44) * dt;
      for (const w of model.wheels) w.rotation.x += spin;
      model.shield.visible = k.shieldTimer > 0;
      if (model.shield.visible) {
        const pulse = 1 + Math.sin(this.elapsed * 8) * 0.05;
        model.shield.scale.setScalar(pulse);
        model.shield.rotation.y += dt * 0.8;
      }
      model.flame.visible = k.boostTimer > 0;
      if (model.flame.visible) {
        const s = 0.85 + Math.abs(Math.sin(this.elapsed * 38)) * 0.5;
        model.flame.scale.set(1, 1, s);
      }
      const blink = k.invulnTimer > 0 && Math.floor(this.elapsed * 18) % 2 === 0;
      model.group.visible = !blink;
    }
  }

  private updateCamera(race: RaceState, dt: number, immediate: boolean): void {
    const k = race.player;
    const cosP = Math.cos(k.pitch);
    const fx = Math.sin(k.heading) * cosP;
    const fy = Math.sin(k.pitch);
    const fz = Math.cos(k.heading) * cosP;
    const reduced = this.settings.reducedEffects;
    const space = race.track.mode === 'space';
    const forward = new THREE.Vector3(fx, fy, fz).normalize();
    const speedRatio = immediate
      ? Math.min(1, Math.abs(k.speed) / k.stats.maxSpeed)
      : this.speedFeel.smoothSpeedRatio;
    const boostStrength = immediate ? (k.boostTimer > 0 ? 1 : 0) : this.speedFeel.boostStrength;
    const dist = cameraDistance(speedRatio, boostStrength, reduced);
    const height = 4.0 + (reduced ? 0.2 : 0.45) * speedRatio + (reduced ? 0.1 : 0.3) * boostStrength + (space ? 2.2 : 0);
    let desiredX = k.x - fx * dist;
    let desiredY = k.y + height - fy * dist;
    let desiredZ = k.z - fz * dist;
    if (!reduced && this.shake > 0) {
      desiredX += (Math.random() - 0.5) * this.shake * 1.2;
      desiredY += (Math.random() - 0.5) * this.shake * 0.8;
      desiredZ += (Math.random() - 0.5) * this.shake * 1.2;
    }
    const lookAhead = cameraLookAhead(k.speed, speedRatio, reduced);
    const lookX = k.x + fx * lookAhead;
    const lookY = k.y + 1.15 + fy * lookAhead + (space ? 0.8 : 0);
    const lookZ = k.z + fz * lookAhead;
    const targetFov = speedFov(speedRatio, boostStrength, reduced) + (reduced ? 0 : this.speedFeel.boostIgnition * 2.2);

    // Keep the camera frame aligned with the kart's bank on space tracks.
    // Projecting world-up onto the plane perpendicular to forward gives a
    // valid up vector even while the kart is pitched through a corkscrew.
    const worldUp = new THREE.Vector3(0, 1, 0);
    const referenceUp = Math.abs(forward.dot(worldUp)) > 0.999
      ? new THREE.Vector3(0, 0, 1)
      : worldUp;
    const right = new THREE.Vector3().crossVectors(forward, referenceUp).normalize();
    const levelUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    const desiredRoll = space ? k.roll * (reduced ? 0.3 : 1) * (k.stunTimer > 0 ? 0.5 : 1) : 0;

    if (immediate) {
      this.cameraPos.set(desiredX, desiredY, desiredZ);
      this.cameraLook.set(lookX, lookY, lookZ);
      this.camera.fov = targetFov;
      this.cameraRoll = desiredRoll;
    } else {
      const a = 1 - Math.exp(-7.4 * dt);
      this.cameraPos.x += (desiredX - this.cameraPos.x) * a;
      this.cameraPos.y += (desiredY - this.cameraPos.y) * a;
      this.cameraPos.z += (desiredZ - this.cameraPos.z) * a;
      const b = 1 - Math.exp(-9 * dt);
      this.cameraLook.x += (lookX - this.cameraLook.x) * b;
      this.cameraLook.y += (lookY - this.cameraLook.y) * b;
      this.cameraLook.z += (lookZ - this.cameraLook.z) * b;
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6.5);
      this.cameraRoll += (desiredRoll - this.cameraRoll) * (1 - Math.exp(-7.4 * Math.max(0, dt)));
    }

    // Camera collision detection: prevent clipping through track surface
    // This fixes the bug where the camera phases through the road during banking,
    // rotation, corkscrews, and inversions (especially on space tracks like Orbital Overlap)
    if (race.samples && race.samples.count > 0) {
      const cameraTrackInfo = nearestOnTrack(
        race.samples,
        this.cameraPos.x,
        this.cameraPos.z,
        k.nearestIndex,
        60,
        this.cameraPos.y,
        k.sectionId
      );
      const MIN_CAMERA_CLEARANCE = 0.5;
      const surfaceY = cameraTrackInfo.point.y + cameraTrackInfo.normal.y * cameraTrackInfo.lateral;
      const clearance = this.cameraPos.y - surfaceY;
      if (clearance < MIN_CAMERA_CLEARANCE) {
        this.cameraPos.y = surfaceY + MIN_CAMERA_CLEARANCE;
      }
    }

    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.cameraPos);
    this.camera.up.copy(levelUp.applyAxisAngle(forward, this.cameraRoll));
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld(true);
    this.shake = Math.max(0, this.shake - dt * 2.8);
  }

  private animateTrackVisuals(dt: number, race: RaceState | null): void {
    const tv = this.trackVisuals;
    if (!tv) return;
    if (tv.padShader) tv.padShader.uniforms.uTime.value = this.elapsed;
    for (let i = 0; i < tv.itemBoxes.length; i++) {
      const mesh = tv.itemBoxes[i];
      const active = race ? race.itemBoxes[i]?.active ?? true : true;
      mesh.visible = active;
      if (!active) continue;
      mesh.rotation.y += dt * 1.8;
      mesh.rotation.x = Math.sin(this.elapsed * 1.3 + i) * 0.25;
      const baseY = (mesh.userData.baseY as number | undefined) ?? 1.35;
      mesh.position.y = baseY + Math.sin(this.elapsed * 2.4 + i * 1.7) * 0.18;
    }
    for (let i = 0; i < tv.padMeshes.length; i++) {
      const s = 1 + Math.sin(this.elapsed * 5 + i) * 0.035;
      tv.padMeshes[i].scale.set(s, 1, s);
    }
    for (let i = 0; i < tv.hazardMeshes.length; i++) {
      const mesh = tv.hazardMeshes[i];
      const hazard = race?.hazards[i];
      if (hazard) {
        mesh.position.x = hazard.x;
        mesh.position.y = hazard.y;
        mesh.position.z = hazard.z;
      }
      mesh.rotation.y += dt * 1.6;
    }
  }

  private emitParticles(race: RaceState, dt: number): void {
    const pool = this.particles;
    if (!pool) return;
    this.emitAcc += dt;
    const interval = this.settings.reducedEffects ? 0.12 : 0.05;
    if (this.emitAcc < interval) return;
    this.emitAcc = 0;
    const smoke = new THREE.Color(0xdedeea);
    const dust = new THREE.Color(0xc9a36b);
    const boostC = new THREE.Color(0xffa020);
    for (const k of race.karts) {
      if (k.finished) continue;
      const fx = Math.sin(k.heading);
      const fz = Math.cos(k.heading);
      const rx = Math.cos(k.heading);
      const rz = -Math.sin(k.heading);
      if (k.drifting && Math.abs(k.speed) > 6) {
        for (const side of [-1, 1]) {
          const ox = k.x - fx * 1.25 + rx * side * 0.9;
          const oz = k.z - fz * 1.25 + rz * side * 0.9;
          pool.spawn(
            ox,
            k.y + 0.25,
            oz,
            (Math.random() - 0.5) * 1.6,
            0.7 + Math.random() * 0.8,
            (Math.random() - 0.5) * 1.6,
            k.offroad ? dust : smoke,
            0.65,
          );
        }
      }
      if (k.boostTimer > 0) {
        pool.spawn(
          k.x - fx * 1.95,
          k.y + 0.9,
          k.z - fz * 1.95,
          -fx * 2 + (Math.random() - 0.5),
          0.4 + Math.random() * 0.8,
          -fz * 2 + (Math.random() - 0.5),
          boostC,
          0.42,
        );
      } else if (k.offroad && Math.abs(k.speed) > 7) {
        pool.spawn(
          k.x - fx * 1.3,
          k.y + 0.15,
          k.z - fz * 1.3,
          (Math.random() - 0.5) * 2,
          0.5 + Math.random(),
          (Math.random() - 0.5) * 2,
          dust,
          0.55,
        );
      }
    }
  }
}
