/** The pixel stage of the cold open: one 640x360 picture, drawn from code.
 * Nothing here knows about Phaser, so frames can be made and checked in Node. */
export const PW = 640, PH = 360;

/** 0xRRGGBB to the byte order canvas pixels use. */
export const ink = (hex: number) => (0xff000000 | (hex & 0xff) << 16 | hex & 0xff00 | hex >>> 16 & 0xff) >>> 0;
export const inks = (...hexes: number[]) => hexes.map(ink);

/** Blends two inks; the result is always opaque. */
export function blend(a: number, b: number, t: number) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const k = t * 256 | 0;
  const rb = (a & 0xff00ff) + (((b & 0xff00ff) - (a & 0xff00ff)) * k >> 8) & 0xff00ff;
  const g = (a & 0xff00) + (((b & 0xff00) - (a & 0xff00)) * k >> 8) & 0xff00;
  return (0xff000000 | rb | g) >>> 0;
}

/** Adds light to an ink without ever wrapping round. */
export function lighten(a: number, light: number, k: number) {
  const r = Math.min(255, (a & 255) + (light & 255) * k), g = Math.min(255, (a >>> 8 & 255) + (light >>> 8 & 255) * k), b = Math.min(255, (a >>> 16 & 255) + (light >>> 16 & 255) * k);
  return (0xff000000 | b << 16 | g << 8 | r) >>> 0;
}

/** Steady pseudo-random numbers, so weather and windows look the same every time. */
export const noise = (a: number, b = 0) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
export function randomFrom(seed: number) {
  let s = seed | 0;
  return () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const clamp = (v: number, lo = 0, hi = 1) => v < lo ? lo : v > hi ? hi : v;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Ordered dither thresholds, 0..1: 4x4 for shading, 8x8 for skies and fades. */
export const B4 = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], (v) => (v + 0.5) / 16);
export const B8 = Float32Array.from({ length: 64 }, (_, i) => {
  let x = i & 7, y = i >> 3, v = 0;
  for (let bit = 4, weight = 1; bit; bit >>= 1, weight *= 4) v += (((x & bit ? 1 : 0) ^ (y & bit ? 1 : 0)) * 2 + (y & bit ? 1 : 0)) * weight;
  return (v + 0.5) / 64;
});

/** Glow is gathered on a coarse grid, blurred, then dithered back on. */
const GX = PW / 8, GY = PH / 8;

export class Frame {
  readonly px = new Uint32Array(PW * PH);
  private readonly glow = new Float32Array((GX + 1) * (GY + 1) * 3);
  private readonly spare = new Float32Array((GX + 1) * (GY + 1) * 3);
  private lit = false;

  dot(x: number, y: number, color: number) { if (x >= 0 && y >= 0 && x < PW && y < PH) this.px[(y | 0) * PW + (x | 0)] = color; }
  /** Adds light to one pixel in even steps. */
  spark(x: number, y: number, light: number, k: number) {
    x |= 0; y |= 0;
    if (x >= 0 && y >= 0 && x < PW && y < PH) { const i = y * PW + x; this.px[i] = lighten(this.px[i], light, k); }
  }
  rect(x: number, y: number, w: number, h: number, color: number) {
    const x0 = Math.max(0, x | 0), x1 = Math.min(PW, (x | 0) + w), y1 = Math.min(PH, (y | 0) + h);
    if (x1 > x0) for (let r = Math.max(0, y | 0); r < y1; r += 1) this.px.fill(color, r * PW + x0, r * PW + x1);
  }
  line(x0: number, y0: number, x1: number, y1: number, color: number, k = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i += 1) {
      const x = Math.round(x0 + (x1 - x0) * i / (n || 1)), y = Math.round(y0 + (y1 - y0) * i / (n || 1));
      if (k >= 1) this.dot(x, y, color); else this.spark(x, y, color, k);
    }
  }

  /** A light source: feeds the glow, draws nothing by itself. */
  shine(x: number, y: number, light: number, k: number) {
    const gx = x / 8, gy = y / 8;
    if (gx < 0 || gy < 0 || gx >= GX || gy >= GY) return;
    const i = ((gy | 0) * (GX + 1) + (gx | 0)) * 3, g = this.glow;
    g[i] += (light & 255) * k; g[i + 1] += (light >>> 8 & 255) * k; g[i + 2] += (light >>> 16 & 255) * k;
    this.lit = true;
  }

  /** A strong lamp: a hot centre and a long faint skirt, `r` pixels wide. */
  halo(x: number, y: number, light: number, k: number, r: number) {
    const cx = x / 8 - 0.5, cy = y / 8 - 0.5, reach = r / 8, share = k / (reach * reach) * 1.9;
    for (let gy = Math.max(0, Math.ceil(cy - reach)); gy <= Math.min(GY - 1, cy + reach); gy += 1) for (let gx = Math.max(0, Math.ceil(cx - reach)); gx <= Math.min(GX - 1, cx + reach); gx += 1) {
      const d = ((gx - cx) ** 2 + (gy - cy) ** 2) / (reach * reach), q = 1 - d;
      if (q > 0) this.shine(gx * 8, gy * 8, light, share * q * q / (1 + d * 14));
    }
  }

  /** Spreads the gathered light over the picture in dithered steps. */
  bloom(strength = 1, radius = 2) {
    if (!strength) { this.glow.fill(0); return; }
    if (!this.lit) return;
    const w = GX + 1, h = GY + 1, { glow, spare, px } = this, STEP = 10, CAP = 150;
    for (let pass = 0; pass < 2; pass += 1) {
      this.blur(glow, spare, w, h, radius, 3, w * 3);
      this.blur(spare, glow, h, w, radius, w * 3, 3);
    }
    // Bright places level off instead of burning out, and keep their colour.
    for (let i = 0; i < glow.length; i += 3) {
      const most = Math.max(glow[i], glow[i + 1], glow[i + 2]), k = most > 0.5 ? CAP * (1 - Math.exp(-most * strength / CAP)) / most / STEP : 0;
      glow[i] *= k; glow[i + 1] *= k; glow[i + 2] *= k;
    }
    for (let y = 0; y < PH; y += 1) {
      const fy = Math.max(0, y / 8 - 0.5), gy = fy | 0, ty = fy - gy, a = gy * w * 3, b = Math.min(GY, gy + 1) * w * 3, B = (y & 3) << 2;
      for (let cell = -1; cell < GX; cell += 1) {
        const l = Math.max(0, cell) * 3, r = Math.min(GX, cell + 1) * 3;
        const r0 = glow[a + l] * (1 - ty) + glow[b + l] * ty, r1 = glow[a + r] * (1 - ty) + glow[b + r] * ty;
        const g0 = glow[a + l + 1] * (1 - ty) + glow[b + l + 1] * ty, g1 = glow[a + r + 1] * (1 - ty) + glow[b + r + 1] * ty;
        const b0 = glow[a + l + 2] * (1 - ty) + glow[b + l + 2] * ty, b1 = glow[a + r + 2] * (1 - ty) + glow[b + r + 2] * ty;
        if (r0 + r1 + g0 + g1 + b0 + b1 < 0.12) continue;
        for (let k = cell < 0 ? 4 : 0, x = cell * 8 + 4 + k; k < 8 && x < PW; k += 1, x += 1) {
          const t = (k + 0.5) / 8, d = B4[B | x & 3], o = y * PW + x, p = px[o];
          const R = p & 255, G = p >>> 8 & 255, U = p >>> 16 & 255;
          // Screened, so lamps keep their colour inside their own glow.
          const nr = R + ((r0 + (r1 - r0) * t + d | 0) * STEP * (255 - R) >> 8), ng = G + ((g0 + (g1 - g0) * t + d | 0) * STEP * (255 - G) >> 8), nb = U + ((b0 + (b1 - b0) * t + d | 0) * STEP * (255 - U) >> 8);
          px[o] = (0xff000000 | nb << 16 | ng << 8 | nr) >>> 0;
        }
      }
    }
    glow.fill(0);
    this.lit = false;
  }

  private blur(from: Float32Array, to: Float32Array, along: number, lines: number, radius: number, step: number, stride: number) {
    const share = 1 / (radius * 2 + 1);
    for (let line = 0; line < lines; line += 1) for (let c = 0; c < 3; c += 1) {
      const base = line * stride + c;
      let sum = 0;
      for (let i = -radius; i < along; i += 1) {
        if (i + radius < along) sum += from[base + (i + radius) * step];
        if (i > radius) sum -= from[base + (i - radius - 1) * step];
        if (i >= 0) to[base + i * step] = sum * share;
      }
    }
  }

  /** Darkens the corners in dithered steps towards one deep ink. */
  vignette(color: number) {
    const { px } = this, map = corners(), rb = color & 0xff00ff, g = color & 0xff00;
    for (let i = 0; i < map.length; i += 2) {
      const o = map[i], k = map[i + 1], p = px[o];
      px[o] = (0xff000000 | (p & 0xff00ff) * (8 - k) + rb * k >>> 3 & 0xff00ff | (p & 0xff00) * (8 - k) + g * k >>> 3 & 0xff00) >>> 0;
    }
  }

  /** Copies another picture over this one, pixel by pixel in dither order. */
  dissolve(from: Uint32Array, amount: number) {
    for (let i = 0; i < this.px.length; i += 1) if (B8[(i / PW & 7) << 3 | i % PW & 7] >= amount) this.px[i] = from[i];
  }
}

/** Every darkened pixel and its step, worked out once. */
let cornerMap: Uint32Array | undefined;
function corners() {
  if (cornerMap) return cornerMap;
  const list: number[] = [];
  for (let y = 0; y < PH; y += 1) for (let x = 0, dy = ((y - PH / 2) / PH) ** 2 * 1.5; x < PW; x += 1) {
    const dx = (x - PW / 2) / PW, k = Math.min(7, (dx * dx * 1.5 + dy - 0.22) * 18 + B4[(y & 3) << 2 | x & 3] | 0);
    if (k > 0) list.push(y * PW + x, k);
  }
  return cornerMap = Uint32Array.from(list);
}

/** A tileable field of soft lumps, 0..1, for clouds and smoke. */
export function lumps(w: number, h: number, cells: number, octaves: number, seed: number, squash = 1) {
  const out = new Float32Array(w * h);
  let total = 0;
  for (let o = 0, size = cells, weight = 1; o < octaves; o += 1, size *= 2, weight *= 0.5) {
    const rows = Math.max(1, Math.round(size * h / w * squash));
    const grid = Float32Array.from({ length: size * rows }, (_, i) => noise(i, seed + o * 17));
    total += weight;
    for (let y = 0; y < h; y += 1) {
      const gy = y / h * rows, y0 = gy | 0, ty = smooth(0, 1, gy - y0), a = y0 % rows * size, b = (y0 + 1) % rows * size;
      for (let x = 0; x < w; x += 1) {
        const gx = x / w * size, x0 = gx | 0, tx = smooth(0, 1, gx - x0), x1 = (x0 + 1) % size;
        out[y * w + x] += weight * mix(mix(grid[a + x0], grid[a + x1], tx), mix(grid[b + x0], grid[b + x1], tx), ty);
      }
    }
  }
  for (let i = 0; i < out.length; i += 1) out[i] /= total;
  return out;
}
