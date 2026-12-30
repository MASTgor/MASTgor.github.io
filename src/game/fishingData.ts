export type FishRarity = 'common' | 'uncommon' | 'rare' | 'legend';
export type FishBehavior = 'smooth' | 'mixed' | 'dart' | 'sinker' | 'floater' | 'legend';

export interface FishSpecies {
  id: string;
  name: string;
  rarity: FishRarity;
  basePoints: number;
  minCm: number;
  maxCm: number;
  /** 18 (спокойная) .. 90 (легендарная) */
  difficulty: number;
  behavior: FishBehavior;
  /** Минимальная сила заброса (0..1) */
  minPower: number;
  weight: number;
  /** Путь к PNG-спрайту в public/fishing/sprites/ (если нет — используется пиксельная матрица) */
  spritePath?: string;
}

export const RARITY_LABELS: Record<FishRarity, string> = {
  common: 'Обычная',
  uncommon: 'Необычная',
  rare: 'Редкая',
  legend: 'Легендарная',
};

export const FISH_SPECIES: FishSpecies[] = [
  {
    id: 'trout',
    name: 'Форель',
    rarity: 'common',
    basePoints: 15,
    minCm: 18,
    maxCm: 36,
    difficulty: 20,
    behavior: 'smooth',
    minPower: 0,
    weight: 26,
    spritePath: '/fishing/sprites/trout.png',
  },
  {
    id: 'clownfish',
    name: 'Рыба-клоун',
    rarity: 'common',
    basePoints: 25,
    minCm: 10,
    maxCm: 20,
    difficulty: 28,
    behavior: 'mixed',
    minPower: 0,
    weight: 22,
    spritePath: '/fishing/sprites/clownfish.png',
  },
  {
    id: 'starfish',
    name: 'Морская звезда',
    rarity: 'common',
    basePoints: 35,
    minCm: 14,
    maxCm: 28,
    difficulty: 30,
    behavior: 'floater',
    minPower: 0.08,
    weight: 18,
    spritePath: '/fishing/sprites/starfish.png',
  },
  {
    id: 'pufferfish',
    name: 'Рыба-фугу',
    rarity: 'uncommon',
    basePoints: 50,
    minCm: 16,
    maxCm: 32,
    difficulty: 42,
    behavior: 'floater',
    minPower: 0.18,
    weight: 16,
    spritePath: '/fishing/sprites/pufferfish.png',
  },
  {
    id: 'crab',
    name: 'Береговой краб',
    rarity: 'uncommon',
    basePoints: 65,
    minCm: 16,
    maxCm: 34,
    difficulty: 48,
    behavior: 'sinker',
    minPower: 0.24,
    weight: 14,
    spritePath: '/fishing/sprites/crab.png',
  },
  {
    id: 'eel',
    name: 'Морской угорь',
    rarity: 'uncommon',
    basePoints: 80,
    minCm: 55,
    maxCm: 120,
    difficulty: 56,
    behavior: 'dart',
    minPower: 0.34,
    weight: 12,
    spritePath: '/fishing/sprites/eel.png',
  },
  {
    id: 'tuna',
    name: 'Тунец',
    rarity: 'rare',
    basePoints: 115,
    minCm: 70,
    maxCm: 145,
    difficulty: 66,
    behavior: 'dart',
    minPower: 0.45,
    weight: 10,
    spritePath: '/fishing/sprites/tuna.png',
  },
  {
    id: 'octopus',
    name: 'Осьминог',
    rarity: 'rare',
    basePoints: 140,
    minCm: 40,
    maxCm: 90,
    difficulty: 72,
    behavior: 'sinker',
    minPower: 0.52,
    weight: 8,
    spritePath: '/fishing/sprites/octopus.png',
  },
  {
    id: 'lobster',
    name: 'Королевский лобстер',
    rarity: 'rare',
    basePoints: 165,
    minCm: 32,
    maxCm: 64,
    difficulty: 76,
    behavior: 'mixed',
    minPower: 0.58,
    weight: 6.5,
    spritePath: '/fishing/sprites/lobster.png',
  },
  {
    id: 'seahorse',
    name: 'Золотой конёк',
    rarity: 'rare',
    basePoints: 185,
    minCm: 14,
    maxCm: 28,
    difficulty: 80,
    behavior: 'floater',
    minPower: 0.65,
    weight: 5.5,
    spritePath: '/fishing/sprites/seahorse.png',
  },
  {
    id: 'oyster_pearl',
    name: 'Жемчужина',
    rarity: 'legend',
    basePoints: 220,
    minCm: 10,
    maxCm: 18,
    difficulty: 84,
    behavior: 'sinker',
    minPower: 0.7,
    weight: 4,
    spritePath: '/fishing/sprites/oyster_pearl.png',
  },
  {
    id: 'pudding',
    name: 'Золотой пудинг',
    rarity: 'legend',
    basePoints: 260,
    minCm: 18,
    maxCm: 32,
    difficulty: 89,
    behavior: 'legend',
    minPower: 0.74,
    weight: 3.5,
  },
];

export const SPECIES_BY_ID: Record<string, FishSpecies> = Object.fromEntries(
  FISH_SPECIES.map((s) => [s.id, s]),
);

export const PROP_SPRITE_PATHS = {
  bobber: '/fishing/sprites/bobber.png',
  tackleBox: '/fishing/sprites/tackle_box.png',
  seagull: '/fishing/sprites/seagull.png',
} as const;

const PUDDING_PIXELS = [
  '................',
  '....oooooooo....',
  '...okkkkkkkko...',
  '..okkhkkkkkkko..',
  '..okpkpkpkpkpo..',
  '.ooppppppppppoo.',
  '.opphpppppppppo.',
  '.oppppppppppppo.',
  'owwppppppppppwwo',
  'owwwwwwwwwwwwwwo',
  '.oooooooooooooo.',
  '................',
];

const PUDDING_PALETTE: Record<string, string> = {
  o: '#4d2a12',
  k: '#c47a1b',
  p: '#f6d27a',
  h: '#fff7d6',
  w: '#fbf3e4',
};

let puddingCanvasCache: HTMLCanvasElement | null = null;
let puddingDataUrlCache: string | null = null;
const loadedImages = new Map<string, HTMLImageElement>();

export function getPuddingCanvas(): HTMLCanvasElement {
  if (puddingCanvasCache) return puddingCanvasCache;
  const px = 2;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const offsetY = 4;
    for (let y = 0; y < PUDDING_PIXELS.length; y++) {
      const row = PUDDING_PIXELS[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        const col = PUDDING_PALETTE[ch];
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x * px, offsetY + y * px, px, px);
      }
    }
  }
  puddingCanvasCache = canvas;
  return canvas;
}

export function getFishSpriteUrl(id: string): string {
  const sp = SPECIES_BY_ID[id];
  if (sp?.spritePath) return sp.spritePath;
  if (puddingDataUrlCache) return puddingDataUrlCache;
  if (typeof document === 'undefined') return '';
  puddingDataUrlCache = getPuddingCanvas().toDataURL('image/png');
  return puddingDataUrlCache;
}

export function preloadFishingSprites(): void {
  if (typeof window === 'undefined') return;
  const paths = [
    ...FISH_SPECIES.map((s) => s.spritePath).filter((p): p is string => Boolean(p)),
    ...Object.values(PROP_SPRITE_PATHS),
  ];
  for (const path of paths) {
    if (loadedImages.has(path)) continue;
    const img = new Image();
    img.src = path;
    loadedImages.set(path, img);
  }
}

export function getLoadedSprite(path: string): HTMLImageElement | null {
  const img = loadedImages.get(path);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

export function rollSpeciesForPower(power: number): FishSpecies {
  const clamped = Math.max(0, Math.min(1, power));
  const pool = FISH_SPECIES.filter((s) => clamped >= s.minPower * 0.85);
  const weighted = pool.map((s) => {
    let w = s.weight;
    if (s.rarity === 'rare') w *= 0.65 + clamped * 1.45;
    if (s.rarity === 'legend') w *= clamped >= 0.7 ? 0.55 + clamped * 1.7 : 0.08;
    if (s.rarity === 'common') w *= 1.25 - clamped * 0.55;
    return { s, w: Math.max(0.2, w) };
  });
  const total = weighted.reduce((acc, item) => acc + item.w, 0);
  let r = Math.random() * total;
  for (const item of weighted) {
    r -= item.w;
    if (r <= 0) return item.s;
  }
  return weighted[weighted.length - 1].s;
}

export function rollSizeCm(species: FishSpecies): number {
  const t = Math.random();
  return Math.round(species.minCm + t * (species.maxCm - species.minCm));
}

export function calcCatchPoints(
  species: FishSpecies,
  sizeCm: number,
  perfect: boolean,
  treasure: boolean,
): number {
  const ratio =
    species.maxCm > species.minCm
      ? Math.max(0, Math.min(1, (sizeCm - species.minCm) / (species.maxCm - species.minCm)))
      : 0.5;
  const sizeBonus = Math.round(species.basePoints * 0.25 * ratio);
  let total = species.basePoints + sizeBonus;
  if (perfect) total = Math.round(total * 1.5);
  if (treasure) total += 90;
  return total;
}
