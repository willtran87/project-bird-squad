import { B4, B8, blend, clamp, type Frame, ink, lumps, mix, noise, PH, PW, randomFrom, smooth } from './frame';

/** Light at a point, 0..1. `late` holds a spot back, so windows change in ones and twos. */
export type LightAt = (x: number, y: number, late: number) => number;
interface Pane { x: number; y: number; w: number; h: number; color: number; dark: number; late: number; bright: number }

/** A row of painted scenery with its own windows, drawn at its own depth. */
export class Plate {
  readonly px: Uint32Array;
  /** Pixels that catch passing light: 1 faces up, 2 faces left, 3 faces right. */
  readonly rim: Uint8Array;
  panes: Pane[] = [];
  private runs = new Int16Array(0);
  private rims = new Int16Array(0);
  readonly lamps: { x: number; y: number; color: number; every: number }[] = [];
  constructor(readonly w: number, readonly h: number) { this.px = new Uint32Array(w * h); this.rim = new Uint8Array(w * h); }
  rect(x: number, y: number, w: number, h: number, color: number, rim = 0) {
    const x0 = Math.max(0, x | 0), x1 = Math.min(this.w, (x | 0) + w | 0), y1 = Math.min(this.h, (y | 0) + h | 0);
    for (let r = Math.max(0, y | 0); r < y1; r += 1) for (let i = r * this.w + x0, last = r * this.w + x1; i < last; i += 1) { this.px[i] = color; this.rim[i] = rim; }
  }
  /** Drops windows that ended up behind something painted later. */
  cull() {
    const seen = (p: Pane) => [0, p.w - 1].every((dx) => [0, p.h - 1].every((dy) => {
      const x = p.x + dx, y = p.y + dy;
      return x < 0 || y < 0 || x >= this.w || y >= this.h || this.px[y * this.w + x] === p.dark;
    }));
    this.panes = this.panes.filter(seen);
    return this;
  }
  /** Call once the painting is done: remembers where there is anything to copy. */
  finish() {
    const runs: number[] = [], rims: number[] = [];
    for (let y = 0; y < this.h; y += 1) for (let x = 0; x < this.w; x += 1) {
      const start = x;
      while (x < this.w && this.px[y * this.w + x]) { if (this.rim[y * this.w + x]) rims.push(x, y, this.rim[y * this.w + x]); x += 1; }
      if (x > start) runs.push(y, start, x);
    }
    this.runs = Int16Array.from(runs); this.rims = Int16Array.from(rims);
    return this;
  }
  dot(x: number, y: number, color: number, rim = 0) {
    x |= 0; y |= 0;
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) { this.px[y * this.w + x] = color; this.rim[y * this.w + x] = rim; }
  }
  line(x0: number, y0: number, x1: number, y1: number, color: number, rim = 0) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i += 1) this.dot(Math.round(x0 + (x1 - x0) * i / (n || 1)), Math.round(y0 + (y1 - y0) * i / (n || 1)), color, rim);
  }

  /** Copies the scenery, then its lamps, then whatever light is passing. */
  draw(frame: Frame, ox: number, oy: number, { light, tint, wave, waveInk = 0, glow = 1, time = 0 }: PlateStyle = {}) {
    ox = Math.round(ox); oy = Math.round(oy);
    const { runs, rims, px, w } = this;
    for (let i = 0; i < runs.length; i += 3) {
      const y = runs[i] + oy, x0 = Math.max(0, runs[i + 1] + ox), x1 = Math.min(PW, runs[i + 2] + ox);
      if (y < 0 || y >= PH || x1 <= x0) continue;
      const from = runs[i] * w - ox;
      if (x1 - x0 > 24) frame.px.set(px.subarray(from + x0, from + x1), y * PW + x0);
      else for (let x = x0; x < x1; x += 1) frame.px[y * PW + x] = px[from + x];
    }
    if (wave) for (let i = 0; i < rims.length; i += 3) {
      const x = rims[i] + ox, y = rims[i + 1] + oy;
      if (x < 0 || y < 0 || x >= PW || y >= PH) continue;
      const k = wave(x, y, rims[i + 2]);
      if (k > 0.02) frame.px[y * PW + x] = blend(frame.px[y * PW + x], waveInk, Math.min(0.9, (k * 5 + B4[(y & 3) << 2 | x & 3] | 0) / 5));
    }
    if (light) for (const p of this.panes) {
      const x = p.x + ox, y = p.y + oy;
      if (x < -8 || x > PW || y < -12 || y > PH) continue;
      const k = light(x, y, p.late);
      if (k < 0.05) continue;
      // A lamp warms up in a few clear steps, never a smooth fade.
      const step = Math.min(4, Math.ceil(k * 4)) / 4, own = tint ? tint(x, y, p.color) : p.color, color = step >= 1 ? own : blend(p.dark, own, step);
      frame.rect(x, y, p.w, p.h, color);
      if (p.h > 3 && step > 0.5) frame.rect(x, y, p.w, 1, blend(color, 0xffffffff, 0.35));
      frame.shine(x + 1, y + 1, own, step * p.bright * glow * p.w * p.h / 40);
    }
    for (const lamp of this.lamps) {
      const x = lamp.x + ox, y = lamp.y + oy, on = lamp.every ? (time + noise(lamp.x, lamp.y) * lamp.every) % lamp.every < lamp.every * 0.45 : true;
      if (!on || x < 0 || x >= PW || y < 0 || y >= PH) continue;
      frame.dot(x, y, lamp.color); frame.shine(x, y, lamp.color, 0.9);
    }
  }
}
export interface PlateStyle {
  light?: LightAt;
  /** Recolours a window, for lights that answer in a Leader's colour. */
  tint?: (x: number, y: number, own: number) => number;
  /** Brightness of the ring as it crosses an edge that faces it. */
  wave?: (x: number, y: number, face: number) => number;
  waveInk?: number;
  glow?: number;
  time?: number;
}

const WARM = [0xffc866, 0xffb248, 0xffdc92, 0xff9a3c, 0xffe9b8].map(ink), COLD = [0x7fe6f2, 0xa7c8ff, 0xe48cf0, 0xff7fae].map(ink);
export const lampInk = (r: number, spread = 0.14) => r < spread ? COLD[(r / spread * COLD.length) | 0] : WARM[((r - spread) / (1 - spread) * WARM.length) | 0];

export interface SkylineStyle {
  w: number; h: number; seed: number;
  /** Rooftops lie between these heights above the bottom. */
  low: number; high: number;
  /** Building width, smallest to largest. */
  narrow: number; wide: number;
  wall: number; shade: number; edge: number;
  /** Colour the foot of the city fades into, and how much. */
  haze: number; fade: number;
  /** Window size and share that can light. */
  pane: readonly [w: number, h: number, gapX: number, gapY: number]; busy: number; bright: number;
  detail?: boolean;
  /** Raises or lowers the roofline across the width, 0..1. */
  shape?: (x: number) => number;
  spread?: number;
}

/** A row of buildings with setbacks, tanks, masts, stairs and signs. */
export function skyline(style: SkylineStyle) {
  const { w, h, low, high, pane: [pw, ph, gx, gy] } = style, plate = new Plate(w, h), rnd = randomFrom(style.seed), detail = style.detail ?? false;
  const [wall, shade, edge, haze] = [style.wall, style.shade, style.edge, style.haze].map(ink);
  const tower = (x: number, top: number, width: number) => {
    const body = blend(wall, shade, rnd() * 0.7), dark = blend(body, shade, 0.65), side = width > 14 ? Math.max(3, width * (0.16 + rnd() * 0.14) | 0) : 0;
    const tiers = width > 24 && rnd() < 0.55 ? 1 + (rnd() * 2 | 0) : 0, lit = blend(body, edge, 0.6);
    const block = (bx: number, by: number, bw: number, bh: number) => {
      plate.rect(bx, by, bw, bh, body); plate.rect(bx + bw - side, by, side, bh, dark);
      plate.rect(bx, by, bw, 1, lit, 1); plate.rect(bx, by + 1, 1, bh, lit, 2); plate.rect(bx + bw - 1, by + 1, 1, bh, dark, 3);
      if (detail && bh > 20) for (let y = by + 6; y < by + bh; y += gy * 3 + ph * 3 + 1) plate.rect(bx + 1, y, bw - side - 1, 1, blend(body, shade, 0.5));
    };
    let bx = x, by = top, bw = width;
    for (let i = 0; i < tiers; i += 1) {
      const cut = 3 + rnd() * width * 0.12 | 0, drop = 6 + rnd() * (h - top) * 0.16 | 0;
      block(bx + cut * (tiers - i), by, bw - cut * 2 * (tiers - i), drop + 1);
      by += drop;
    }
    bx = x; bw = width;
    block(bx, by, bw, h - by);
    const roofX = x + (tiers ? 6 * tiers : 0), roofW = Math.max(4, width - tiers * 12);
    // Rooftop furniture.
    const pick = rnd();
    if (pick < 0.3 && width > 12) {
      const tw = detail ? 11 + rnd() * 6 | 0 : 5 + rnd() * 3 | 0, th = tw * 0.9 | 0, tx = roofX + rnd() * Math.max(1, roofW - tw) | 0, legs = detail ? 8 : 3;
      for (let i = 0; i < 3; i += 1) plate.rect(tx + 1 + i * ((tw - 3) / 2 | 0), top - legs, 1, legs, dark);
      if (detail) { plate.line(tx + 1, top - 1, tx + tw - 2, top - legs, dark); plate.line(tx + tw - 2, top - 1, tx + 1, top - legs, dark); }
      plate.rect(tx, top - legs - th, tw, th, body); plate.rect(tx + tw - 3, top - legs - th, 3, th, dark); plate.rect(tx, top - legs - th, 1, th, lit, 2);
      for (let i = 0; i <= tw / 2; i += 1) plate.rect(tx + i - 1, top - legs - th - 1 - i * 0.6, tw - i * 2 + 2, 1, i ? body : lit, 1);
      if (detail) for (let y = top - legs - th + 3; y < top - legs; y += 4) plate.rect(tx, y, tw, 1, dark);
    } else if (pick < 0.62) {
      const mast = 8 + rnd() * (high - low) * 0.22 | 0, mx = roofX + roofW * (0.3 + rnd() * 0.4) | 0;
      plate.rect(mx, top - mast, 1, mast, lit, 2);
      if (width > 16) plate.rect(mx - 1, top - mast * 0.45, 3, mast * 0.45, body);
      for (let y = top - mast + 4; y < top - 3; y += 5) plate.rect(mx - 2, y, 5, 1, dark);
      plate.lamps.push({ x: mx, y: top - mast, color: ink(0xff4a5e), every: 1.6 + rnd() });
    } else if (pick < 0.8 && width > 12) {
      for (let i = 0, ax = roofX + 2; i < 3 && ax < roofX + roofW - 6; i += 1, ax += 8) { plate.rect(ax, top - 3, 6, 3, dark); plate.rect(ax, top - 3, 6, 1, lit, 1); }
    }
    if (detail && width > 30 && rnd() < 0.5) {
      // A fire stair down the front.
      const fx = x + 4 + rnd() * (width - side - 22) | 0;
      for (let y = by + 12; y < h; y += 16) { plate.rect(fx, y, 14, 1, lit, 1); plate.rect(fx, y - 4, 1, 4, dark); plate.rect(fx + 13, y - 4, 1, 4, dark); plate.line(fx + ((y / 16 | 0) & 1 ? 1 : 12), y, fx + ((y / 16 | 0) & 1 ? 12 : 1), y + 15, dark); }
    }
    const strips = rnd() < 0.18, share = style.busy * (0.45 + rnd() * 0.9), spread = style.spread ?? 0.14, tone = rnd();
    for (let y = by + gy + 2; y < h - ph; y += ph + gy) for (let px = x + gx + 1; px + pw < x + width - side; px += pw + gx) {
      const glass = blend(body, shade, detail ? 0.85 : 0.6);
      plate.rect(px, y, pw, strips ? ph + gy : ph, glass);
      if (rnd() < share) plate.panes.push({ x: px, y, w: pw, h: strips ? ph + gy : ph, color: rnd() < 0.75 ? lampInk(tone, spread) : lampInk(rnd(), spread), dark: glass, late: rnd(), bright: style.bright });
    }
  };
  for (let x = -6; x < w;) {
    const width = mix(style.narrow, style.wide, rnd() ** 1.4) | 0, roof = style.shape?.(x + width / 2) ?? 1;
    tower(x, h - (low + (high - low) * roof * (0.35 + rnd() * 0.65)) | 0, width);
    x += width - (rnd() * 3 | 0);
  }
  plate.cull();
  // The foot of the city sinks into haze.
  for (let y = 0; y < h; y += 1) {
    const k = smooth(h - high * 0.95, h, y) * style.fade;
    if (k > 0) for (let x = 0; x < w; x += 1) if (plate.px[y * w + x] && B4[(y & 3) << 2 | x & 3] < k * 1.25) plate.px[y * w + x] = blend(plate.px[y * w + x], haze, Math.ceil(k * 5) / 6);
  }
  return plate.finish();
}

export interface SkyStyle {
  /** Colours from the top down, with where each one sits, 0..1. */
  bands: readonly (readonly [at: number, hex: number])[];
  stars?: number;
  moon?: readonly [x: number, y: number, r: number, hex: number, plain?: boolean];
  /** Cloud inks from the shaded underside to the lit edge. */
  clouds?: readonly number[];
  /** Share of sky covered, 0..1, and where it lies. */
  cover?: number; top?: number; bottom?: number;
  /** Where the light comes from. */
  sun?: readonly [x: number, y: number];
  seed?: number;
}

/** A dithered sky with stars, a moon and rolling clouds. */
export class Sky {
  private readonly base = new Uint32Array(PW * PH);
  private readonly field: Float32Array;
  private readonly puff: Float32Array;
  private readonly done = new Uint32Array(PW * PH);
  private place = '';
  private readonly inks: number[];
  private readonly stars: (readonly [number, number, number])[];
  constructor(private readonly style: SkyStyle) {
    const bands = style.bands.map(([at, hex]) => [at, ink(hex)] as const), seed = style.seed ?? 3;
    for (let y = 0; y < PH; y += 1) {
      const v = y / PH;
      let i = 0;
      while (i < bands.length - 2 && v > bands[i + 1][0]) i += 1;
      const t = clamp((v - bands[i][0]) / (bands[i + 1][0] - bands[i][0])) * 5;
      // Five even steps between colours, with the joins dithered.
      for (let x = 0; x < PW; x += 1) this.base[y * PW + x] = blend(bands[i][1], bands[i + 1][1], Math.min(5, t + B8[(y & 7) << 3 | x & 7] | 0) / 5);
    }
    const { moon } = style;
    if (moon) {
      const [mx, my, r, hex, plain] = moon, face = ink(hex);
      for (let y = Math.max(0, my - r * 4 | 0); y < Math.min(PH, my + r * 4); y += 1) for (let x = Math.max(0, mx - r * 4 | 0); x < Math.min(PW, mx + r * 4); x += 1) {
        const d = Math.hypot(x - mx, y - my) / r, i = y * PW + x;
        if (d <= 1) {
          const crater = !plain && [[-0.3, -0.25, 0.26], [0.35, 0.1, 0.2], [-0.1, 0.45, 0.17], [0.15, -0.5, 0.12]].some(([cx, cy, cr]) => Math.hypot((x - mx) / r - cx, (y - my) / r - cy) < cr);
          this.base[i] = blend(face, this.base[i], (crater ? 0.24 : 0) + (d > 0.8 && x > mx && !plain ? 0.22 : 0));
        } else {
          const k = Math.max(0, (4 - d) / 3);
          this.base[i] = blend(this.base[i], face, ((k * k * 0.42) * 8 + B8[(y & 7) << 3 | x & 7] | 0) / 8);
        }
      }
    }
    this.stars = Array.from({ length: style.stars ?? 0 }, (_, i) => [noise(i, 41) * PW | 0, noise(i, 42) ** 1.6 * PH * 0.62 | 0, noise(i, 43)] as const);
    this.field = lumps(PW, 200, 6, 4, seed, 2.4);
    this.puff = lumps(PW, 200, 24, 2, seed + 5, 1.6);
    this.inks = (style.clouds ?? []).map(ink);
  }

  /** Clouds move a whole pixel at a time, so most frames reuse the last sky. */
  draw(frame: Frame, time: number, shiftX = 0) {
    const drift = Math.floor(time * 6 + shiftX), place = String(drift);
    if (place !== this.place) { this.paint(drift + PW * 4); this.place = place; }
    frame.px.set(this.done);
    for (const [x, y, r] of this.stars) {
      const i = y * PW + x, twinkle = Math.sin(time * (1.5 + r * 3) + r * 40);
      if (twinkle < -0.55 || this.done[i] !== this.base[i]) continue;
      frame.px[i] = blend(frame.px[i], 0xffffffff, twinkle > 0.6 ? 0.9 : 0.35 + r * 0.3);
      if (r > 0.93 && twinkle > 0.3) for (const o of [-1, 1, -PW, PW]) if (i + o >= 0) frame.px[i + o] = blend(frame.px[i + o], 0xffffffff, 0.3);
    }
  }

  private paint(drift: number) {
    const { style, inks, field, puff, done } = this, last = inks.length - 1;
    done.set(this.base);
    if (last < 0) return;
    const top = (style.top ?? 0) * PH, bottom = (style.bottom ?? 0.6) * PH, cover = style.cover ?? 0.5, [sx, sy] = style.sun ?? [0.5, 0], roll = drift + (drift >> 1);
    for (let y = Math.max(0, top | 0); y < Math.min(PH, bottom); y += 1) {
      const v = (y - top) / (bottom - top), shelf = Math.min(1, Math.min(v, 1 - v) * 5), row = Math.min(199, v * 200 | 0) * PW, above = Math.max(0, (v * 200 | 0) - 4) * PW, low = ((y / PH - sy) * 0.8) ** 2;
      for (let x = 0; x < PW; x += 1) {
        const a = field[row + (x + drift) % PW] * 0.72 + puff[row + (x + roll) % PW] * 0.28, d = a * shelf - (1 - cover);
        if (d <= 0) continue;
        const b = B4[(y & 3) << 2 | x & 3];
        if (d < 0.035 && b > d / 0.035) continue;
        // Compare with the cloud a little nearer the light: thinner there means a lit edge.
        const away = sx - x / PW, lean = clamp(away * 14, -5, 5) | 0;
        const towards = field[above + (x + drift + lean) % PW] * 0.72 + puff[above + (x + roll) % PW] * 0.28;
        const tone = 0.32 + (a - towards) * 7 + Math.max(0, 1 - Math.sqrt(away * away + low) * 1.15) * 0.55 - d * 1.5;
        done[y * PW + x] = inks[clamp(tone * last + b, 0, last) | 0];
      }
    }
  }
}

/** Streets of blocks seen from above, back to front, on a two-to-one grid. */
export function district(w: number, h: number, seed: number, { wall, shade, top, street, busy = 0.5 }: { wall: number; shade: number; top: number; street: number; busy?: number }) {
  const plate = new Plate(w, h), rnd = randomFrom(seed), [left, right, roof, road] = [wall, shade, top, street].map(ink);
  plate.rect(0, 0, w, h, road);
  const cars: { x: number; y: number; slope: number; at: number; away: boolean }[] = [];
  const cell = 46;
  for (let row = -2; row * cell / 4 < h + 160; row += 1) for (let col = -1; col * cell < w + cell; col += 1) {
    const cx = col * cell + (row & 1) * cell / 2, cy = row * cell / 4;
    // Avenues run along both diagonals; traffic uses them.
    const across = col * 2 + (row & 1), down = (row + across) / 2, up = (row - across) / 2;
    if (((down % 6) + 6) % 6 === 0 || ((up % 7) + 7) % 7 === 0) {
      const slope = ((down % 6) + 6) % 6 === 0 ? -1 : 1;
      plate.line(cx - cell / 4, cy - slope * cell / 8, cx + cell / 4, cy + slope * cell / 8, blend(road, left, 0.55));
      if (rnd() < 0.5) cars.push({ x: cx, y: cy, slope, at: rnd(), away: rnd() < 0.5 });
      continue;
    }
    const half = cell / 2 - 5 - (rnd() * 4 | 0), tall = 12 + (rnd() ** 2.2) * 88 + noise(col, row >> 2) * 16 | 0, face = blend(left, right, rnd() * 0.4), dark = blend(right, road, rnd() * 0.4), cap = blend(roof, left, rnd() * 0.5);
    prism(plate, cx, cy, half, tall, face, dark, cap, rnd, busy);
  }
  return { plate: plate.cull().finish(), cars };
}

function prism(plate: Plate, cx: number, cy: number, half: number, tall: number, face: number, dark: number, cap: number, rnd: () => number, busy: number) {
  const lit = blend(cap, 0xffffffff, 0.2);
  for (let i = 0; i < half; i += 1) {
    // Two walls meet at the near corner; each column drops half a pixel as it goes out.
    const base = cy + half / 2 - i / 2;
    plate.rect(cx - i - 1, base - tall, 1, tall, face, i === half - 1 ? 2 : 0);
    plate.rect(cx + i, base - tall, 1, tall, dark, i === half - 1 ? 3 : 0);
  }
  for (let y = -half / 2; y <= half / 2; y += 0.5) {
    const span = half - Math.abs(y) * 2;
    if (span > 0) plate.rect(cx - span, cy - tall + y, span * 2, 1, cap, 0);
  }
  plate.line(cx - half, cy - tall, cx - 1, cy - tall + half / 2, lit, 2); plate.line(cx, cy - tall + half / 2, cx + half - 1, cy - tall, lit, 1);
  plate.line(cx - half, cy - tall, cx, cy - tall - half / 2, blend(cap, dark, 0.5), 1);
  const kit = rnd();
  if (kit < 0.35 && half > 12) {
    const x = cx - 5 + rnd() * 6, y = cy - tall - 2 + rnd() * 3;
    plate.rect(x, y - 6, 9, 7, face); plate.rect(x + 5, y - 6, 4, 7, dark); plate.rect(x, y - 7, 9, 1, lit, 1);
  } else if (kit < 0.55) {
    const mast = 10 + rnd() * 18 | 0;
    plate.rect(cx, cy - tall - mast, 1, mast, lit, 2);
    plate.lamps.push({ x: cx, y: cy - tall - mast, color: ink(0xff4a5e), every: 1.8 + rnd() });
  } else if (kit < 0.7) for (let i = 0; i < 3; i += 1) { plate.rect(cx - 8 + i * 6, cy - tall - 3 + i, 4, 3, dark); plate.rect(cx - 8 + i * 6, cy - tall - 4 + i, 4, 1, lit, 1); }
  const tone = rnd();
  for (const side of [-1, 1]) for (let i = 3; i + 3 < half; i += 5) for (let y = 6; y < tall - 5; y += 7) {
    const x = side < 0 ? cx - i - 3 : cx + i, wy = cy + half / 2 - (i + 1.5) / 2 - tall + y;
    const glass = blend(side < 0 ? face : dark, 0xff000000, 0.28);
    plate.rect(x, wy, 3, 4, glass);
    if (rnd() < busy) plate.panes.push({ x, y: Math.round(wy), w: 3, h: 4, color: lampInk(rnd() < 0.7 ? tone : rnd()), dark: glass, late: rnd(), bright: 0.8 });
  }
}
