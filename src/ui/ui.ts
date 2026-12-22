import type { DifficultyKey, QualityLevel, TrackSamples } from '../game/types';
import type { ItemId } from '../game/constants';
import { DIFFICULTIES, ITEM_DEFS, KART_ARCHETYPES, KART_COLORS } from '../game/constants';
import { TRACKS } from '../track/tracks';
import { formatTime, formatTimeMs, ordinal } from '../game/math';

export interface UISelection {
  trackId: string;
  kartId: string;
  colorIndex: number;
  difficulty: DifficultyKey;
  quality: QualityLevel;
  reducedEffects: boolean;
  sound: boolean;
}

export interface ResultsRow {
  position: number;
  name: string;
  isPlayer: boolean;
  color: string;
  timeSec: number | null;
  finished: boolean;
}

export interface ResultsData {
  trackName: string;
  difficulty: DifficultyKey;
  position: number;
  totalSec: number;
  bestLapSec: number;
  rows: ResultsRow[];
  bestTimeMs: number | null;
  newRecord: boolean;
}

export interface HUDData {
  lap: number;
  laps: number;
  time: number;
  lapTime: number;
  position: number;
  totalKarts: number;
  speedKmh: number;
  item: ItemId | null;
  driftCharge: number;
  drifting: boolean;
}

export interface UICallbacks {
  onSelectionChange: (selection: UISelection) => void;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onAgain: () => void;
  onSetup: () => void;
  onTouch: (action: string, down: boolean) => void;
  onUserGesture: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing element #' + id);
  return el as T;
}

function el(tag: string, className?: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class UI {
  private cb: UICallbacks;
  private selection: UISelection = {
    trackId: 'sunburst',
    kartId: 'balanced',
    colorIndex: 0,
    difficulty: 'normal',
    quality: 'medium',
    reducedEffects: false,
    sound: true,
  };

  private menu = byId<HTMLDivElement>('menu');
  private hud = byId<HTMLDivElement>('hud');
  private countdown = byId<HTMLDivElement>('countdown');
  private countdownText = byId<HTMLSpanElement>('countdown-text');
  private pauseEl = byId<HTMLDivElement>('pause');
  private resultsEl = byId<HTMLDivElement>('results');
  private fallbackEl = byId<HTMLDivElement>('fallback');
  private touchEl = byId<HTMLDivElement>('touch-controls');

  private trackList = byId<HTMLDivElement>('track-list');
  private kartList = byId<HTMLDivElement>('kart-list');
  private colorList = byId<HTMLDivElement>('color-list');
  private difficultyList = byId<HTMLDivElement>('difficulty-list');
  private trackBest = byId<HTMLDivElement>('track-best');
  private qualitySelect = byId<HTMLSelectElement>('quality-select');
  private reducedInput = byId<HTMLInputElement>('reduced-effects');
  private soundInput = byId<HTMLInputElement>('sound-toggle');
  private startButton = byId<HTMLButtonElement>('start-button');

  private hudLap = byId<HTMLSpanElement>('hud-lap');
  private hudTime = byId<HTMLSpanElement>('hud-time');
  private hudLapTime = byId<HTMLSpanElement>('hud-lap-time');
  private hudPos = byId<HTMLSpanElement>('hud-pos');
  private hudPosTotal = byId<HTMLSpanElement>('hud-pos-total');
  private hudSpeed = byId<HTMLSpanElement>('hud-speed-value');
  private driftWrap = byId<HTMLDivElement>('drift-wrap');
  private driftFill = byId<HTMLDivElement>('hud-drift-fill');
  private itemSlot = byId<HTMLDivElement>('item-slot');
  private itemIcon = byId<HTMLSpanElement>('item-icon');
  private itemName = byId<HTMLDivElement>('item-name');
  private toastEl = byId<HTMLDivElement>('toast');
  private minimap = byId<HTMLCanvasElement>('minimap');
  private boostVignette = byId<HTMLDivElement>('boost-vignette');
  private resultsTitle = byId<HTMLHeadingElement>('results-title');
  private resultsSub = byId<HTMLDivElement>('results-sub');
  private resultsTable = byId<HTMLDivElement>('results-table');
  private resultsBest = byId<HTMLDivElement>('results-best');

  private toastTimer: number | null = null;
  private lastItem: ItemId | null = null;
  private touchDevice = false;
  private touchRequested = false;
  private boundPointerHandlers: (() => void)[] = [];
  private onFirstTouch: (() => void) | null = null;

  constructor(callbacks: UICallbacks) {
    this.cb = callbacks;
    this.touchDevice = window.matchMedia('(pointer: coarse)').matches;
    if (this.touchDevice) document.body.classList.add('touch-mode');
    this.buildMenu();
    this.bindControls();
    this.bindTouch();
    this.onFirstTouch = () => {
      if (!this.touchDevice) {
        this.touchDevice = true;
        document.body.classList.add('touch-mode');
        this.touchEl.classList.toggle('hidden', !this.touchRequested);
      }
    };
    window.addEventListener('touchstart', this.onFirstTouch, { passive: true, once: true });
  }

  getSelection(): UISelection {
    return { ...this.selection };
  }

  setSelection(sel: UISelection): void {
    this.selection = { ...sel };
    this.syncMenu();
  }

  private buildMenu(): void {
    this.trackList.innerHTML = '';
    for (const track of TRACKS) {
      const card = el('button', 'card track-card') as HTMLButtonElement;
      card.type = 'button';
      card.dataset.trackId = track.id;
      const top = el('div', 'card-top');
      top.appendChild(el('span', 'card-title', track.name));
      top.appendChild(el('span', 'pill pill-' + track.difficulty, track.difficulty));
      card.appendChild(top);
      card.appendChild(el('span', 'card-blurb', track.blurb));
      card.addEventListener('click', () => {
        this.select({ trackId: track.id });
      });
      this.trackList.appendChild(card);
    }

    this.kartList.innerHTML = '';
    for (const kart of KART_ARCHETYPES) {
      const card = el('button', 'card kart-card') as HTMLButtonElement;
      card.type = 'button';
      card.dataset.kartId = kart.id;
      card.appendChild(el('span', 'card-title', kart.name));
      card.appendChild(el('span', 'card-blurb', kart.blurb));
      const stats = el('div', 'stat-rows');
      const statDefs: [string, number, number][] = [
        ['Speed', kart.maxSpeed, 31],
        ['Accel', kart.accel, 21],
        ['Turn', kart.turn, 2.75],
      ];
      for (const [label, value, max] of statDefs) {
        const row = el('div', 'stat-row');
        row.appendChild(el('span', 'stat-label', label));
        const bar = el('div', 'stat-bar');
        const fill = el('div', 'stat-fill');
        fill.style.width = Math.round((value / max) * 100) + '%';
        bar.appendChild(fill);
        row.appendChild(bar);
        stats.appendChild(row);
      }
      card.appendChild(stats);
      card.addEventListener('click', () => {
        this.select({ kartId: kart.id });
      });
      this.kartList.appendChild(card);
    }

    this.colorList.innerHTML = '';
    KART_COLORS.forEach((c, i) => {
      const swatch = el('button', 'swatch') as HTMLButtonElement;
      swatch.type = 'button';
      swatch.style.background = c.hex;
      swatch.title = c.name;
      swatch.setAttribute('aria-label', c.name);
      swatch.dataset.colorIndex = String(i);
      swatch.addEventListener('click', () => {
        this.select({ colorIndex: i });
      });
      this.colorList.appendChild(swatch);
    });

    this.difficultyList.innerHTML = '';
    for (const key of ['easy', 'normal', 'hard'] as DifficultyKey[]) {
      const btn = el('button', 'seg-btn', DIFFICULTIES[key].label) as HTMLButtonElement;
      btn.type = 'button';
      btn.dataset.difficulty = key;
      btn.addEventListener('click', () => {
        this.select({ difficulty: key });
      });
      this.difficultyList.appendChild(btn);
    }
  }

  private syncMenu(): void {
    const s = this.selection;
    this.trackList.querySelectorAll<HTMLElement>('.track-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.trackId === s.trackId);
    });
    this.kartList.querySelectorAll<HTMLElement>('.kart-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.kartId === s.kartId);
    });
    this.colorList.querySelectorAll<HTMLElement>('.swatch').forEach((c) => {
      c.classList.toggle('active', Number(c.dataset.colorIndex) === s.colorIndex);
    });
    this.difficultyList.querySelectorAll<HTMLElement>('.seg-btn').forEach((c) => {
      c.classList.toggle('active', c.dataset.difficulty === s.difficulty);
    });
    this.qualitySelect.value = s.quality;
    this.reducedInput.checked = s.reducedEffects;
    this.soundInput.checked = s.sound;
  }

  private select(patch: Partial<UISelection>): void {
    this.selection = { ...this.selection, ...patch };
    this.syncMenu();
    this.cb.onUserGesture();
    this.cb.onSelectionChange({ ...this.selection });
  }

  private bindControls(): void {
    this.qualitySelect.addEventListener('change', () => {
      const value = this.qualitySelect.value as QualityLevel;
      this.select({ quality: value });
    });
    this.reducedInput.addEventListener('change', () => {
      this.select({ reducedEffects: this.reducedInput.checked });
    });
    this.soundInput.addEventListener('change', () => {
      this.select({ sound: this.soundInput.checked });
    });
    this.startButton.addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onStart();
    });
    byId<HTMLButtonElement>('resume-button').addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onResume();
    });
    byId<HTMLButtonElement>('restart-button').addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onRestart();
    });
    byId<HTMLButtonElement>('quit-button').addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onQuit();
    });
    byId<HTMLButtonElement>('again-button').addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onAgain();
    });
    byId<HTMLButtonElement>('setup-button').addEventListener('click', () => {
      this.cb.onUserGesture();
      this.cb.onSetup();
    });
  }

  private bindTouch(): void {
    const buttons = this.touchEl.querySelectorAll<HTMLButtonElement>('.touch-btn');
    buttons.forEach((btn) => {
      const action = btn.dataset.action || '';
      const down = (e: PointerEvent): void => {
        e.preventDefault();
        btn.classList.add('pressed');
        this.cb.onUserGesture();
        this.cb.onTouch(action, true);
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      };
      const up = (e: PointerEvent): void => {
        e.preventDefault();
        btn.classList.remove('pressed');
        this.cb.onTouch(action, false);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      this.boundPointerHandlers.push(() => {
        btn.removeEventListener('pointerdown', down);
        btn.removeEventListener('pointerup', up);
        btn.removeEventListener('pointercancel', up);
        btn.removeEventListener('lostpointercapture', up);
      });
    });
  }

  setBestTime(ms: number | null, difficulty: DifficultyKey): void {
    const label = DIFFICULTIES[difficulty].label;
    this.trackBest.textContent = ms && ms > 0 ? 'Best (' + label + '): ' + formatTimeMs(ms) : 'Best (' + label + '): --';
  }

  showMenu(): void {
    this.menu.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.resultsEl.classList.add('hidden');
    this.countdown.classList.add('hidden');
    this.touchEl.classList.add('hidden');
  }

  hideMenu(): void {
    this.menu.classList.add('hidden');
  }

  showHud(): void {
    this.hud.classList.remove('hidden');
  }

  hideHud(): void {
    this.hud.classList.add('hidden');
  }

  setPaused(paused: boolean): void {
    this.pauseEl.classList.toggle('hidden', !paused);
  }

  showCountdown(text: string): void {
    this.countdown.classList.remove('hidden');
    this.countdownText.textContent = text;
    this.countdownText.classList.toggle('go', text === 'GO!');
    this.countdownText.classList.remove('pop');
    void this.countdownText.offsetWidth;
    this.countdownText.classList.add('pop');
  }

  hideCountdown(): void {
    this.countdown.classList.add('hidden');
  }

  updateHud(data: HUDData): void {
    this.hudLap.textContent = data.lap + '/' + data.laps;
    this.hudTime.textContent = formatTime(data.time);
    this.hudLapTime.textContent = 'LAP ' + formatTime(data.lapTime);
    this.hudPos.textContent = ordinal(data.position);
    this.hudPosTotal.textContent = '/ ' + data.totalKarts;
    this.hudSpeed.textContent = String(Math.round(data.speedKmh));
    const drifting = data.drifting || data.driftCharge > 0.05;
    this.driftWrap.classList.toggle('hidden', !drifting);
    if (drifting) {
      const pct = Math.max(0, Math.min(100, (data.driftCharge / 1.6) * 100));
      this.driftFill.style.width = pct + '%';
      this.driftFill.classList.toggle('ready', data.driftCharge >= 0.55);
    }
    if (data.item !== this.lastItem) {
      this.lastItem = data.item;
      this.itemSlot.classList.toggle('empty', !data.item);
      this.itemSlot.className = 'item-slot' + (data.item ? ' filled item-' + data.item : ' empty');
      if (data.item) {
        const def = ITEM_DEFS[data.item];
        this.itemIcon.textContent = def.icon;
        this.itemName.textContent = def.name;
      } else {
        this.itemIcon.textContent = '?';
        this.itemName.textContent = 'NO ITEM';
      }
    }
  }

  drawMinimap(samples: TrackSamples, karts: { x: number; z: number; color: string; isPlayer: boolean }[]): void {
    const canvas = this.minimap;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10,12,24,0.5)';
    ctx.fillRect(0, 0, w, h);
    const b = samples.bounds;
    const pad = 14;
    const scale = Math.min((w - pad * 2) / Math.max(1, b.maxX - b.minX), (h - pad * 2) / Math.max(1, b.maxZ - b.minZ));
    const ox = w / 2 - ((b.minX + b.maxX) / 2) * scale;
    const oz = h / 2 - ((b.minZ + b.maxZ) / 2) * scale;
    ctx.beginPath();
    for (let i = 0; i < samples.count; i++) {
      const p = samples.points[i];
      const x = ox + p.x * scale;
      const y = oz + p.z * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 5.5;
    ctx.stroke();
    // Draw each route section so stacked/upper layers stay identifiable on the minimap.
    const palette = ['#8ef7ff', '#ff5cd6', '#ffe066', '#7cf29a', '#9b6bff', '#ff9f43'];
    const count = samples.count;
    for (const sec of samples.sections) {
      const startIdx = sec.startIndex;
      const steps = ((sec.endIndex - startIdx + count) % count) || count;
      ctx.beginPath();
      for (let k = 0; k <= steps; k++) {
        const p = samples.points[(startIdx + k) % count];
        const x = ox + p.x * scale;
        const y = oz + p.z * scale;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (samples.mode === 'space') {
        ctx.strokeStyle = palette[sec.sector % palette.length];
        ctx.lineWidth = sec.layer === 'upper' ? 3.2 : 2.2;
      } else {
        ctx.strokeStyle = sec.layer === 'upper' ? '#ffd166' : 'rgba(24,28,48,1)';
        ctx.lineWidth = sec.layer === 'upper' ? 3 : 2.6;
      }
      ctx.stroke();
    }
    // Branch routes (the split high/low choice) are drawn on top of the main loop.
    for (const branch of samples.branches ?? []) {
      ctx.beginPath();
      for (let i = 0; i < branch.count; i++) {
        const p = branch.points[i];
        const x = ox + p.x * scale;
        const y = oz + p.z * scale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const sector = branch.sections[0]?.sector ?? 3;
      ctx.strokeStyle = samples.mode === 'space' ? palette[sector % palette.length] : '#ffe066';
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }
    for (const k of karts) {
      const x = ox + k.x * scale;
      const y = oz + k.z * scale;
      ctx.beginPath();
      ctx.arc(x, y, k.isPlayer ? 4.6 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = k.color;
      ctx.fill();
      if (k.isPlayer) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }
  }

  showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
      this.toastTimer = null;
    }, 1500);
  }

  showResults(data: ResultsData): void {
    this.hideCountdown();
    this.pauseEl.classList.add('hidden');
    this.hud.classList.add('hidden');
    this.touchEl.classList.add('hidden');
    this.resultsEl.classList.remove('hidden');
    this.resultsTitle.textContent = data.position === 1 ? '1st PLACE!' : ordinal(data.position) + ' PLACE';
    this.resultsSub.textContent = data.trackName + '  ·  ' + DIFFICULTIES[data.difficulty].label + '  ·  Race ' + formatTime(data.totalSec) + '  ·  Best lap ' + formatTime(data.bestLapSec);
    this.resultsTable.innerHTML = '';
    for (const row of data.rows) {
      const tr = el('div', 'result-row' + (row.isPlayer ? ' player' : ''));
      tr.appendChild(el('span', 'result-pos', ordinal(row.position)));
      const dot = el('span', 'result-dot');
      dot.style.background = row.color;
      tr.appendChild(dot);
      tr.appendChild(el('span', 'result-name', row.name));
      tr.appendChild(el('span', 'result-time mono', row.finished && row.timeSec !== null ? formatTime(row.timeSec) : '—'));
      this.resultsTable.appendChild(tr);
    }
    if (data.bestTimeMs && data.bestTimeMs > 0) {
      this.resultsBest.textContent = (data.newRecord ? 'NEW BEST! ' : 'Track best: ') + formatTimeMs(data.bestTimeMs);
      this.resultsBest.classList.toggle('new-record', data.newRecord);
    } else {
      this.resultsBest.textContent = '';
    }
  }

  hideResults(): void {
    this.resultsEl.classList.add('hidden');
  }

  showFallback(message: string): void {
    this.fallbackEl.classList.remove('hidden');
    this.menu.classList.add('hidden');
    this.hud.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.resultsEl.classList.add('hidden');
    this.countdown.classList.add('hidden');
    this.touchEl.classList.add('hidden');
    const msg = document.getElementById('fallback-message');
    if (msg) msg.textContent = message;
  }

  setTouchVisible(visible: boolean): void {
    this.touchRequested = visible;
    this.touchEl.classList.toggle('hidden', !(visible && this.touchDevice));
  }

  setBoostVignette(active: boolean): void {
    this.boostVignette.classList.toggle('active', active);
  }

  showToastMessage(text: string): void {
    this.showToast(text);
  }

  destroy(): void {
    if (this.onFirstTouch) window.removeEventListener('touchstart', this.onFirstTouch);
    for (const off of this.boundPointerHandlers) off();
    this.boundPointerHandlers = [];
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
  }
}
