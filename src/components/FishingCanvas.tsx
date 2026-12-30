import { useEffect, useRef } from 'react';
import {
  calcCatchPoints,
  getLoadedSprite,
  getPuddingCanvas,
  preloadFishingSprites,
  PROP_SPRITE_PATHS,
  RARITY_LABELS,
  rollSizeCm,
  rollSpeciesForPower,
  SPECIES_BY_ID,
  type FishSpecies,
} from '../game/fishingData';
import type { AnglerPhase, FishingCatchEvent, PierPeerState } from '../types';

export interface LocalAnglerBroadcast {
  x: number;
  phase: AnglerPhase;
  bobberX?: number;
  bobberY?: number;
  lastCatchText?: string;
}

interface FishingCanvasProps {
  muted: boolean;
  playerName: string;
  playerAvatarUrl?: string;
  peers: PierPeerState[];
  onCastStart: () => void;
  onCatch: (ev: FishingCatchEvent) => void;
  onLocalStateChange: (state: LocalAnglerBroadcast) => void;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

interface SplashDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface WaterGlint {
  x: number;
  y: number;
  w: number;
  phase: number;
  speed: number;
}

interface SkyBird {
  x: number;
  y: number;
  vx: number;
  bobPhase: number;
  scale: number;
}

interface CatchBanner {
  species: FishSpecies;
  sizeCm: number;
  points: number;
  perfect: boolean;
  treasure: boolean;
  life: number;
  maxLife: number;
}

interface MissToast {
  text: string;
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

const VIEW_W = 760;
const VIEW_H = 480;
const HORIZON_Y = 154;
const PIER_TOP = 356;
const PIER_BOTTOM = 432;
const ANGLER_Y = 368;
const PIER_MIN_X = 72;
const PIER_MAX_X = 688;

const GLINTS: WaterGlint[] = Array.from({ length: 28 }, (_, i) => {
  const s = (n: number) => {
    const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  return {
    x: 24 + s(i * 3 + 1) * (VIEW_W - 48),
    y: HORIZON_Y + 12 + s(i * 3 + 2) * (PIER_TOP - HORIZON_Y - 28),
    w: 8 + s(i * 3 + 3) * 18,
    phase: s(i * 5 + 4) * Math.PI * 2,
    speed: 1.3 + s(i * 5 + 9) * 1.1,
  };
});

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Мягкий процедурный синтезатор (Web Audio API) в уютном стиле Stardew:
 * нулевой вес ассетов, чистые тёплые тембры и без лишних сетевых запросов.
 */
class CozySoundSynth {
  private ctx: AudioContext | null = null;
  muted = false;
  private lastTick = 0;

  private ensure(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playCast() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.12);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playSplash(big = false) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(big ? 410 : 360, now);
    osc.frequency.exponentialRampToValueAtTime(big ? 110 : 125, now + (big ? 0.16 : 0.13));
    gain.gain.setValueAtTime(big ? 0.085 : 0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (big ? 0.17 : 0.14));
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (big ? 0.18 : 0.15));
  }

  playBite() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [784, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.045, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    });
  }

  playReelTick() {
    const nowMs = performance.now();
    if (nowMs - this.lastTick < 110) return;
    this.lastTick = nowMs;
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.03);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playTreasure() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [659.25, 880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.05;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  playCatch(rare: boolean) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = rare ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.075, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  playMiss() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.22);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}

/**
 * Рисует аккуратное объёмное дневное облако с белой шапкой и мягкой голубой тенью снизу.
 */
function drawFluffyCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  opacity = 1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = opacity;

  // Нижняя прохладная тень облака (плоский низ, как у летних кучевых облаков)
  ctx.fillStyle = '#cbe7f6';
  ctx.beginPath();
  ctx.moveTo(-54, 10);
  ctx.quadraticCurveTo(-58, 0, -44, -2);
  ctx.arc(-32, -5, 16, Math.PI, 0);
  ctx.arc(-8, -14, 24, Math.PI, 0);
  ctx.arc(22, -9, 19, Math.PI, 0);
  ctx.arc(42, -2, 13, Math.PI, 0);
  ctx.quadraticCurveTo(56, 2, 52, 10);
  ctx.closePath();
  ctx.fill();

  // Основное тёпло-белое тело облака (чуть смещено вверх для светотени)
  ctx.fillStyle = '#fcfdff';
  ctx.beginPath();
  ctx.moveTo(-50, 5);
  ctx.quadraticCurveTo(-53, -3, -41, -5);
  ctx.arc(-31, -7, 15, Math.PI, 0);
  ctx.arc(-8, -16, 23, Math.PI, 0);
  ctx.arc(21, -11, 18, Math.PI, 0);
  ctx.arc(40, -4, 12, Math.PI, 0);
  ctx.quadraticCurveTo(50, 0, 47, 5);
  ctx.closePath();
  ctx.fill();

  // Солнечный верхний блик
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-10, -20, 15, Math.PI * 1.08, -0.15);
  ctx.arc(19, -14, 11, Math.PI * 1.1, -0.1);
  ctx.fill();

  ctx.restore();
}

/**
 * Один раз запекает статичный ЯРКИЙ ДНЕВНОЙ фон: чистое небо, высокое солнце,
 * пушистые облака, открытый горизонт бирюзового моря и солнечный тиковый причал.
 */
function bakePierBackdrop(scale = 2): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = VIEW_W * scale;
  c.height = VIEW_H * scale;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.scale(scale, scale);

  // 1. Яркое летнее дневное небо (чистый градиент от голубого зенита к светлому горизонту)
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  sky.addColorStop(0, '#44a0db');
  sky.addColorStop(0.45, '#76c5ee');
  sky.addColorStop(0.84, '#b8e6f8');
  sky.addColorStop(1, '#daf5fb');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, HORIZON_Y + 2);

  // 2. Высокое дневное солнце (высоко в правом верхнем небе, мягкий чистый свет)
  const sunX = 626;
  const sunY = 48;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 14, sunX, sunY, 92);
  sunHalo.addColorStop(0, 'rgba(255, 253, 232, 0.92)');
  sunHalo.addColorStop(0.32, 'rgba(255, 246, 198, 0.36)');
  sunHalo.addColorStop(0.68, 'rgba(255, 244, 190, 0.10)');
  sunHalo.addColorStop(1, 'rgba(255, 244, 190, 0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 92, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff5bd';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffdf0';
  ctx.beginPath();
  ctx.arc(sunX - 3, sunY - 3, 18, 0, Math.PI * 2);
  ctx.fill();

  // 3. Переработанные пушистые облака (разные планы и масштаб)
  drawFluffyCloud(ctx, 134, 62, 1.08, 0.96);
  drawFluffyCloud(ctx, 358, 44, 0.78, 0.9);
  drawFluffyCloud(ctx, 492, 92, 0.62, 0.78);
  drawFluffyCloud(ctx, 68, 114, 0.56, 0.72);
  drawFluffyCloud(ctx, 694, 108, 0.64, 0.76);

  // 4. Открытый солнечный морской горизонт и бирюзовая дневная лагуна
  const sea = ctx.createLinearGradient(0, HORIZON_Y, 0, VIEW_H);
  sea.addColorStop(0, '#1aa7be');
  sea.addColorStop(0.22, '#1393a8');
  sea.addColorStop(0.58, '#17a8bb');
  sea.addColorStop(0.84, '#21b6c6');
  sea.addColorStop(1, '#107386');
  ctx.fillStyle = sea;
  ctx.fillRect(0, HORIZON_Y, VIEW_W, VIEW_H - HORIZON_Y);

  // Тонкая светлая линия горизонта
  ctx.fillStyle = 'rgba(232, 253, 255, 0.65)';
  ctx.fillRect(0, HORIZON_Y, VIEW_W, 2);

  // Деликатная солнечная дорожка на дневной воде под солнцем
  const sunSea = ctx.createRadialGradient(sunX, HORIZON_Y + 42, 10, sunX, HORIZON_Y + 60, 140);
  sunSea.addColorStop(0, 'rgba(255, 252, 224, 0.28)');
  sunSea.addColorStop(0.55, 'rgba(216, 251, 255, 0.10)');
  sunSea.addColorStop(1, 'rgba(216, 251, 255, 0)');
  ctx.fillStyle = sunSea;
  ctx.fillRect(sunX - 150, HORIZON_Y, 300, 190);

  // 5. Солнечный тиковый причал на переднем плане (y = 356..432)
  // Тень причала на прозрачной воде
  ctx.fillStyle = 'rgba(8, 48, 60, 0.34)';
  ctx.fillRect(34, PIER_BOTTOM - 2, VIEW_W - 68, 24);

  // Сваи причала
  const postXs = [64, 190, 316, 444, 570, 696];
  for (const px of postXs) {
    ctx.fillStyle = '#4e2c14';
    ctx.fillRect(px - 8, PIER_BOTTOM - 2, 16, 52);
    ctx.fillStyle = '#7a4d28';
    ctx.fillRect(px - 6, PIER_BOTTOM - 2, 5, 52);
    // Яркая дневная пена вокруг свай
    ctx.fillStyle = 'rgba(232, 253, 255, 0.55)';
    ctx.fillRect(px - 13, PIER_BOTTOM + 22, 26, 3);
  }

  // Настил из досок (тёплый солнечный тик)
  const plankW = 24;
  for (let x = 36; x < VIEW_W - 36; x += plankW) {
    const shade =
      (x / plankW) % 3 === 0 ? '#a17043' : (x / plankW) % 2 === 0 ? '#96663b' : '#8c5d34';
    ctx.fillStyle = shade;
    ctx.fillRect(x, PIER_TOP, plankW - 2, PIER_BOTTOM - PIER_TOP);
    // Солнечный верхний край доски
    ctx.fillStyle = 'rgba(255, 242, 212, 0.34)';
    ctx.fillRect(x, PIER_TOP, plankW - 2, 3);
    // Тёмный передний торец
    ctx.fillStyle = '#5c371a';
    ctx.fillRect(x, PIER_BOTTOM - 7, plankW - 2, 7);
    // Зазор между досками
    ctx.fillStyle = '#422510';
    ctx.fillRect(x + plankW - 2, PIER_TOP, 2, PIER_BOTTOM - PIER_TOP);
    // Латунные гвоздики
    ctx.fillStyle = '#ebd089';
    ctx.fillRect(x + 4, PIER_TOP + 8, 2, 2);
    ctx.fillRect(x + plankW - 8, PIER_TOP + 8, 2, 2);
    ctx.fillRect(x + 4, PIER_BOTTOM - 14, 2, 2);
    ctx.fillRect(x + plankW - 8, PIER_BOTTOM - 14, 2, 2);
  }

  ctx.strokeStyle = '#422510';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, PIER_TOP, VIEW_W - 72, PIER_BOTTOM - PIER_TOP);

  // Боковые кнехты с латунными крышками
  const drawBollard = (bx: number) => {
    ctx.fillStyle = '#5c371a';
    ctx.fillRect(bx - 7, PIER_TOP - 10, 14, 20);
    ctx.fillStyle = '#ebd089';
    ctx.fillRect(bx - 8, PIER_TOP - 12, 16, 4);
    ctx.strokeStyle = '#331b0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx - 7, PIER_TOP - 10, 14, 20);
  };
  drawBollard(52);
  drawBollard(VIEW_W - 52);

  return c;
}

export function FishingCanvas({
  muted,
  playerName,
  playerAvatarUrl,
  peers,
  onCastStart,
  onCatch,
  onLocalStateChange,
}: FishingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<CozySoundSynth>(new CozySoundSynth());
  const backdropRef = useRef<HTMLCanvasElement | null>(null);
  const avatarCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const peersRef = useRef<PierPeerState[]>(peers);
  peersRef.current = peers;

  const propsRef = useRef({
    playerName,
    playerAvatarUrl,
    onCastStart,
    onCatch,
    onLocalStateChange,
  });
  propsRef.current = {
    playerName,
    playerAvatarUrl,
    onCastStart,
    onCatch,
    onLocalStateChange,
  };

  useEffect(() => {
    audioRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    preloadFishingSprites();
  }, []);

  useEffect(() => {
    const urls = [playerAvatarUrl, ...peers.map((p) => p.avatarUrl)].filter(
      (u): u is string => Boolean(u),
    );
    for (const url of urls) {
      if (avatarCacheRef.current.has(url)) continue;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      avatarCacheRef.current.set(url, img);
    }
  }, [playerAvatarUrl, peers]);

  const stateRef = useRef<{
    x: number;
    targetX: number | null;
    facing: 1 | -1;
    phase: AnglerPhase;
    chargePower: number;
    chargeDir: 1 | -1;
    castPower: number;
    bobberX: number;
    bobberY: number;
    bobberFromX: number;
    bobberFromY: number;
    bobberToX: number;
    bobberToY: number;
    flyProgress: number;
    waitTimer: number;
    biteTimer: number;
    species: FishSpecies | null;
    fishPos: number;
    fishTarget: number;
    fishMoveTimer: number;
    barPos: number;
    barVel: number;
    barH: number;
    progress: number;
    outOfBarTime: number;
    perfect: boolean;
    hasTreasure: boolean;
    treasurePos: number;
    treasureProgress: number;
    treasureCollected: boolean;
    holdingAction: boolean;
    keys: { left: boolean; right: boolean };
    ripples: Ripple[];
    drops: SplashDrop[];
    birds: SkyBird[];
    banner: CatchBanner | null;
    missToast: MissToast | null;
    lastBroadcastMoveAt: number;
    peerVisualX: Map<string, number>;
  }>({
    x: Math.round(randRange(160, VIEW_W - 160)),
    targetX: null,
    facing: 1,
    phase: 'idle',
    chargePower: 0,
    chargeDir: 1,
    castPower: 0.5,
    bobberX: VIEW_W * 0.5,
    bobberY: 260,
    bobberFromX: VIEW_W * 0.5,
    bobberFromY: ANGLER_Y - 24,
    bobberToX: VIEW_W * 0.5,
    bobberToY: 260,
    flyProgress: 1,
    waitTimer: 0,
    biteTimer: 0,
    species: null,
    fishPos: 0.55,
    fishTarget: 0.5,
    fishMoveTimer: 0.5,
    barPos: 0.68,
    barVel: 0,
    barH: 0.28,
    progress: 0.28,
    outOfBarTime: 0,
    perfect: true,
    hasTreasure: false,
    treasurePos: 0.35,
    treasureProgress: 0,
    treasureCollected: false,
    holdingAction: false,
    keys: { left: false, right: false },
    ripples: [],
    drops: [],
    birds: [
      { x: 210, y: 84, vx: 14, bobPhase: 0.4, scale: 0.85 },
      { x: 460, y: 58, vx: 11, bobPhase: 2.3, scale: 0.68 },
    ],
    banner: null,
    missToast: null,
    lastBroadcastMoveAt: 0,
    peerVisualX: new Map(),
  });

  const emitLocalState = (extra?: Partial<LocalAnglerBroadcast>) => {
    const s = stateRef.current;
    propsRef.current.onLocalStateChange({
      x: Math.round(s.x),
      phase: s.phase,
      ...(s.phase !== 'idle' && s.phase !== 'charging'
        ? { bobberX: Math.round(s.bobberToX), bobberY: Math.round(s.bobberToY) }
        : {}),
      ...extra,
    });
  };

  const spawnSplash = (x: number, y: number, count = 10, color = '#e6fdff') => {
    const s = stateRef.current;
    s.ripples.push({ x, y, r: 4, maxR: 34, alpha: 0.85 });
    for (let i = 0; i < count; i++) {
      const ang = randRange(-Math.PI * 0.9, -Math.PI * 0.1);
      const spd = randRange(40, 125);
      s.drops.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(2, 4),
        life: 0,
        maxLife: randRange(0.28, 0.52),
        color,
      });
    }
  };

  const beginCharge = () => {
    const s = stateRef.current;
    if (s.phase !== 'idle') return;
    s.targetX = null;
    s.phase = 'charging';
    s.chargePower = 0.08;
    s.chargeDir = 1;
    s.holdingAction = true;
    emitLocalState();
  };

  const releaseCast = () => {
    const s = stateRef.current;
    if (s.phase !== 'charging') return;
    const power = clamp(s.chargePower, 0.08, 1);
    s.castPower = power;
    s.phase = 'waiting';
    s.holdingAction = false;

    s.bobberFromX = s.x + s.facing * 20;
    s.bobberFromY = ANGLER_Y - 30;
    s.bobberToX = clamp(s.x + randRange(-26, 26), 54, VIEW_W - 54);
    s.bobberToY = 324 - power * 146;
    s.bobberX = s.bobberFromX;
    s.bobberY = s.bobberFromY;
    s.flyProgress = 0;
    s.waitTimer = randRange(1.5, 3.6);
    audioRef.current.playCast();
    propsRef.current.onCastStart();
    emitLocalState();
  };

  const startReeling = () => {
    const s = stateRef.current;
    const sp = rollSpeciesForPower(s.castPower);
    s.species = sp;
    s.phase = 'reeling';
    s.fishPos = randRange(0.45, 0.72);
    s.fishTarget = randRange(0.25, 0.75);
    s.fishMoveTimer = 0.45;
    s.barH = sp.rarity === 'legend' ? 0.25 : 0.29;
    s.barPos = clamp(s.fishPos - s.barH * 0.5, 0, 1 - s.barH);
    s.barVel = 0;
    s.progress = 0.28;
    s.outOfBarTime = 0;
    s.perfect = true;

    s.hasTreasure = s.castPower >= 0.35 && Math.random() < 0.28;
    s.treasurePos = randRange(0.16, 0.78);
    s.treasureProgress = 0;
    s.treasureCollected = false;

    spawnSplash(s.bobberX, s.bobberY, 12, '#fff2b2');
    audioRef.current.playSplash(true);
    emitLocalState();
  };

  const handlePrimaryPress = (fromCanvasWater = false) => {
    const s = stateRef.current;
    if (s.phase === 'idle') {
      beginCharge();
    } else if (s.phase === 'waiting') {
      if (s.flyProgress >= 1) {
        s.phase = 'idle';
        s.holdingAction = false;
        spawnSplash(s.bobberX, s.bobberY, 6);
        audioRef.current.playSplash(false);
        emitLocalState();
      }
    } else if (s.phase === 'bite') {
      s.holdingAction = fromCanvasWater;
      startReeling();
    } else if (s.phase === 'reeling') {
      s.holdingAction = true;
    }
  };

  const handlePrimaryRelease = () => {
    const s = stateRef.current;
    s.holdingAction = false;
    if (s.phase === 'charging') {
      releaseCast();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const s = stateRef.current;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        s.keys.left = true;
        s.targetX = null;
        if (s.phase === 'idle') e.preventDefault();
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        s.keys.right = true;
        s.targetX = null;
        if (s.phase === 'idle') e.preventDefault();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          handlePrimaryPress(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const s = stateRef.current;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') s.keys.left = false;
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') s.keys.right = false;
      else if (e.code === 'Space') {
        handlePrimaryRelease();
      }
    };

    const onBlur = () => {
      const s = stateRef.current;
      s.keys.left = false;
      s.keys.right = false;
      s.holdingAction = false;
      if (s.phase === 'charging') releaseCast();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = 2;
    backdropRef.current = bakePierBackdrop(dpr);

    canvas.width = VIEW_W * dpr;
    canvas.height = VIEW_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let lastNow = performance.now();
    let lastRenderNow = 0;
    let clock = 0;

    /**
     * Отрисовка пиксельных спрайтов строго кратными 16px размерами и по целым координатам,
     * чтобы не возникало микселей (неравномерной толщины пикселей) на 2× буфере канваса.
     */
    const drawSpeciesSprite = (id: string, cx: number, cy: number, sizePx: number) => {
      const sp = SPECIES_BY_ID[id];
      const img = sp?.spritePath ? getLoadedSprite(sp.spritePath) : null;
      const dx = Math.round(cx - sizePx / 2);
      const dy = Math.round(cy - sizePx / 2);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (img) {
        ctx.drawImage(img, dx, dy, sizePx, sizePx);
      } else {
        ctx.drawImage(getPuddingCanvas(), dx, dy, sizePx, sizePx);
      }
      ctx.restore();
    };

    const drawAngler = (
      ax: number,
      name: string,
      avatarUrl: string | undefined,
      phase: AnglerPhase,
      isLocal: boolean,
      facing: 1 | -1,
      bobberX?: number,
      bobberY?: number,
      catchText?: string,
    ) => {
      const bob =
        phase === 'reeling' ? Math.sin(clock * 14) * 1.4 : Math.sin(clock * 2.2 + ax) * 0.5;
      const y = ANGLER_Y + bob;

      // Тень на солнечных досках
      ctx.fillStyle = 'rgba(42, 24, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(ax, ANGLER_Y + 18, 15, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Тело рыбака
      ctx.fillStyle = isLocal ? '#0d838f' : '#245882';
      ctx.strokeStyle = '#132a31';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(ax - 11, y - 4, 22, 18, 4);
      ctx.fill();
      ctx.stroke();

      // Ноги
      ctx.fillStyle = '#3c210e';
      ctx.fillRect(ax - 8, y + 13, 6, 5);
      ctx.fillRect(ax + 2, y + 13, 6, 5);

      // Голова / аватарка в рамке
      const headSize = 24;
      const hx = Math.round(ax - headSize / 2);
      const hy = Math.round(y - 27);
      ctx.fillStyle = '#fdfbf7';
      ctx.fillRect(hx - 1.5, hy - 1.5, headSize + 3, headSize + 3);

      const loadedImg = avatarUrl ? avatarCacheRef.current.get(avatarUrl) : null;
      const imgToDraw =
        loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0 ? loadedImg : null;

      if (imgToDraw) {
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(imgToDraw, hx, hy, headSize, headSize);
        ctx.restore();
      } else {
        ctx.fillStyle = '#e6cca2';
        ctx.fillRect(hx, hy, headSize, headSize);
        ctx.fillStyle = '#3d2712';
        ctx.font = '800 13px "Rubik", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(name.slice(0, 1).toUpperCase(), hx + headSize / 2, hy + headSize / 2 + 1);
      }
      ctx.strokeStyle = isLocal ? '#d4583f' : '#132a31';
      ctx.lineWidth = isLocal ? 2 : 1.5;
      ctx.strokeRect(hx - 1.5, hy - 1.5, headSize + 3, headSize + 3);

      // Удочка
      const rodBend =
        phase === 'charging' ? 14 : phase === 'reeling' ? -10 + Math.sin(clock * 16) * 4 : -4;
      const rodBaseX = ax + facing * 10;
      const rodBaseY = y + 3;
      const rodTipX = ax + facing * 18;
      const rodTipY = y - 34 + rodBend;

      ctx.strokeStyle = '#523017';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(rodBaseX, rodBaseY);
      ctx.quadraticCurveTo(rodBaseX + facing * 4, y - 18, rodTipX, rodTipY);
      ctx.stroke();

      // Леска и спрайт поплавка из пака
      if (
        (phase === 'waiting' || phase === 'bite' || phase === 'reeling') &&
        bobberX !== undefined &&
        bobberY !== undefined
      ) {
        const floatY =
          phase === 'bite'
            ? bobberY + 5 + Math.sin(clock * 24) * 3
            : bobberY + Math.sin(clock * 3.2 + ax) * 1.8;

        ctx.strokeStyle = isLocal ? 'rgba(255, 255, 255, 0.88)' : 'rgba(255, 255, 255, 0.48)';
        ctx.lineWidth = isLocal ? 1.5 : 1.1;
        ctx.beginPath();
        ctx.moveTo(rodTipX, rodTipY);
        ctx.quadraticCurveTo(
          (rodTipX + bobberX) * 0.5,
          Math.max(rodTipY, floatY) + 12,
          bobberX,
          floatY,
        );
        ctx.stroke();

        const bobberImg = getLoadedSprite(PROP_SPRITE_PATHS.bobber);
        if (bobberImg) {
          const bSize = 16;
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(
            bobberImg,
            Math.round(bobberX - bSize / 2),
            Math.round(floatY - bSize / 2),
            bSize,
            bSize,
          );
          ctx.restore();
        } else {
          ctx.fillStyle = '#d4583f';
          ctx.beginPath();
          ctx.arc(bobberX, floatY, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Знак поклёвки «!»
      if (phase === 'bite') {
        const popY = hy - 22 + Math.sin(clock * 20) * 2.5;
        ctx.fillStyle = '#fbf3e4';
        ctx.strokeStyle = '#d4583f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(ax - 13, popY - 13, 26, 24, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#8f2e1c';
        ctx.font = '900 17px "Rubik", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', ax, popY);
      }

      // Плашка ника
      ctx.font = '800 11px "Rubik", sans-serif';
      const label = name.length > 14 ? `${name.slice(0, 13)}…` : name;
      const lw = ctx.measureText(label).width + 12;
      const ly = ANGLER_Y + 26;
      ctx.fillStyle = isLocal ? 'rgba(251, 243, 228, 0.94)' : 'rgba(238, 216, 178, 0.88)';
      ctx.strokeStyle = isLocal ? '#0a5861' : 'rgba(61, 39, 18, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(ax - lw / 2, ly, lw, 17, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isLocal ? '#0a5861' : '#3d2712';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, ax, ly + 8.5);

      if (catchText) {
        ctx.font = '700 11px "Golos Text", sans-serif';
        const cw = ctx.measureText(catchText).width + 14;
        const cy = hy - 22;
        ctx.fillStyle = 'rgba(251, 243, 228, 0.96)';
        ctx.strokeStyle = '#7d4a08';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(ax - cw / 2, cy - 11, cw, 20, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#132a31';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(catchText, ax, cy - 1);
      }
    };

    const drawStardewBar = () => {
      const s = stateRef.current;
      if (s.phase !== 'reeling' || !s.species) return;

      const panelW = 82;
      const panelH = 272;
      const panelX = Math.round(
        clamp(s.x > VIEW_W * 0.56 ? s.x - 142 : s.x + 60, 12, VIEW_W - panelW - 12),
      );
      const panelY = 42;

      ctx.save();
      ctx.fillStyle = '#f6ebd4';
      ctx.strokeStyle = '#523017';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(panelX, panelY, panelW, panelH, 10);
      ctx.fill();
      ctx.stroke();

      const trackX = panelX + 11;
      const trackY = panelY + 13;
      const trackW = 42;
      const trackH = panelH - 26;

      const trackGrad = ctx.createLinearGradient(0, trackY, 0, trackY + trackH);
      trackGrad.addColorStop(0, '#22b2c4');
      trackGrad.addColorStop(1, '#0b4b5c');
      ctx.fillStyle = trackGrad;
      ctx.beginPath();
      ctx.roundRect(trackX, trackY, trackW, trackH, 6);
      ctx.fill();
      ctx.strokeStyle = '#132a31';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const fishInside =
        s.fishPos >= s.barPos - 0.025 && s.fishPos <= s.barPos + s.barH + 0.025;
      const barY = trackY + s.barPos * trackH;
      const barPxH = s.barH * trackH;

      ctx.fillStyle = fishInside ? 'rgba(62, 198, 125, 0.92)' : 'rgba(123, 196, 199, 0.54)';
      ctx.strokeStyle = fishInside ? '#14593a' : 'rgba(19, 42, 49, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(trackX + 2, barY, trackW - 4, barPxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(trackX + 5, barY + 3, 4, Math.max(6, barPxH - 6));

      // Спрайт сундука/ящика строго 32×32 (2× от 16×16 без микселей)
      if (s.hasTreasure && !s.treasureCollected) {
        const ty = Math.round(trackY + s.treasurePos * trackH);
        const boxImg = getLoadedSprite(PROP_SPRITE_PATHS.tackleBox);
        if (boxImg) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(boxImg, trackX + 5, ty - 16, 32, 32);
          ctx.restore();
        } else {
          ctx.fillStyle = '#7d4a08';
          ctx.fillRect(trackX + 9, ty - 8, 24, 16);
        }
        if (s.treasureProgress > 0) {
          ctx.fillStyle = '#ffe484';
          ctx.fillRect(trackX + 5, ty + 15, 32 * clamp(s.treasureProgress, 0, 1), 3.5);
        }
      }

      // Спрайт рыбы строго 32×32 (целочисленное 2× масштабирование)
      const fishY = Math.round(trackY + clamp(s.fishPos, 0.06, 0.94) * trackH);
      drawSpeciesSprite(s.species.id, trackX + trackW / 2, fishY, 32);

      // Боковая шкала прогресса
      const progX = trackX + trackW + 8;
      const progW = 12;
      ctx.fillStyle = 'rgba(19, 42, 49, 0.16)';
      ctx.beginPath();
      ctx.roundRect(progX, trackY, progW, trackH, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(19, 42, 49, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const fillH = clamp(s.progress, 0, 1) * (trackH - 4);
      const progColor =
        s.progress > 0.65 ? '#1d8054' : s.progress > 0.3 ? '#c47a1b' : '#d4583f';
      ctx.fillStyle = progColor;
      ctx.beginPath();
      ctx.roundRect(progX + 2, trackY + trackH - 2 - fillH, progW - 4, fillH, 2.5);
      ctx.fill();

      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#fbf5e8';
      ctx.textAlign = 'center';
      ctx.fillText('ТАПАЙ / ЗАЖМИ', panelX + panelW / 2, panelY + panelH + 14);
      ctx.restore();
    };

    const update = (dt: number) => {
      const s = stateRef.current;
      clock += dt;

      for (const b of s.birds) {
        b.x += b.vx * dt;
        if (b.x > VIEW_W + 30) b.x = -30;
      }

      for (const peer of peersRef.current) {
        const cur = s.peerVisualX.get(peer.clientId) ?? peer.x;
        s.peerVisualX.set(peer.clientId, cur + (peer.x - cur) * Math.min(1, dt * 8));
      }

      for (let i = s.ripples.length - 1; i >= 0; i--) {
        const r = s.ripples[i];
        r.r += 34 * dt;
        r.alpha -= 0.9 * dt;
        if (r.alpha <= 0 || r.r >= r.maxR) s.ripples.splice(i, 1);
      }

      for (let i = s.drops.length - 1; i >= 0; i--) {
        const d = s.drops[i];
        d.life += dt;
        if (d.life >= d.maxLife) {
          s.drops.splice(i, 1);
          continue;
        }
        d.vy += 320 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
      }

      if (s.banner) {
        s.banner.life += dt;
        if (s.banner.life >= s.banner.maxLife) s.banner = null;
      }

      if (s.missToast) {
        s.missToast.life += dt;
        s.missToast.y -= 22 * dt;
        if (s.missToast.life >= s.missToast.maxLife) s.missToast = null;
      }

      if (s.phase === 'idle') {
        const moveSpeed = 195;
        let moved = false;
        if (s.keys.left || s.keys.right) {
          const dir = (s.keys.right ? 1 : 0) - (s.keys.left ? 1 : 0);
          s.x = clamp(s.x + dir * moveSpeed * dt, PIER_MIN_X, PIER_MAX_X);
          if (dir !== 0) s.facing = dir as 1 | -1;
          moved = true;
        } else if (s.targetX !== null) {
          const diff = s.targetX - s.x;
          if (Math.abs(diff) <= 3) {
            s.x = s.targetX;
            s.targetX = null;
          } else {
            const dir = Math.sign(diff) as 1 | -1;
            s.facing = dir;
            s.x = clamp(
              s.x + dir * Math.min(Math.abs(diff), moveSpeed * dt),
              PIER_MIN_X,
              PIER_MAX_X,
            );
            moved = true;
          }
        }

        if (moved && performance.now() - s.lastBroadcastMoveAt > 240) {
          s.lastBroadcastMoveAt = performance.now();
          emitLocalState();
        }
      }

      if (s.phase === 'charging') {
        s.chargePower += s.chargeDir * 1.15 * dt;
        if (s.chargePower >= 1) {
          s.chargePower = 1;
          s.chargeDir = -1;
        } else if (s.chargePower <= 0.08) {
          s.chargePower = 0.08;
          s.chargeDir = 1;
        }
      }

      if (s.phase === 'waiting') {
        if (s.flyProgress < 1) {
          s.flyProgress = Math.min(1, s.flyProgress + dt * 2.4);
          const t = s.flyProgress;
          const arc = Math.sin(t * Math.PI) * 72;
          s.bobberX = s.bobberFromX + (s.bobberToX - s.bobberFromX) * t;
          s.bobberY = s.bobberFromY + (s.bobberToY - s.bobberFromY) * t - arc;
          if (s.flyProgress >= 1) {
            s.bobberX = s.bobberToX;
            s.bobberY = s.bobberToY;
            spawnSplash(s.bobberX, s.bobberY, 10);
            audioRef.current.playSplash(false);
          }
        } else {
          s.waitTimer -= dt;
          if (s.waitTimer <= 0) {
            s.phase = 'bite';
            s.biteTimer = 1.25;
            spawnSplash(s.bobberX, s.bobberY, 12, '#fff2b2');
            audioRef.current.playBite();
            emitLocalState();
          }
        }
      }

      if (s.phase === 'bite') {
        s.biteTimer -= dt;
        if (s.biteTimer <= 0) {
          s.phase = 'idle';
          s.missToast = {
            text: 'Не успел подсечь',
            x: s.x,
            y: ANGLER_Y - 46,
            life: 0,
            maxLife: 1.4,
          };
          audioRef.current.playMiss();
          emitLocalState();
        }
      }

      if (s.phase === 'reeling' && s.species) {
        const sp = s.species;

        const accel = s.holdingAction ? -3.25 : 1.7;
        s.barVel = clamp(s.barVel + accel * dt, -1.35, 1.45);
        s.barPos += s.barVel * dt;

        if (s.barPos < 0) {
          s.barPos = 0;
          if (s.barVel < 0) s.barVel = 0;
        } else if (s.barPos > 1 - s.barH) {
          s.barPos = 1 - s.barH;
          if (s.barVel > 0.24) {
            s.barVel = -s.barVel * 0.36;
          } else {
            s.barVel = 0;
          }
        }

        if (s.holdingAction) {
          audioRef.current.playReelTick();
        }

        s.fishMoveTimer -= dt;
        if (s.fishMoveTimer <= 0) {
          const diffNorm = sp.difficulty / 100;
          const baseSpan = 0.2 + diffNorm * 0.52;
          let nextTarget = s.fishPos + randRange(-baseSpan, baseSpan);

          if (sp.behavior === 'sinker' && Math.random() < 0.45) {
            nextTarget = Math.min(0.92, s.fishPos + randRange(0.22, 0.44));
          } else if (sp.behavior === 'floater' && Math.random() < 0.45) {
            nextTarget = Math.max(0.08, s.fishPos - randRange(0.22, 0.44));
          } else if (sp.behavior === 'dart' || sp.behavior === 'legend') {
            nextTarget = randRange(0.08, 0.9);
          }

          s.fishTarget = clamp(nextTarget, 0.06, 0.92);
          const minPause = sp.behavior === 'legend' ? 0.26 : sp.behavior === 'dart' ? 0.35 : 0.55;
          const maxPause =
            sp.behavior === 'smooth' ? 1.55 : sp.behavior === 'legend' ? 0.72 : 1.15;
          s.fishMoveTimer = randRange(minPause, maxPause);
        }

        const fishSpeed =
          (0.45 + (sp.difficulty / 100) * 1.05) *
          (sp.behavior === 'dart' || sp.behavior === 'legend' ? 1.25 : 1);
        const fDiff = s.fishTarget - s.fishPos;
        const maxMove = fishSpeed * dt;
        s.fishPos += clamp(
          fDiff * Math.min(1, dt * (3.5 + sp.difficulty * 0.04)),
          -maxMove,
          maxMove,
        );
        s.fishPos = clamp(s.fishPos, 0.05, 0.94);

        const inside = s.fishPos >= s.barPos - 0.025 && s.fishPos <= s.barPos + s.barH + 0.025;
        if (inside) {
          s.progress = Math.min(1, s.progress + 0.26 * dt);
        } else {
          s.outOfBarTime += dt;
          if (s.outOfBarTime > 0.2) s.perfect = false;
          s.progress = Math.max(0, s.progress - 0.19 * dt);
        }

        if (s.hasTreasure && !s.treasureCollected) {
          const onChest =
            s.treasurePos >= s.barPos - 0.02 && s.treasurePos <= s.barPos + s.barH + 0.02;
          if (onChest) {
            s.treasureProgress += dt / 1.5;
            if (s.treasureProgress >= 1) {
              s.treasureCollected = true;
              audioRef.current.playTreasure();
            }
          } else {
            s.treasureProgress = Math.max(0, s.treasureProgress - dt * 0.35);
          }
        }

        if (s.progress >= 1) {
          const sizeCm = rollSizeCm(sp);
          const points = calcCatchPoints(sp, sizeCm, s.perfect, s.treasureCollected);
          const catchEvent: FishingCatchEvent = {
            speciesId: sp.id,
            speciesName: sp.name,
            rarity: sp.rarity,
            sizeCm,
            points,
            perfect: s.perfect,
            treasure: s.treasureCollected,
          };
          s.banner = {
            species: sp,
            sizeCm,
            points,
            perfect: s.perfect,
            treasure: s.treasureCollected,
            life: 0,
            maxLife: 3.4,
          };
          s.phase = 'idle';
          s.species = null;
          s.holdingAction = false;
          spawnSplash(s.bobberX, s.bobberY, 16, '#fff2b2');
          audioRef.current.playCatch(sp.rarity === 'rare' || sp.rarity === 'legend');
          propsRef.current.onCatch(catchEvent);
          emitLocalState({ lastCatchText: `${sp.name} · ${sizeCm} см (+${points})` });
        } else if (s.progress <= 0) {
          s.phase = 'idle';
          s.species = null;
          s.holdingAction = false;
          s.missToast = {
            text: 'Рыба сорвалась',
            x: s.x,
            y: ANGLER_Y - 46,
            life: 0,
            maxLife: 1.5,
          };
          audioRef.current.playMiss();
          emitLocalState();
        }
      }
    };

    const draw = () => {
      const s = stateRef.current;
      const bg = backdropRef.current;
      if (bg) {
        ctx.drawImage(bg, 0, 0, VIEW_W, VIEW_H);
      }

      // Спокойные чайки (строго 16×16 логических = 32×32 в 2× буфере, без искажения)
      const gullImg = getLoadedSprite(PROP_SPRITE_PATHS.seagull);
      if (gullImg) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        for (const b of s.birds) {
          const by = b.y + Math.sin(clock * 2.2 + b.bobPhase) * 3;
          const sz = 16;
          ctx.drawImage(gullImg, Math.round(b.x - sz / 2), Math.round(by - sz / 2), sz, sz);
        }
        ctx.restore();
      }

      // Дневные блики солнца на лагуне
      for (const g of GLINTS) {
        const a = Math.pow(0.5 + 0.5 * Math.sin(clock * g.speed + g.phase), 3) * 0.52;
        if (a < 0.08) continue;
        ctx.fillStyle = `rgba(240, 254, 255, ${a.toFixed(2)})`;
        ctx.fillRect(g.x, g.y, g.w, 2);
      }

      // Круги на воде
      for (const r of s.ripples) {
        ctx.strokeStyle = `rgba(242, 254, 255, ${Math.max(0, r.alpha).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.r, r.r * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Кооперативные игроки
      const nowMs = Date.now();
      for (const peer of peersRef.current) {
        const px = s.peerVisualX.get(peer.clientId) ?? peer.x;
        const showCatch =
          peer.lastCatchText && peer.lastCatchAt && nowMs - peer.lastCatchAt < 4500
            ? peer.lastCatchText
            : undefined;
        drawAngler(
          px,
          peer.name,
          peer.avatarUrl,
          peer.phase,
          false,
          1,
          peer.bobberX,
          peer.bobberY,
          showCatch,
        );
      }

      // Локальный игрок
      drawAngler(
        s.x,
        propsRef.current.playerName,
        propsRef.current.playerAvatarUrl,
        s.phase,
        true,
        s.facing,
        s.bobberX,
        s.bobberY,
      );

      // Брызги
      for (const d of s.drops) {
        const alpha = 1 - d.life / d.maxLife;
        ctx.fillStyle = d.color;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.fillRect(d.x, d.y, d.size, d.size);
        ctx.globalAlpha = 1;
      }

      // Шкала силы заброса
      if (s.phase === 'charging') {
        const bx = clamp(s.x - 42, 16, VIEW_W - 100);
        const by = ANGLER_Y - 62;
        const bw = 84;
        const bh = 14;
        ctx.fillStyle = '#fbf3e4';
        ctx.strokeStyle = '#3c210e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 5);
        ctx.fill();
        ctx.stroke();

        const fillW = (bw - 4) * s.chargePower;
        ctx.fillStyle =
          s.chargePower > 0.85 ? '#d4583f' : s.chargePower > 0.45 ? '#1d8054' : '#0d838f';
        ctx.fillRect(bx + 2, by + 2, fillW, bh - 4);

        ctx.font = '800 10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#132a31';
        ctx.textAlign = 'center';
        ctx.fillText(s.chargePower > 0.88 ? 'МАКС!' : 'СИЛА ЗАБРОСА', bx + bw / 2, by - 6);
      }

      drawStardewBar();

      if (s.missToast) {
        const alpha = 1 - Math.pow(s.missToast.life / s.missToast.maxLife, 2);
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '800 13px "Rubik", sans-serif';
        const mw = ctx.measureText(s.missToast.text).width + 20;
        const mx = clamp(s.missToast.x, mw / 2 + 12, VIEW_W - mw / 2 - 12);
        ctx.fillStyle = 'rgba(251, 243, 228, 0.96)';
        ctx.strokeStyle = '#8f2e1c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(mx - mw / 2, s.missToast.y - 13, mw, 26, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#8f2e1c';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.missToast.text, mx, s.missToast.y);
        ctx.restore();
      }

      // Карточка пойманного трофея
      if (s.banner) {
        const b = s.banner;
        const fadeOut = b.life > b.maxLife - 0.45 ? (b.maxLife - b.life) / 0.45 : 1;
        const slideIn = Math.min(1, b.life / 0.18);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fadeOut));
        const bw = 326;
        const bh = 74;
        const bx = Math.round((VIEW_W - bw) / 2);
        const by = Math.round(14 - (1 - slideIn) * 14);

        ctx.fillStyle = '#fbf3e4';
        ctx.strokeStyle = b.species.rarity === 'legend' ? '#c47a1b' : '#0a5861';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 9);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e6dcc8';
        ctx.fillRect(bx + 10, by + 9, 56, 56);
        // Строго 48×48 (целочисленное 3× от 16×16 без микселей)
        drawSpeciesSprite(b.species.id, bx + 38, by + 37, 48);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '800 15px "Rubik", sans-serif';
        ctx.fillStyle = '#132a31';
        ctx.fillText(b.species.name, bx + 76, by + 13);

        ctx.font = '700 11.5px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(19, 42, 49, 0.68)';
        ctx.fillText(`${RARITY_LABELS[b.species.rarity]} · ${b.sizeCm} см`, bx + 76, by + 33);

        const tags: string[] = [];
        if (b.perfect) tags.push('ИДЕАЛЬНО ×1.5');
        if (b.treasure) tags.push('СУНДУК +90');
        if (tags.length > 0) {
          ctx.font = '800 10px "JetBrains Mono", monospace';
          ctx.fillStyle = '#14593a';
          ctx.fillText(tags.join(' · '), bx + 76, by + 50);
        }

        ctx.textAlign = 'right';
        ctx.font = '900 19px "JetBrains Mono", monospace';
        ctx.fillStyle = '#8f2e1c';
        ctx.fillText(`+${b.points}`, bx + bw - 14, by + 26);
        ctx.restore();
      }

      // Компактный статус в верхнем левом углу
      const hint =
        s.phase === 'idle'
          ? 'ЗАЖМИ КЛИК ПО ВОДЕ ИЛИ ПРОБЕЛ — ЗАБРОСИТЬ'
          : s.phase === 'charging'
            ? 'ОТПУСТИ ДЛЯ ЗАБРОСА'
            : s.phase === 'waiting'
              ? 'ЖДЁМ ПОКЛЁВКУ...'
              : s.phase === 'bite'
                ? 'КЛЮЁТ! КЛИКНИ ИЛИ ПРОБЕЛ!'
                : `ВЫВАЖИВАНИЕ · ${s.species?.name.toUpperCase() || ''}`;
      ctx.save();
      ctx.font = '800 11px "JetBrains Mono", monospace';
      const hw = ctx.measureText(hint).width + 18;
      ctx.fillStyle = s.phase === 'bite' ? 'rgba(212, 88, 63, 0.94)' : 'rgba(19, 42, 49, 0.78)';
      ctx.beginPath();
      ctx.roundRect(12, 12, hw, 24, 6);
      ctx.fill();
      ctx.fillStyle = '#fbf5e8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(hint, 21, 24);
      ctx.restore();
    };

    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      if (document.hidden) {
        lastNow = now;
        return;
      }
      const s = stateRef.current;
      const activeMotion =
        s.phase === 'charging' ||
        s.phase === 'bite' ||
        s.phase === 'reeling' ||
        s.flyProgress < 1 ||
        s.keys.left ||
        s.keys.right ||
        s.targetX !== null ||
        s.drops.length > 0 ||
        s.ripples.length > 0;
      const minStep = activeMotion ? 16 : 48;
      if (now - lastRenderNow < minStep) return;
      lastRenderNow = now;

      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      update(dt);
      draw();
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW_W,
      y: ((e.clientY - rect.top) / rect.height) * VIEW_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasCoords(e);
    const s = stateRef.current;
    if (pt && s.phase === 'idle' && pt.y >= PIER_TOP - 10) {
      s.targetX = clamp(pt.x, PIER_MIN_X, PIER_MAX_X);
      return;
    }
    handlePrimaryPress(true);
  };

  const handlePointerUp = () => {
    handlePrimaryRelease();
  };

  return (
    <div className="fishing-stage fishing-pier-stage">
      <canvas
        ref={canvasRef}
        className="fishing-canvas"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        aria-label="Причал острова — мини-игра Рыбалка"
      />
    </div>
  );
}
