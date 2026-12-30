import { useEffect, useState } from 'react';

let cachedWaterUrl: string | null = null;

/**
 * Один раз запекает бесшовный 320x320 тайл стилизованной воды Вороного
 * в стандарте «Остров Мастогория v3» (0% CPU/GPU в простое).
 */
function bakeWaterTile(): string {
  if (cachedWaterUrl) return cachedWaterUrl;

  const TILE = 320;
  const GRID = 5;

  const hash = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const pts: Array<{ x: number; y: number }> = [];
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      pts.push({
        x: gx + 0.18 + hash(gx, gy) * 0.64,
        y: gy + 0.18 + hash(gx + 19, gy + 37) * 0.64,
      });
    }
  }

  const ridgeMap = new Float32Array(TILE * TILE);
  for (let py = 0; py < TILE; py++) {
    const v0 = py / TILE;
    const sinV4 = Math.sin(v0 * Math.PI * 4) * 0.022;
    for (let px = 0; px < TILE; px++) {
      const u0 = px / TILE;
      const wx = u0 + sinV4 + Math.cos((u0 + v0) * Math.PI * 2) * 0.014;
      const wy =
        v0 + Math.cos(u0 * Math.PI * 4) * 0.022 + Math.sin((u0 - v0) * Math.PI * 2) * 0.014;

      const fx = (((wx % 1) + 1) % 1) * GRID;
      const fy = (((wy % 1) + 1) % 1) * GRID;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);

      let d1 = 999;
      let d2 = 999;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = (((ix + ox) % GRID) + GRID) % GRID;
          const cy = (((iy + oy) % GRID) + GRID) % GRID;
          const p = pts[cy * GRID + cx];
          const dx = ix + ox - cx + p.x - fx;
          const dy = iy + oy - cy + p.y - fy;
          const dist = Math.hypot(dx * 1.08, dy * 0.92);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }

      const edge = d2 - d1;
      let val = 1 - (edge - 0.085) / 0.028;
      if (val < 0) val = 0;
      else if (val > 1) val = 1;
      ridgeMap[py * TILE + px] = val * val * (3 - 2 * val);
    }
  }

  const makeLayer = (rgba: [number, number, number, number]) => {
    const c = document.createElement('canvas');
    c.width = TILE;
    c.height = TILE;
    const ctx = c.getContext('2d');
    if (!ctx) return c;
    const img = ctx.createImageData(TILE, TILE);
    const d = img.data;
    const [r, g, b, aMax] = rgba;
    for (let i = 0; i < ridgeMap.length; i++) {
      const m = ridgeMap[i];
      if (m <= 0.002) continue;
      const o = i * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = Math.round(m * aMax);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  };

  const shadowCanvas = makeLayer([4, 48, 62, 110]);
  const foamCanvas = makeLayer([176, 242, 248, 120]);

  const out = document.createElement('canvas');
  out.width = TILE;
  out.height = TILE;
  const ctx = out.getContext('2d');
  if (ctx) {
    const ox = 10;
    const oy = 12;
    for (let dy = -TILE; dy <= TILE; dy += TILE) {
      for (let dx = -TILE; dx <= TILE; dx += TILE) {
        ctx.drawImage(shadowCanvas, ox + dx, oy + dy);
      }
    }
    ctx.save();
    ctx.shadowColor = 'rgba(176, 242, 248, 0.55)';
    ctx.shadowBlur = 8;
    for (let dy = -TILE; dy <= TILE; dy += TILE) {
      for (let dx = -TILE; dx <= TILE; dx += TILE) {
        ctx.drawImage(foamCanvas, dx, dy);
      }
    }
    ctx.restore();
  }

  cachedWaterUrl = out.toDataURL('image/png');
  return cachedWaterUrl;
}

export function WaterBackdrop() {
  const [tileUrl, setTileUrl] = useState<string | null>(cachedWaterUrl);

  useEffect(() => {
    if (cachedWaterUrl) {
      setTileUrl(cachedWaterUrl);
      return;
    }
    const id = window.requestAnimationFrame(() => {
      setTileUrl(bakeWaterTile());
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  return (
    <div className="water-backdrop" aria-hidden="true">
      <div
        className="water-backdrop-tile"
        style={tileUrl ? { backgroundImage: `url("${tileUrl}")` } : undefined}
      />
      <div className="water-backdrop-grade" />
    </div>
  );
}
