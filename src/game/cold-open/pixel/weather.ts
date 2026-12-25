import { B4, B8, blend, clamp, type Frame, ink, noise, PH, PW } from './frame';

/** The call itself: a thin bright ring, a trail of dithered light, and motes. */
export function drawCall(f: Frame, cx: number, cy: number, radius: number, squash: number, color: number, k: number, time: number) {
  if (k <= 0.02 || radius < 2) return;
  const c = ink(color), hot = blend(c, 0xffffffff, 0.55), trail = Math.min(46, 8 + radius * 0.16), top = Math.max(0, Math.floor(cy - radius * squash) - 1), bottom = Math.min(PH - 1, Math.ceil(cy + radius * squash) + 1);
  const put = (x: number, y: number) => {
    if (x < 0 || x >= PW) return;
    const d = radius - Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) / squash), i = y * PW + x;
    if (d < -0.6 || d > trail) return;
    if (d < 2) { f.px[i] = blend(f.px[i], hot, Math.min(1, k * (d < 1 ? 1.5 : 1))); return; }
    const echo = Math.abs(d - trail * 0.45) < 0.7 ? 0.3 : 0, v = ((1 - d / trail) ** 2 * 0.72 + echo) * k, step = (v * 8 + B4[(y & 3) << 2 | x & 3] | 0) / 8;
    if (step) f.px[i] = blend(f.px[i], c, step);
  };
  for (let y = top; y <= bottom; y += 1) {
    const dy = (y + 0.5 - cy) / squash, outer = Math.sqrt(Math.max(0, (radius + 1) ** 2 - dy * dy)), inner = Math.sqrt(Math.max(0, (radius - trail) ** 2 - dy * dy)) * (Math.abs(dy) < radius - trail ? 1 : 0);
    for (let x = Math.floor(cx - outer); x <= cx - inner; x += 1) put(x, y);
    for (let x = Math.ceil(Math.max(cx - inner + 1, cx + inner)); x <= cx + outer; x += 1) put(x, y);
  }
  // Specks of light ride the front and fall behind it.
  for (let i = 0; i < 40; i += 1) {
    const a = noise(i, 7) * Math.PI * 2 + time * 0.12, lag = (noise(i, 8) + time * 0.7) % 1, r = radius - lag * trail * 1.5, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * squash;
    f.spark(x, y, c, (1 - lag) * k * 1.2);
    if (lag < 0.3) f.spark(x + 1, y, c, k * 0.4);
  }
  for (let i = 0; i < 28; i += 1) { const a = i / 28 * Math.PI * 2; f.shine(cx + Math.cos(a) * (radius - 3), cy + Math.sin(a) * (radius - 3) * squash, c, k * 5); }
}

/** Slanting rain in three depths. Drops are worked out from the clock, so any
 * moment can be drawn on its own. `floor` is where they burst. */
export function drawRain(f: Frame, time: number, amount: number, { color = 0xa9c4f4, floor, wind = 0.24 }: { color?: number; floor?: (x: number) => number; wind?: number } = {}) {
  const c = ink(color);
  for (let i = 0; i < 230 * amount; i += 1) {
    const depth = i % 7 ? noise(i, 11) * 0.5 : 1, speed = 300 + depth * 380, long = 4 + depth * 13, cycle = PH + 60 + noise(i, 12) * 120;
    const fall = time * speed + noise(i, 13) * cycle, y = fall % cycle - 20, lap = Math.floor(fall / cycle);
    const x = noise(i, lap % 97 + 14) * (PW + 140) - y * wind;
    for (let k = 0; k < long; k += 1) f.spark(x + k * wind, y - k, c, (0.1 + depth * 0.2) * (1 - k / long * 0.7));
  }
  if (!floor) return;
  for (let i = 0; i < 46 * amount; i += 1) {
    const life = (time * 2.6 + noise(i, 21)) % 1, lap = Math.floor(time * 2.6 + noise(i, 21)), x = noise(i, lap % 89 + 22) * PW | 0, y = floor(x);
    if (y >= PH || life > 0.5) continue;
    const r = 1 + life * 6, up = Math.sin(life * 2 * Math.PI) * 3;
    f.spark(x - r, y - up, c, 0.5); f.spark(x + r, y - up, c, 0.5);
    if (life < 0.2) f.spark(x, y - 2 - life * 14, c, 0.6);
  }
}

/** Lights far out of focus: soft discs that drift and shimmer. */
export function drawBokeh(f: Frame, spots: readonly (readonly [x: number, y: number, r: number, color: number, on: number])[], time: number, warmth: number, warm: number, shift: number) {
  const hot = ink(warm);
  for (const [sx, sy, r, color, on] of spots) {
    const x0 = sx + shift * (0.5 + r * 0.03), k = (0.3 + 0.14 * Math.sin(time * (0.5 + on) + on * 30)) * (0.7 + warmth * 0.7), c = blend(color, hot, warmth * 0.8);
    for (let y = Math.max(0, Math.floor(sy - r)); y <= Math.min(PH - 1, sy + r); y += 1) for (let x = Math.max(0, Math.floor(x0 - r)); x <= Math.min(PW - 1, x0 + r); x += 1) {
      const d = Math.hypot(x + 0.5 - x0, y + 0.5 - sy) / r;
      if (d > 1) continue;
      // Brighter at the rim, the way a lens draws a point.
      const v = (k * (0.55 + d * d * 0.7) * 10 + B4[(y & 3) << 2 | x & 3] | 0) / 10;
      if (v) f.px[y * PW + x] = blend(f.px[y * PW + x], c, v);
    }
    f.shine(sx, sy, c, k * r * 0.12);
  }
}

/** Embers, dust or breath: `place` gives position and strength for each speck. */
export function drawMotes(f: Frame, count: number, color: number, place: (i: number) => readonly [x: number, y: number, k: number, size?: number]) {
  const c = ink(color);
  for (let i = 0; i < count; i += 1) {
    const [x, y, k, size = 1] = place(i);
    if (k <= 0) continue;
    for (let a = 0; a < size; a += 1) for (let b = 0; b < size; b += 1) f.spark(x + a, y + b, c, k);
  }
}

/** One loose feather, turning as it falls. */
export function drawFeather(f: Frame, x: number, y: number, size: number, turn: number, tilt: number, light: number, dark: number, k = 1) {
  const c = Math.cos(tilt), s = Math.sin(tilt), wide = Math.max(0.22, Math.abs(Math.cos(turn))) * size * 0.2, a = ink(light), b = ink(dark);
  for (let u = -size / 2; u <= size / 2; u += 0.6) {
    const t = u / size + 0.5, w = wide * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) ** 0.7, bend = Math.sin(t * Math.PI) * size * 0.12;
    for (let v = -w; v <= w; v += 0.6) {
      const px = x + u * c - (v + bend) * s | 0, py = y + u * s + (v + bend) * c | 0;
      if (px < 0 || py < 0 || px >= PW || py >= PH || (k < 1 && B8[(py & 7) << 3 | px & 7] > k)) continue;
      f.px[py * PW + px] = Math.abs(v) < 0.5 ? blend(a, b, 0.6) : v * Math.cos(turn) > 0 ? b : a;
    }
  }
}

/** Copies what stands above a waterline into the water, broken up by ripples. */
export function drawWater(f: Frame, line: number, bottom: number, time: number, deep: number, shine: number, drift = 0) {
  const d = ink(deep), s = ink(shine);
  for (let y = line; y < bottom; y += 1) {
    const depth = y - line, near = depth / (bottom - line), from = clamp(Math.round(line - 1 - depth * 0.92 + Math.sin(depth * 0.5 - time * 3) * (0.6 + near * 1.4)), 0, PH - 1);
    for (let x = 0; x < PW; x += 1) {
      const wave = Math.sin((x + drift) * 0.03 + depth * (0.5 - near * 0.22) + time * 2.2) + Math.sin((x + drift) * 0.013 - depth * 0.31 - time * 1.4);
      const sx = clamp(Math.round(x + wave * (0.7 + near * 4)), 0, PW - 1), c = f.px[from * PW + sx], i = y * PW + x;
      f.px[i] = blend(c, d, clamp(0.4 + near * 0.28 + wave * 0.05));
      if (wave > 1.72 - near * 0.12 && B4[(y & 3) << 2 | x & 3] > 0.35) f.px[i] = blend(f.px[i], s, 0.35);
    }
  }
}

/** Low cloud sliding past in front of the scenery. */
/** One breath on a cold night: `p` runs from leaving the beak to gone. */
export function drawBreath(f: Frame, field: Float32Array, w: number, x: number, y: number, p: number, color: number, strength: number) {
  const c = ink(color), cx = x - 8 - p * 58, cy = y + p * 7 - p * p * 20, rx = 9 + p * 44, ry = 5 + p * 20, k = strength * Math.min(1, p * 9) * (1 - p) ** 1.2;
  for (let py = Math.max(0, cy - ry | 0); py < Math.min(PH, cy + ry); py += 1) for (let px = Math.max(0, cx - rx | 0); px < Math.min(PW, cx + rx); px += 1) {
    const d = ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2;
    if (d >= 1) continue;
    const curl = field[(((py - cy + 30) * 1.2 | 0) % 60) * w + (((px + p * 90) * 2 | 0) % w + w) % w], v = (1 - d) * k * (0.3 + curl * 1.4), step = (v * 6 + B4[(py & 3) << 2 | px & 3] | 0) / 6;
    if (step > 0) f.px[py * PW + px] = blend(f.px[py * PW + px], c, Math.min(0.6, step));
  }
}
export function drawMist(f: Frame, field: Float32Array, w: number, h: number, top: number, bottom: number, drift: number, color: number, strength: number) {
  const c = ink(color);
  for (let y = Math.max(0, top); y < Math.min(PH, bottom); y += 1) {
    const v = (y - top) / (bottom - top), shelf = Math.sin(v * Math.PI), row = (v * (h - 1) | 0) * w;
    for (let x = 0; x < PW; x += 1) {
      const k = (field[row + ((x + drift | 0) % w + w) % w] - 0.42) * 2.4 * shelf * strength, step = (k * 6 + B4[(y & 3) << 2 | x & 3] | 0) / 6;
      if (step > 0) f.px[y * PW + x] = blend(f.px[y * PW + x], c, Math.min(0.8, step));
    }
  }
}

/** Where a blow lands: ragged spikes that burst out and burn away from the middle. */
export function drawBurst(f: Frame, x: number, y: number, r: number, p: number, color: number, seed: number) {
  if (p <= 0 || p >= 1) return;
  const c = ink(color), size = r * (0.55 + 0.45 * (1 - (1 - p) ** 3)), hollow = size * Math.max(0, p - 0.35) * 1.5, spikes = 15;
  for (let py = Math.max(0, y - size | 0); py < Math.min(PH, y + size); py += 1) for (let px = Math.max(0, x - size | 0); px < Math.min(PW, x + size); px += 1) {
    const dx = px - x, dy = py - y, d = Math.hypot(dx, dy);
    if (d < hollow || d > size) continue;
    const turn = (Math.atan2(dy, dx) / Math.PI / 2 + 0.5) * spikes, n = turn | 0, long = size * (0.22 + 0.78 * noise(n % spikes, seed)) * (1 - Math.abs((turn - n) * 2 - 1)) ** 0.8;
    if (d < long * 0.62) f.px[py * PW + px] = 0xffffffff; else if (d < long) f.px[py * PW + px] = c;
  }
}

/** A cut through the air: one bright crescent, thickest in the middle. */
export function drawSlash(f: Frame, x: number, y: number, angle: number, r: number, p: number, color: number) {
  if (p <= 0 || p >= 1) return;
  const c = ink(color), head = -1.25 + Math.min(1, p * 3.2) * 2.5, tail = -1.25 + Math.max(0, p - 0.25) / 0.75 * 2.5, cx = x - Math.cos(angle) * r, cy = y - Math.sin(angle) * r;
  for (let a = tail; a < head; a += 0.6 / r) {
    const wide = r * 0.17 * Math.cos(a / 1.25 * Math.PI / 2) * (1 - p * 0.6);
    for (let k = -wide; k < wide * 0.6; k += 0.7) f.dot(cx + Math.cos(angle + a) * (r + k), cy + Math.sin(angle + a) * (r + k), k > -wide * 0.35 ? 0xffffffff : c);
  }
}

/** The light a fast bird leaves behind it. */
export function drawTrail(f: Frame, color: number, wide: number, path: (back: number) => readonly [number, number]) {
  const c = ink(color);
  for (let j = 0; j < 22; j += 1) {
    const [x, y] = path(j / 22), k = 1 - j / 22, r = wide * k;
    for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
      const px = x + dx | 0, py = y + dy | 0;
      if (px < 0 || py < 0 || px >= PW || py >= PH || dx * dx + dy * dy > r * r || B4[(py & 3) << 2 | px & 3] > k * 0.7) continue;
      f.px[py * PW + px] = blend(f.px[py * PW + px], c, 0.34);
    }
  }
}
