import { B4, blend, clamp, type Frame, ink, noise, PH, PW } from './frame';

/** Eight inks from deepest shadow to brightest light, shifting hue on the way. */
const RAMPS = {
  chestnut: [0x1b0c14, 0x361620, 0x5a2422, 0x843a24, 0xad5628, 0xd17c36, 0xeca858, 0xfcdc98],
  umber: [0x130c14, 0x271a20, 0x43292a, 0x634034, 0x875d44, 0xab815c, 0xcfa97e, 0xf0d8b0],
  cream: [0x2b2432, 0x4b4150, 0x766a74, 0xa3958f, 0xc7b8a6, 0xe2d5bd, 0xf4ead2, 0xfffaea],
  soot: [0x07070d, 0x0e0f19, 0x191a28, 0x272a3c, 0x3b4054, 0x555c70, 0x7a8494, 0xacb6c0],
  slate: [0x11131f, 0x1f2434, 0x343c50, 0x4e5a70, 0x6f7d92, 0x95a3b3, 0xbecad2, 0xe8f0f0],
  beak: [0x15121a, 0x2a2429, 0x463c3c, 0x665850, 0x8a7a68, 0xb3a184, 0xd9c8a2, 0xf8ecc8],
  horn: [0x1f1208, 0x44260c, 0x764311, 0xa9661a, 0xd58c26, 0xf0b240, 0xfcd670, 0xfff2b4],
  scarf: [0x2a0d14, 0x521a1c, 0x842c20, 0xb64424, 0xdd6428, 0xf4893a, 0xfeb35c, 0xffdf9c],
  olive: [0x0c1212, 0x18231f, 0x283a2f, 0x3c5540, 0x567452, 0x779667, 0xa1b982, 0xd3dcab],
  leather: [0x160c0f, 0x2e191a, 0x4e2c22, 0x74452c, 0x9b643a, 0xbf884f, 0xdeb072, 0xf6dca6],
  steel: [0x0c0e16, 0x1a1e2b, 0x2e3547, 0x4b5569, 0x70798c, 0x9ca5b3, 0xcad2da, 0xffffff],
  tar: [0x050409, 0x0c0a16, 0x161229, 0x241c44, 0x382b63, 0x554689, 0x7d70ae, 0xb7b0d8],
  cloak: [0x07070e, 0x10101c, 0x1b1c2e, 0x2a2c43, 0x3d405b, 0x575b77, 0x7d8298, 0xb2b7c4],
  rust: [0x17080f, 0x331018, 0x5a1a1e, 0x872a22, 0xb23f27, 0xd8613a, 0xf28f5e, 0xffcb9e],
  teal: [0x06151d, 0x0b2a35, 0x124650, 0x1c686c, 0x2c8f89, 0x4cb5a6, 0x85d8c4, 0xcaf4e2],
  gold: [0x221307, 0x46290a, 0x77490e, 0xaa7012, 0xd89a1c, 0xf5c136, 0xffe06c, 0xfff6bc],
  mustard: [0x1d100b, 0x3e2410, 0x6a4114, 0x986319, 0xc48a22, 0xe6b03a, 0xf9d265, 0xfff0ae],
  denim: [0x0a1020, 0x141f38, 0x213254, 0x334a73, 0x4a6792, 0x6b89b0, 0x98b0cd, 0xcfdeeb],
  snow: [0x2c3042, 0x4c5268, 0x787f94, 0xa5abb9, 0xcacfd8, 0xe3e7ea, 0xf5f7f6, 0xffffff],
  lilac: [0x1f0b2a, 0x3f1749, 0x6b276c, 0x983d8c, 0xc25bab, 0xe083c4, 0xf4b1dc, 0xffe2f3],
  aqua: [0x07182a, 0x0c2f4a, 0x124f6c, 0x1b778d, 0x2ea2a8, 0x57c7bd, 0x95e4d2, 0xd8faec],
  azure: [0x0a0c2c, 0x131b54, 0x1c3186, 0x2850b6, 0x3c78da, 0x64a2ee, 0x9ccbf8, 0xdaf0ff],
  ruddy: [0x170a10, 0x35151b, 0x5c2620, 0x874028, 0xb06238, 0xd18c55, 0xebb982, 0xfde4bc],
  mouth: [0x20060c, 0x480f18, 0x7d1c24, 0xb23436, 0xd85a50, 0xf08a76, 0xfbb9a2, 0xffe0cf],
  stone: [0x0d0f18, 0x191d2a, 0x292f40, 0x3d4458, 0x565e72, 0x767e8f, 0x9da4af, 0xcdd2d6],
  brick: [0x130c15, 0x271722, 0x42262e, 0x613a3a, 0x845549, 0xa8775f, 0xcaa182, 0xead0b0],
} as const;
export type Mat = keyof typeof RAMPS | 'pupil' | 'glint' | 'iris' | 'void';
const NAMES = Object.keys(RAMPS) as (keyof typeof RAMPS)[];
const FLAT: Record<string, number> = { pupil: 60, glint: 61, iris: 62, void: 63 };
export const matId = (name: Mat) => FLAT[name] ?? NAMES.indexOf(name as keyof typeof RAMPS) + 1;

/** Steps of coloured light that can be laid over a ramp. */
const RIMS = 8;
export interface Grade {
  /** What the scene's own light does to every colour. */
  tint: number; wash: number;
  /** Colour of the call as it passes. */
  rim: number;
  iris?: number;
  /** Eyes that shine by themselves. */
  fierce?: boolean;
}

/** Every material in every light step, ready to look up. */
export function palette({ tint, wash, rim, iris = 0x8a4a22, fierce }: Grade) {
  const lut = new Uint32Array(64 * RIMS * 8), shade = ink(tint), glow = ink(rim);
  const add = (id: number, hex: number, level: number, plain = false, body = 1) => {
    const c = ink(hex);
    const night = plain ? c : blend(c, (0xff000000 | (c >>> 16 & 255) * (shade >>> 16 & 255) / 255 << 16 | ((c >>> 8 & 255) * (shade >>> 8 & 255) / 255 & 255) << 8 | (c & 255) * (shade & 255) / 255) >>> 0, wash);
    for (let r = 0; r < RIMS; r += 1) {
      const k = plain ? 0 : r / (RIMS - 1);
      // Coloured light keeps some of the feather's own colour.
      const own = blend(glow, ink(hex), 0.35), v = (0.2 + level / 9) * k * body;
      const ch = (s: number) => Math.min(255, (night >>> s & 255) + (own >>> s & 255) * v) | 0;
      lut[id << 6 | r << 3 | level] = (0xff000000 | ch(16) << 16 | ch(8) << 8 | ch(0)) >>> 0;
    }
  };
  NAMES.forEach((name, i) => RAMPS[name].forEach((hex, level, all) => {
    // Black feathers take far less light than white ones.
    const mid = all[4], pale = ((mid >> 16) * 0.3 + (mid >> 8 & 255) * 0.59 + (mid & 255) * 0.11) / 255;
    add(i + 1, hex, level, false, Math.min(1.1, 0.42 + pale));
  }));
  for (let level = 0; level < 8; level += 1) {
    add(FLAT.pupil, [0x04040a, 0x04040a, 0x06060e, 0x0a0a14, 0x10101e, 0x18182a, 0x22243a, 0x30344c][level], level);
    add(FLAT.glint, 0xffffff, level, true);
    add(FLAT.void, 0x020308, level, true);
    const c = blend(ink(0x0a0508), ink(iris), clamp((level + 1) / 6)), bright = level > 5 ? blend(c, ink(0xffffff), (level - 5) * 0.28) : c;
    const back = (bright & 255) << 16 | bright & 0xff00 | bright >>> 16 & 255;
    add(FLAT.iris, back, level, fierce);
  }
  return lut;
}

export type Points = readonly number[];
/** A smooth line through points given as x, y, x, y… */
export function curve(p: Points, closed = true, detail = 7): number[] {
  const n = p.length / 2, out: number[] = [], at = (i: number) => closed ? (i + n) % n : clamp(i, 0, n - 1);
  for (let i = 0; i < (closed ? n : n - 1); i += 1) {
    const [a, b, c, d] = [at(i - 1), i, at(i + 1), at(i + 2)];
    for (let k = 0; k < detail; k += 1) {
      const t = k / detail, t2 = t * t, t3 = t2 * t;
      for (let q = 0; q < 2; q += 1) out.push(0.5 * (2 * p[b * 2 + q] + (p[c * 2 + q] - p[a * 2 + q]) * t + (2 * p[a * 2 + q] - 5 * p[b * 2 + q] + 4 * p[c * 2 + q] - p[d * 2 + q]) * t2 + (3 * p[b * 2 + q] - p[a * 2 + q] - 3 * p[c * 2 + q] + p[d * 2 + q]) * t3));
    }
  }
  if (!closed) out.push(p[n * 2 - 2], p[n * 2 - 1]);
  return out;
}

/** Calls `span` for every row of a filled outline. */
function scan(poly: number[], h: number, span: (y: number, x0: number, x1: number) => void) {
  let top = Infinity, bottom = -Infinity;
  for (let i = 1; i < poly.length; i += 2) { top = Math.min(top, poly[i]); bottom = Math.max(bottom, poly[i]); }
  for (let y = Math.max(0, Math.floor(top)); y <= Math.min(h - 1, Math.ceil(bottom)); y += 1) {
    const cuts: number[] = [], cy = y + 0.5;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const ya = poly[j + 1], yb = poly[i + 1];
      if ((ya <= cy) !== (yb <= cy)) cuts.push(poly[j] + (cy - ya) / (yb - ya) * (poly[i] - poly[j]));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) span(y, Math.ceil(cuts[i] - 0.5), Math.floor(cuts[i + 1] - 0.5));
  }
}
export function inside(poly: number[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    if ((poly[i + 1] > y) !== (poly[j + 1] > y) && x < (poly[j] - poly[i]) * (y - poly[i + 1]) / (poly[j + 1] - poly[i + 1]) + poly[i]) hit = !hit;
  }
  return hit;
}

export interface BlobStyle {
  /** How far in from the edge the surface keeps rising. */
  round?: number;
  tone?: number;
  /** Folds and creases: a line, its width and its height. */
  folds?: readonly (readonly [line: Points, width: number, height: number])[];
  /** Extra tone per pixel; `d` is the distance to the edge. */
  paint?: (x: number, y: number, d: number) => number;
  /** Another material per pixel, for markings and woven cloth. */
  dye?: (x: number, y: number) => Mat | undefined;
  /** Darkness of the drawn edge. */
  edge?: number;
}
export interface Coat {
  mat: (x: number, y: number) => Mat;
  /** Lines the feathers follow, from the face backwards. */
  flow: readonly Points[];
  /** Feather length and width at a point. */
  size: (x: number, y: number) => readonly [number, number];
  /** Feathers further from here are laid down first. */
  from: readonly [number, number];
  tone?: (x: number, y: number, at: number) => number;
  /** How strongly each feather stands out. */
  relief?: number;
  seed?: number;
  /** Where feathers may take root, when not everywhere. */
  within?: (x: number, y: number) => boolean;
}

/** A picture that still knows its surface: material, tone and which way each
 * pixel faces. Lit only when it is drawn, so the call can sweep across it. */
export class Sculpt {
  readonly mat: Uint8Array;
  readonly tone: Float32Array;
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  /** Set to draw only where nothing is yet, for legs and tails. */
  behind = false;
  private near?: Float32Array;
  private reach?: Int16Array;
  constructor(readonly w: number, readonly h: number) {
    this.mat = new Uint8Array(w * h);
    this.tone = new Float32Array(w * h);
    this.nx = new Float32Array(w * h);
    this.ny = new Float32Array(w * h);
  }
  clear() { this.mat.fill(0); this.reach = undefined; return this; }
  /** First and last filled column of every row, worked out on the first draw. */
  private get rows() {
    if (this.reach) return this.reach;
    const reach = this.reach = new Int16Array(this.h * 2);
    for (let y = 0; y < this.h; y += 1) {
      let a = 0, b = this.w - 1;
      while (a <= b && !this.mat[y * this.w + a]) a += 1;
      while (b >= a && !this.mat[y * this.w + b]) b -= 1;
      reach[y * 2] = a; reach[y * 2 + 1] = b + 1;
    }
    return reach;
  }
  /** Room to sort solids by distance, for jointed birds. */
  get depth() { return this.near ??= new Float32Array(this.w * this.h); }
  put(x: number, y: number, mat: number, tone: number, nx = 0, ny = 0) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    if (this.behind && this.mat[i]) return;
    this.mat[i] = mat; this.tone[i] = tone; this.nx[i] = nx; this.ny[i] = ny;
  }

  /** A rounded solid with a closed smooth outline. */
  blob(points: Points, mat: Mat, { round = 40, tone = 0, folds = [], paint, dye, edge = 1.4 }: BlobStyle = {}, sharp = false) {
    const { w, h } = this, poly = sharp ? [...points] : curve(points), id = matId(mat);
    const far = new Float32Array(w * h);
    let left = w, right = 0, top = h, bottom = 0;
    scan(poly, h, (y, a, b) => {
      const x0 = Math.max(0, a), x1 = Math.min(w - 1, b);
      if (x1 < x0) return;
      far.fill(1e4, y * w + x0, y * w + x1 + 1);
      left = Math.min(left, x0); right = Math.max(right, x1); top = Math.min(top, y); bottom = Math.max(bottom, y);
    });
    if (right < left) return this;
    // Two passes give every pixel its distance to the edge. The picture's own border is not an edge.
    for (let y = top; y <= bottom; y += 1) for (let x = left; x <= right; x += 1) {
      const i = y * w + x;
      if (!far[i]) continue;
      const u = y ? far[i - w] : 1e4, l = x ? far[i - 1] : 1e4, ul = x && y ? far[i - w - 1] : 1e4, ur = y && x < w - 1 ? far[i - w + 1] : 1e4;
      far[i] = Math.min(far[i], u + 1, l + 1, ul + 1.41, ur + 1.41);
    }
    for (let y = bottom; y >= top; y -= 1) for (let x = right; x >= left; x -= 1) {
      const i = y * w + x;
      if (!far[i]) continue;
      const d = y < h - 1 ? far[i + w] : 1e4, r = x < w - 1 ? far[i + 1] : 1e4, dl = x && y < h - 1 ? far[i + w - 1] : 1e4, dr = x < w - 1 && y < h - 1 ? far[i + w + 1] : 1e4;
      far[i] = Math.min(far[i], d + 1, r + 1, dl + 1.41, dr + 1.41);
    }
    const bw = right - left + 3, bh = bottom - top + 3;
    let height = new Float32Array(bw * bh);
    for (let y = top; y <= bottom; y += 1) for (let x = left; x <= right; x += 1) {
      const q = Math.min(1, far[y * w + x] / round);
      height[(y - top + 1) * bw + x - left + 1] = round * Math.sqrt(1 - (1 - q) ** 2);
    }
    const soft = Math.max(1, Math.min(9, round / 7 | 0));
    for (let pass = 0; pass < 2; pass += 1) height = soften(height, bw, bh, soft);
    for (const [line, width, tall] of folds) {
      const path = curve(line, false, 5);
      const reach = width * 2.4, xs = path.filter((_, i) => !(i & 1)), ys = path.filter((_, i) => i & 1);
      const [x0, x1] = [Math.min(...xs) - reach - left + 1, Math.max(...xs) + reach - left + 1], [y0, y1] = [Math.min(...ys) - reach - top + 1, Math.max(...ys) + reach - top + 1];
      for (let y = Math.max(0, y0 | 0); y < Math.min(bh, y1); y += 1) for (let x = Math.max(0, x0 | 0); x < Math.min(bw, x1); x += 1) {
        const d = toPath(path, x + left - 1, y + top - 1);
        if (d < reach) height[y * bw + x] += tall * Math.exp(-((d / width) ** 2));
      }
    }
    for (let y = top; y <= bottom; y += 1) for (let x = left; x <= right; x += 1) {
      const i = y * w + x, d = far[i];
      if (!d) continue;
      const o = (y - top + 1) * bw + x - left + 1;
      const gx = (height[o - 1] - height[o + 1]) / 2, gy = (height[o - bw] - height[o + bw]) / 2, n = Math.sqrt(gx * gx + gy * gy + 1);
      const other = dye?.(x, y);
      this.mat[i] = other ? matId(other) : id;
      this.nx[i] = gx / n; this.ny[i] = gy / n;
      this.tone[i] = tone + (paint?.(x, y, d) ?? 0) - (d < 1.2 ? edge : d < 2.2 ? edge * 0.4 : 0);
    }
    return this;
  }

  /** Lays feathers over everything already sculpted, back to front. */
  feather({ mat, flow, size, from, tone, relief = 1, seed = 1, within }: Coat) {
    const { w, h } = this, paths = flow.map((line) => curve(line, false, 5));
    const sites: [x: number, y: number, rank: number][] = [];
    for (let y = 0, row = 0; y < h; row += 1) {
      const [length, width] = size(w / 2, y);
      for (let x = (row & 1) * width * 0.5; x < w; x += width * 0.85) {
        const px = x + (noise(x, y + seed) - 0.5) * width * 0.8, py = y + (noise(y, x + seed) - 0.5) * length * 0.3;
        if (px >= 0 && py >= 0 && px < w && py < h && this.mat[(py | 0) * w + (px | 0)] && (!within || within(px, py))) sites.push([px, py, Math.hypot(px - from[0], py - from[1])]);
      }
      y += Math.max(1.5, length * 0.3);
    }
    sites.sort((a, b) => b[2] - a[2]);
    const { nx, ny } = this, bx = nx.slice(), by = ny.slice();
    for (const [x, y] of sites) {
      const [length, width] = size(x, y), root = (y | 0) * w + (x | 0), r = noise(x * 3.1, y * 1.7 + seed);
      this.plume(x, y, heading(paths, x, y) + (r - 0.5) * 0.3, length * (0.85 + r * 0.3), width, matId(mat(x, y)), (tone?.(x, y, r) ?? 0) + (r - 0.5) * 0.9, relief, bx, by, bx[root], by[root]);
    }
    return this;
  }

  /** One feather: rounded tip, bright rim, dark under the feather above. */
  plume(x: number, y: number, angle: number, length: number, width: number, mat: number, tone: number, relief = 1, bx?: Float32Array, by?: Float32Array, ox = 0, oy = 0) {
    const c = Math.cos(angle), s = Math.sin(angle), half = width / 2, reach = Math.max(length, half) + 1;
    const x0 = Math.max(0, Math.floor(x + Math.min(0, c * length) - half - 1)), x1 = Math.min(this.w - 1, Math.ceil(x + Math.max(0, c * length) + half + 1));
    const y0 = Math.max(0, Math.floor(y + Math.min(0, s * length) - half - 1)), y1 = Math.min(this.h - 1, Math.ceil(y + Math.max(0, s * length) + half + 1));
    if (reach <= 0) return;
    for (let py = y0; py <= y1; py += 1) for (let px = x0; px <= x1; px += 1) {
      const dx = px + 0.5 - x, dy = py + 0.5 - y, u = (dx * c + dy * s) / length, v = (dy * c - dx * s) / half;
      if (u < 0 || u > 1) continue;
      const wide = u < 0.62 ? 0.72 + u * 0.45 : Math.sqrt(Math.max(0, 1 - ((u - 0.62) / 0.38) ** 2)), side = Math.abs(v);
      if (side > wide) continue;
      const i = py * this.w + px, inBody = bx && this.mat[i];
      if (this.behind && this.mat[i]) continue;
      const nx = inBody ? bx![i] : ox, ny = inBody ? by![i] : oy;
      const rim = u > 0.55 && wide - side < 0.34 ? 0.85 : 0, shaft = side < 0.16 && u < 0.85 ? 0.35 : 0;
      this.mat[i] = mat;
      this.tone[i] = tone + (rim + shaft - (1 - u) ** 2 * 1.7) * relief;
      this.nx[i] = clamp(nx + (c * (u - 0.4) * 0.35 - s * v * 0.3) * relief, -0.98, 0.98);
      this.ny[i] = clamp(ny + (s * (u - 0.4) * 0.35 + c * v * 0.3) * relief, -0.98, 0.98);
    }
  }

  /** A strap, cord or crack along a line; `paint` gets the way along and across, -1..1. */
  strip(line: Points, width: number, mat: Mat, tone = 0, paint?: (along: number, across: number) => number, taper = 1) {
    const path = curve(line, false, 6), id = matId(mat);
    let walked = 0;
    for (let i = 0; i + 3 < path.length; i += 2) {
      const dx = path[i + 2] - path[i], dy = path[i + 3] - path[i + 1], n = Math.hypot(dx, dy) || 1, steps = Math.ceil(n * 1.6);
      const half = width / 2 * (1 + (taper - 1) * i / path.length);
      for (let k = 0; k <= steps; k += 1) for (let o = -half; o <= half; o += 0.6) {
        const t = k / steps, across = half ? o / half : 0;
        this.put(path[i] + dx * t - dy / n * o, path[i + 1] + dy * t + dx / n * o, id, tone + (paint?.(walked + n * t, across) ?? 0) - (Math.abs(across) > 0.8 && width > 3 ? 1.1 : 0), -dy / n * across * 0.75, dx / n * across * 0.75);
      }
      walked += n;
    }
    return this;
  }

  /** A ball with true curvature: eyes, beads, rivets. */
  ball(cx: number, cy: number, r: number, mat: Mat, tone = 0, squash = 1) {
    const id = matId(mat);
    for (let y = Math.floor(cy - r * squash); y <= cy + r * squash; y += 1) for (let x = Math.floor(cx - r); x <= cx + r; x += 1) {
      const nx = (x + 0.5 - cx) / r, ny = (y + 0.5 - cy) / (r * squash);
      if (nx * nx + ny * ny <= 1) this.put(x, y, id, tone, nx * 0.95, ny * 0.95);
    }
    return this;
  }

  eye(x: number, y: number, r: number, lids: Mat, look = -0.2) {
    this.ball(x, y, r + Math.max(1.5, r * 0.24), lids, -0.6);
    const id = matId('iris'), dark = matId('pupil');
    for (let py = Math.floor(y - r); py <= y + r; py += 1) for (let px = Math.floor(x - r); px <= x + r; px += 1) {
      const dx = (px + 0.5 - x) / r, dy = (py + 0.5 - y) / r, d = Math.hypot(dx, dy);
      if (d > 1) continue;
      const pupil = Math.hypot(dx - look * 0.3, dy) < 0.56;
      // Deep at the top, glowing at the bottom, like light through amber.
      this.put(px, py, pupil ? dark : id, pupil ? -2.6 + dy : -1.2 + dy * 2.6 - (d > 0.84 ? 2 : 0));
    }
    const s = Math.max(1, Math.round(r * 0.3)), gx = Math.round(x - r * 0.42), gy = Math.round(y - r * 0.5);
    for (let i = 0; i < s; i += 1) for (let j = 0; j < s; j += 1) if (s < 3 || (i % (s - 1) || j % (s - 1))) this.put(gx + i, gy + j, matId('glint'), 4);
    if (r > 6) this.put(x + r * 0.35, y + r * 0.45, matId('glint'), 4);
    return this;
  }

  /** Lights the surface and draws it. `ripple` lets wind run through the feathers. */
  draw(frame: Frame, lut: Uint32Array, ox: number, oy: number, { key = [-0.4, -0.7], power = 2.6, base = 2.4, rim, flip = false, ripple, wind = 0, time = 0, span, outline }: DrawStyle = {}) {
    const { w, h, mat, tone, nx, ny } = this;
    ox = Math.round(ox); oy = Math.round(oy);
    const [kx, ky] = key, y0 = Math.max(0, -oy), y1 = Math.min(h, PH - oy), hot = rim && rim.power > 0.01 ? rim : undefined, sign = flip ? -1 : 1, { rows } = this, slack = ripple ? 2 : 0;
    if (outline !== undefined) for (let y = y0; y < y1; y += 1) for (let x = Math.max(1, rows[y * 2]); x < Math.min(w - 1, rows[y * 2 + 1]); x += 1) {
      if (!mat[y * w + x]) continue;
      for (const [dx, dy] of AROUND) {
        const nx2 = x + dx, ny2 = y + dy, px = nx2 + ox, py = ny2 + oy;
        if (ny2 >= 0 && ny2 < h && mat[ny2 * w + nx2] === 0 && px >= 0 && py >= 0 && px < PW && py < PH) frame.px[py * PW + px] = outline;
      }
    }
    for (let y = y0; y < y1; y += 1) {
      const row = (y + oy) * PW, [from, to] = span ? span(y + oy) : [0, PW];
      const a = flip ? w - rows[y * 2 + 1] : rows[y * 2], z = flip ? w - rows[y * 2] : rows[y * 2 + 1];
      if (z <= a) continue;
      for (let sx = Math.max(0, from - ox, a - slack), last = Math.min(w, to - ox, z + slack); sx < last; sx += 1) {
        let x = flip ? w - 1 - sx : sx;
        if (ripple && ripple[y * w + x]) x = clamp(Math.round(x + ripple[y * w + x] * wind * GUST[(y * 7 + x * 2 - time * 300 & 255)]), 0, w - 1);
        const i = y * w + x, m = mat[i];
        if (!m) continue;
        const px = sx + ox, b = B4[(y + oy & 3) << 2 | px & 3], fx = nx[i] * sign, fy = ny[i];
        let level = base + tone[i] + (fx * kx + fy * ky) * power + b | 0;
        if (level < 0 || m === 63) level = 0; else if (level > 7) level = 7;
        let r = 0;
        if (hot) {
          const facing = fx * hot.x + fy * hot.y;
          if (facing > hot.wrap) {
            const q = (facing - hot.wrap) / (1 - hot.wrap);
            r = Math.min(7, q * hot.power * 7.5 + b | 0);
            if (r > 2 && level < 6) level += r > 5 ? 2 : 1;
          }
        }
        frame.px[row + px] = lut[m << 6 | r << 3 | level];
      }
    }
  }
}

const AROUND = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
/** One slow swell with a flutter on top. */
const GUST = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i / 128 * Math.PI) * 1.1 + Math.sin(i / 32 * Math.PI) * 0.5);

export interface DrawStyle {
  /** Where the scene's own light comes from, on the picture plane. */
  key?: readonly [number, number];
  power?: number;
  base?: number;
  /** Rows of the stage to draw in, and the span of each: for slanted panels. */
  span?: (y: number) => readonly [number, number];
  /** The call's light: its direction, strength, and how far round it reaches (-1 floods, 0.6 is an edge). */
  rim?: { x: number; y: number; power: number; wrap: number };
  flip?: boolean;
  /** How freely each pixel moves, and the gust that moves it. */
  ripple?: Float32Array;
  wind?: number;
  time?: number;
  /** A dark line round the outside, so small birds read against a busy city. */
  outline?: number;
}

function soften(from: Float32Array, w: number, h: number, r: number) {
  const to = new Float32Array(w * h), share = 1 / (r * 2 + 1);
  for (let y = 0; y < h; y += 1) {
    let sum = 0;
    for (let x = -r; x < w; x += 1) {
      if (x + r < w) sum += from[y * w + x + r];
      if (x > r) sum -= from[y * w + x - r - 1];
      if (x >= 0) to[y * w + x] = sum * share;
    }
  }
  const out = new Float32Array(w * h);
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    for (let y = -r; y < h; y += 1) {
      if (y + r < h) sum += to[(y + r) * w + x];
      if (y > r) sum -= to[(y - r - 1) * w + x];
      if (y >= 0) out[y * w + x] = sum * share;
    }
  }
  return out;
}

export function toPath(path: number[], x: number, y: number) {
  let best = 1e9;
  for (let i = 0; i + 3 < path.length; i += 2) {
    const ax = path[i], ay = path[i + 1], bx = path[i + 2] - ax, by = path[i + 3] - ay;
    const t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)), dx = x - ax - bx * t, dy = y - ay - by * t;
    best = Math.min(best, dx * dx + dy * dy);
  }
  return Math.sqrt(best);
}

/** The way feathers lie at a point: nearby guide lines, averaged. */
function heading(paths: number[][], x: number, y: number) {
  let sx = 0, sy = 0;
  for (const path of paths) for (let i = 0; i + 3 < path.length; i += 2) {
    const dx = path[i + 2] - path[i], dy = path[i + 3] - path[i + 1], n = Math.hypot(dx, dy) || 1;
    const d = (x - (path[i] + path[i + 2]) / 2) ** 2 + (y - (path[i + 1] + path[i + 3]) / 2) ** 2, k = 1 / (d * d + 60);
    sx += dx / n * k; sy += dy / n * k;
  }
  return Math.atan2(sy, sx);
}
