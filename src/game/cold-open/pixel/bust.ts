import { noise } from './frame';
import { CAST, type Plan } from './cast';
import { type Mat, type Points, Sculpt, curve, inside, matId } from './sculpt';

/** A close-up bird, in parts that move on their own. */
export interface Bust {
  w: number;
  h: number;
  body: Sculpt;
  head: Sculpt;
  /** The beak, from shut (0) to calling (1). */
  beak: (open: number) => Sculpt;
  /** The eyelids, from open (0) to shut (1). */
  lid: (shut: number) => Sculpt | undefined;
  eyes: readonly (readonly [x: number, y: number])[];
  mouth: readonly [x: number, y: number];
  /** How freely each feather moves: none at the face, most at the nape. */
  ripple?: Float32Array;
}

/** Sculpting tools that scale design coordinates. */
export class Drawing {
  constructor(readonly sculpt: Sculpt, readonly s: number) {}
  at = (p: Points) => p.map((v) => v * this.s);
  blob(p: Points, mat: Mat, style: Parameters<Sculpt['blob']>[2] = {}, sharp = false) {
    const { s } = this;
    this.sculpt.blob(this.at(p), mat, { ...style, round: (style.round ?? 40) * s, folds: style.folds?.map(([line, width, height]) => [this.at(line), width * s, height * s] as const) }, sharp);
  }
  strip(p: Points, width: number, mat: Mat, tone = 0, paint?: (along: number, across: number) => number, taper = 1) { this.sculpt.strip(this.at(p), Math.max(1, width * this.s), mat, tone, paint, taper); }
  ball(x: number, y: number, r: number, mat: Mat, tone = 0) { this.sculpt.ball(x * this.s, y * this.s, Math.max(1, r * this.s), mat, tone); }
  box(x: number, y: number, w: number, h: number, mat: Mat, tone = 0) { this.blob([x, y, x + w, y, x + w, y + h, x, y + h], mat, { round: 4, tone, edge: 0.8 }, true); }
  plume(x: number, y: number, angle: number, length: number, width: number, mat: Mat, tone = 0) { this.sculpt.plume(x * this.s, y * this.s, angle, length * this.s, Math.max(2.4, width * this.s), matId(mat), tone); }
  stitch(p: Points, mat: Mat, tone = 1) { this.strip(p, 1.4, mat, tone, (along) => along % 5 < 3 ? 0 : -2.5); }
  scatter(count: number, place: (r: number, q: number) => readonly [number, number, number, number, number], mat: Mat, tone = 0) {
    for (let i = 0; i < count; i += 1) this.plume(...place(noise(i, 1), noise(i, 2)), mat, tone + noise(i, 3) - 0.5);
  }
  chain(p: Points) {
    const path = curve(p, false, 14);
    for (let i = 0, last = -9; i < path.length; i += 2) {
      if (i && Math.hypot(path[i] - path[last], path[i + 1] - path[last + 1]) < 7 / Math.max(0.6, this.s)) continue;
      this.ball(path[i], path[i + 1], 4.2, 'steel', last % 4 ? 0.6 : -0.9);
      last = i;
    }
  }
}

/** Builds one bird. `s` is its size: 1 fills the screen, 0.5 fills a panel. */
export function makeBust(name: string, s: number): Bust {
  const plan = CAST[name], w = Math.ceil(356 * s), h = Math.ceil(350 * s);
  const head = new Drawing(new Sculpt(w, h), s), body = new Drawing(new Sculpt(w, h), s);
  const regions = plan.regions.map(([mat, outline]) => [matId(mat), mat, curve(head.at(outline))] as const).reverse();
  const at = (x: number, y: number) => regions.find(([, , outline]) => inside(outline, x, y))?.[1] ?? plan.coat;
  const [length, width] = plan.feather.map((v) => v * s ** 0.6), [hx, hy] = plan.beak.hinge.map((v) => v * s), [on, speck, share] = plan.specks ?? [];
  head.blob(plan.skull, plan.coat, { round: plan.round, dye: at });
  head.sculpt.feather({
    mat: (x, y) => { const mat = at(x, y); return mat === on && noise(x * 7, y * 3) < share! ? speck! : mat; },
    tone: () => plan.tone ?? 0, flow: plan.flow.map(head.at), from: [hx, hy],
    // Fine down at the face, long feathers at the nape.
    size: (x, y) => { const far = Math.min(1, Math.hypot(x - hx, y - hy) / (190 * s)); return [Math.max(5, length * (0.65 + far * 0.8)), Math.max(2.4, width * (0.75 + far * 0.7))]; },
  });
  plan.hat?.(head);
  for (const [x, y, r] of plan.eyes) head.sculpt.eye(x * s, y * s, r * s, plan.lids, plan.beak.front ? 0 : -0.2);
  plan.dress(body);
  const beaks = new Map<number, Sculpt>(), lids = new Map<number, Sculpt>(), face = plan.eyes[0][0];
  return {
    w, h, body: body.sculpt, head: head.sculpt,
    eyes: plan.eyes.map(([x, y]) => [x * s, y * s] as const), mouth: [hx * 0.7, hy],
    ripple: plan.beak.front ? undefined : Float32Array.from({ length: w * h }, (_, i) => Math.min(1, Math.max(0, i % w / s - face - 30) / 130) * Math.min(1, Math.max(0, 300 - (i / w | 0) / s) / 60)),
    beak: (open) => cached(beaks, Math.round(open * 6), (step) => drawBeak(plan, new Drawing(new Sculpt(w, h), s), step / 6)),
    lid: (shut) => Math.round(shut * 3) ? cached(lids, Math.round(shut * 3), (step) => {
      const art = new Sculpt(w, h), skin = matId(plan.lids === 'horn' ? 'umber' : plan.lids);
      for (const [cx, cy, size] of plan.eyes) {
        const r = (size + 2) * s, cut = cy * s - r + 2 * r * step / 3;
        for (let y = cy * s - r; y <= cy * s + r; y += 1) for (let x = cx * s - r; x <= cx * s + r; x += 1) {
          const nx = (x - cx * s) / r, ny = (y - cy * s) / r;
          if (nx * nx + ny * ny <= 1 && y <= cut) art.put(x, y, skin, cut - y < 1.6 ? -1 : 1.4, nx * 0.7, ny * 0.7);
        }
      }
      return art;
    }) : undefined,
  };
}

function cached<T>(store: Map<number, T>, key: number, make: (key: number) => T) {
  let value = store.get(key);
  if (!value) store.set(key, value = make(key));
  return value;
}

function drawBeak({ beak }: Plan, art: Drawing, open: number) {
  const [hx, hy] = beak.hinge, top = Math.min(...beak.upper.filter((_, i) => i & 1));
  const turn = (p: Points, angle: number) => p.map((_, i) => {
    const x = p[i & ~1] - hx, y = p[i | 1] - hy, c = Math.cos(angle), n = Math.sin(angle);
    return i & 1 ? hy + x * n + y * c : hx + x * c - y * n;
  });
  const up = turn(beak.upper, beak.gape * 0.3 * open), down = turn(beak.lower, -beak.gape * open);
  if (open > 0.05) {
    // The inside of the mouth fills whatever the two halves leave open.
    const ux = hx + (up[6] - hx) * 0.62, uy = hy + (up[7] - hy) * 0.62, lx = hx + (down[4] - hx) * 0.62, ly = hy + (down[5] - hy) * 0.62;
    art.blob([hx + 6, hy - 4, ux, uy - 2, lx, ly + 2, hx + 6, hy + 10], 'mouth', { round: 10, tone: -1.4 }, true);
    art.strip([hx - 2, hy + 3 + 8 * open, (hx + lx) / 2, (hy + ly) / 2 - 1, lx + 4, ly - 3], 5, 'mouth', 1.2, undefined, 0.4);
  }
  art.blob(down, beak.mat, { round: 9, tone: -0.9 });
  art.blob(up, beak.mat, { round: 12, tone: 0.3, paint: (_, y) => (y / art.s - top) * -0.02 });
  if (beak.front) return art.sculpt;
  // A ridge of light, and the nostril.
  art.strip([up[0] - 6, up[1] + 6, (up[0] + up[4]) / 2 - 4, (up[1] + up[5]) / 2 + 3, up[6] + 8, up[7] - 5], 2, beak.mat, 1.4);
  if (beak.mat !== 'horn') art.strip([up[0] - 12, up[1] + 17, up[0] - 21, up[1] + 20], 3, 'pupil', 0);
  return art.sculpt;
}
