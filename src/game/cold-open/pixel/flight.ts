import { clamp, mix } from './frame';
import { type Mat, Sculpt, curve, matId } from './sculpt';

/** Birds in flight: a small jointed model, posed in three dimensions and drawn
 * feather by feather, so wings beat, fold and turn their undersides to us. */
type V3 = readonly [number, number, number];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export interface Species {
  /** Spine from rump to crown: forward, up, thickness. */
  spine: readonly V3[];
  /** Material by place on the body: 0 rump to 1 crown, and how far it faces up and forward, -1..1. */
  skin: (along: number, up: number, front: number) => Mat;
  wing: { inner: number; hand: number; primary: number; secondary: number; sweep: number; round: number };
  over: Mat; under: Mat; flight: Mat; bars?: boolean;
  tail: { length: number; fan: number; fork: number; mat: Mat };
  beak: { length: number; hook: number; mat: Mat };
  scarf?: { mat: Mat; length: number; width: number };
  legs?: Mat;
  /** How far the feet trail in flight, 1 for most birds. */
  trail?: number;
  /** Eyes that burn, and spikes on the crown, for the other side. */
  fierce?: boolean; crown?: Mat;
}

const small: readonly V3[] = [[-0.4, 0.03, 0.05], [-0.27, 0.01, 0.12], [-0.06, -0.03, 0.2], [0.15, -0.02, 0.215], [0.32, 0.06, 0.165], [0.46, 0.12, 0.15]];
const slim: readonly V3[] = [[-0.45, 0.02, 0.04], [-0.3, 0.01, 0.09], [-0.06, -0.01, 0.15], [0.17, 0, 0.16], [0.34, 0.05, 0.12], [0.48, 0.09, 0.115]];
const collar = (mat: Mat, vest: Mat | undefined, from: number, then: (along: number, up: number, front: number) => Mat) =>
  (along: number, up: number, front: number) => along > 0.62 && along < 0.8 ? mat : vest && along > from && along <= 0.62 ? vest : then(along, up, front);

export const FLYERS: Record<string, Species> = {
  harrier: {
    spine: slim, over: 'slate', under: 'cream', flight: 'umber', bars: true,
    skin: collar('cloak', 'leather', 0.36, (along, up) => along < 0.16 ? 'cream' : along > 0.8 ? (up > 0.1 ? 'slate' : 'cream') : up > 0 ? 'slate' : 'cream'),
    wing: { inner: 0.42, hand: 0.26, primary: 0.66, secondary: 0.36, sweep: 0.12, round: 0.25 },
    tail: { length: 0.5, fan: 0.34, fork: 0, mat: 'slate' }, beak: { length: 0.1, hook: 0.9, mat: 'steel' }, scarf: { mat: 'cloak', length: 0.5, width: 0.1 }, legs: 'horn',
  },
  swift: {
    spine: slim, over: 'umber', under: 'umber', flight: 'umber',
    skin: collar('cloak', 'cloak', 0.4, (along, up, front) => along > 0.8 && up < 0.05 && front > -0.2 ? 'cream' : 'umber'),
    wing: { inner: 0.24, hand: 0.2, primary: 0.92, secondary: 0.22, sweep: 0.75, round: 0 },
    tail: { length: 0.26, fan: 0.24, fork: 0.5, mat: 'umber' }, beak: { length: 0.05, hook: 0.2, mat: 'soot' }, scarf: { mat: 'leather', length: 0.42, width: 0.05 },
  },
  sparrow: {
    spine: small, over: 'chestnut', under: 'cream', flight: 'umber', bars: true,
    skin: collar('scarf', 'scarf', 0.52, (along, up, front) => along > 0.8 ? (up > 0.32 ? 'chestnut' : front > 0.62 && up < 0.2 ? 'soot' : up > -0.75 ? 'cream' : 'soot') : up > 0.15 ? 'chestnut' : 'cream'),
    wing: { inner: 0.3, hand: 0.2, primary: 0.52, secondary: 0.36, sweep: 0.15, round: 0.45 },
    tail: { length: 0.38, fan: 0.3, fork: 0.12, mat: 'umber' }, beak: { length: 0.13, hook: 0, mat: 'beak' }, scarf: { mat: 'scarf', length: 0.72, width: 0.15 }, legs: 'ruddy',
  },
  weaver: {
    spine: small, over: 'mustard', under: 'mustard', flight: 'umber',
    skin: collar('rust', 'denim', 0.4, (along, up, front) => along > 0.8 ? (up > 0.38 ? 'scarf' : front > 0.35 ? 'soot' : 'mustard') : 'mustard'),
    wing: { inner: 0.3, hand: 0.2, primary: 0.5, secondary: 0.36, sweep: 0.15, round: 0.45 },
    tail: { length: 0.3, fan: 0.3, fork: 0, mat: 'umber' }, beak: { length: 0.13, hook: 0, mat: 'slate' }, scarf: { mat: 'rust', length: 0.5, width: 0.13 }, legs: 'ruddy',
  },
  shrike: {
    spine: small, over: 'soot', under: 'snow', flight: 'soot', bars: true,
    skin: collar('snow', 'cloak', 0.42, (along, up, front) => along > 0.8 ? (Math.abs(up - 0.12) < 0.24 && front > -0.2 ? 'soot' : 'snow') : up > 0 ? 'slate' : 'snow'),
    wing: { inner: 0.32, hand: 0.2, primary: 0.54, secondary: 0.34, sweep: 0.2, round: 0.35 },
    tail: { length: 0.46, fan: 0.24, fork: 0, mat: 'soot' }, beak: { length: 0.11, hook: 0.8, mat: 'soot' }, scarf: { mat: 'aqua', length: 0.36, width: 0.06 }, legs: 'soot',
  },
  roller: {
    spine: small, over: 'azure', under: 'aqua', flight: 'azure',
    skin: collar('rust', 'rust', 0.4, (along, up, front) => along > 0.8 ? (up > 0.3 ? 'aqua' : front > 0.7 ? 'snow' : 'lilac') : up > 0 ? 'aqua' : 'lilac'),
    wing: { inner: 0.34, hand: 0.22, primary: 0.58, secondary: 0.36, sweep: 0.2, round: 0.35 },
    tail: { length: 0.5, fan: 0.22, fork: 0.7, mat: 'azure' }, beak: { length: 0.13, hook: 0.4, mat: 'slate' }, scarf: { mat: 'lilac', length: 0.4, width: 0.08 }, legs: 'ruddy',
  },
  heron: {
    spine: [[-0.4, 0.02, 0.05], [-0.26, 0.01, 0.12], [-0.02, -0.02, 0.17], [0.2, 0.0, 0.14], [0.42, 0.1, 0.075], [0.6, 0.1, 0.06], [0.78, 0.18, 0.08]],
    over: 'slate', under: 'slate', flight: 'soot',
    skin: (along, up) => along > 0.9 ? (up > 0.25 ? 'denim' : 'snow') : along > 0.6 ? 'snow' : along > 0.22 ? 'teal' : 'slate',
    wing: { inner: 0.46, hand: 0.28, primary: 0.6, secondary: 0.42, sweep: 0.12, round: 0.45 },
    tail: { length: 0.2, fan: 0.3, fork: 0, mat: 'slate' }, beak: { length: 0.34, hook: 0, mat: 'horn' }, scarf: { mat: 'teal', length: 0.36, width: 0.1 }, legs: 'horn', trail: 4,
  },
  // The Crow's own: black on black, with lamps for eyes.
  raider: {
    spine: [[-0.46, 0.02, 0.045], [-0.3, 0.01, 0.1], [-0.06, -0.01, 0.16], [0.17, 0, 0.165], [0.35, 0.07, 0.125], [0.49, 0.13, 0.12]], over: 'tar', under: 'soot', flight: 'soot',
    skin: collar('cloak', undefined, 1, (_along, up) => up > 0 ? 'tar' : 'soot'),
    wing: { inner: 0.34, hand: 0.22, primary: 0.64, secondary: 0.4, sweep: 0.2, round: 0.2 },
    tail: { length: 0.42, fan: 0.36, fork: 0, mat: 'soot' }, beak: { length: 0.23, hook: 0.45, mat: 'cloak' }, legs: 'cloak', fierce: true,
  },
};
FLYERS.crow = { ...FLYERS.raider, crown: 'cloak', scarf: { mat: 'cloak', length: 0.8, width: 0.16 } };

export interface Pose {
  /** Wingbeats so far; the fraction is the place in the beat. */
  beat: number;
  /** Turn towards us (negative) or away, climb, and bank, in radians. */
  yaw: number; climb: number; bank: number;
  /** How far above the bird we look from. */
  above: number;
  /** Size of the beat, 1 for full strokes, 0 to glide. */
  effort?: number;
  /** Seconds, for cloth. */
  time: number;
  open?: number;
  /** Reaching legs, 0 tucked to 1 pushing off. */
  reach?: number;
  /** Wings folded along the body, 0 to 1. */
  tuck?: number;
  /** Head tipped up or down from the line of the body, in radians. */
  nod?: number;
  /** Row the feet stand on, however the body moves above it. */
  ground?: number;
}

/** Draws a bird into `art`, centred at cx, cy; `s` is its body length in pixels.
 * Tells where its near eye is, for a light to sit on. */
export function drawFlyer(art: Sculpt, bird: Species, cx: number, cy: number, s: number, pose: Pose): readonly [number, number] | undefined {
  let look: readonly [number, number] | undefined;
  const { yaw, climb, bank, above, time, effort: beat = 1, open = 0, reach = 0, tuck = 0, nod = 0, ground } = pose, effort = beat * (1 - tuck);
  const [cb, sb, cc, sc, cy2, sy, ca, sa] = [bank, climb, yaw, above].flatMap((angle) => [Math.cos(angle), Math.sin(angle)]);
  const turn = (p: V3): V3 => {
    const y1 = p[1] * cb - p[2] * sb, z1 = p[1] * sb + p[2] * cb, x2 = p[0] * cc - y1 * sc, y2 = p[0] * sc + y1 * cc;
    const x3 = x2 * cy2 + z1 * sy, z3 = -x2 * sy + z1 * cy2;
    return [x3, y2 * ca - z3 * sa, y2 * sa + z3 * ca];
  };
  const flat = (p: V3): V3 => { const v = turn(p); return [cx + v[0] * s, cy - v[1] * s, v[2] * s]; };
  const phase = pose.beat * Math.PI * 2, wing = { ...bird.wing };
  // Drawn a third larger than life: wings are what the eye follows.
  for (const part of ['inner', 'hand', 'primary', 'secondary'] as const) wing[part] *= part === 'secondary' ? 1.15 : 1.34;

  const vane = (root: V3, dir: V3, length: number, half: number, normal: V3, mat: Mat, tone: number, bars: boolean) => {
    const a = flat(root), b = flat(add(root, dir, length)), w = turn(cross(normal, dir)), n = turn(normal), face = n[2] < 0 ? -1 : 1;
    const wx = w[0] * half * s, wy = -w[1] * half * s, tx = b[0] - a[0], ty = b[1] - a[1], det = tx * wy - ty * wx, id = matId(mat), size = Math.hypot(tx, ty);
    const nx = n[0] * face * 0.85, ny = -n[1] * face * 0.85;
    if (Math.abs(det) < size * 0.55) {
      for (let i = 0; i <= size; i += 0.7) art.put(a[0] + tx * i / size, a[1] + ty * i / size, id, tone - 0.4, nx, ny);
      return;
    }
    const x0 = Math.floor(Math.min(a[0], b[0]) - Math.abs(wx) - 1), x1 = Math.ceil(Math.max(a[0], b[0]) + Math.abs(wx) + 1);
    const y0 = Math.floor(Math.min(a[1], b[1]) - Math.abs(wy) - 1), y1 = Math.ceil(Math.max(a[1], b[1]) + Math.abs(wy) + 1);
    for (let y = y0; y <= y1; y += 1) {
      const dy = y + 0.5 - a[1];
      let from = x0, to = x1;
      // Only the stretch of this row that the feather crosses.
      for (const [slope, at, low, high] of [[wy / det, -dy * wx / det, 0, 1], [-ty / det, dy * tx / det, -1, 1]]) {
        if (Math.abs(slope) < 1e-6) { if (at < low || at > high) to = from - 1; continue; }
        const p = (low - at) / slope + a[0] - 0.5, q = (high - at) / slope + a[0] - 0.5;
        from = Math.max(from, Math.floor(Math.min(p, q))); to = Math.min(to, Math.ceil(Math.max(p, q)));
      }
      for (let x = from; x <= to; x += 1) {
        const dx = x + 0.5 - a[0], u = (dx * wy - dy * wx) / det, v = (dy * tx - dx * ty) / det;
        if (u < 0 || u > 1) continue;
        const wide = u < 0.7 ? 0.8 + u * 0.28 : Math.sqrt(Math.max(0, 1 - ((u - 0.7) / 0.3) ** 2)), side = Math.abs(v);
        if (side > wide) continue;
        const edge = wide - side < 0.3 ? (v < 0 ? 0.7 : -0.9) : 0, bar = bars ? (Math.floor(u * 6.5) & 1 ? -0.8 : 0.35) : 0;
        art.put(x, y, id, tone + edge + bar - (1 - u) ** 2 * 1.2 + (side < 0.14 ? 0.5 : 0) - (u > 0.86 ? 0.7 : 0), clamp(nx - v * 0.2, -0.98, 0.98), ny);
      }
    }
  };

  const drawWing = (side: 1 | -1) => {
    const down = Math.cos(phase) * effort, lag = Math.cos(phase - 0.95) * effort, rising = Math.max(0, -Math.sin(phase)) * effort;
    const a1 = 0.12 + down * 0.85, a2 = 0.02 + lag * 1.02, fold = 0.12 + rising * 0.62;
    const shoulder = lerp3([0.17, 0.07, side * 0.11], [0.25, 0.1, side * 0.15], tuck), arm = unit(lerp3([0.12 - wing.sweep * 0.25 + fold * 0.3, Math.sin(a1), side * Math.cos(a1)], [-0.3, -0.9, side * 0.3], tuck)), wrist = add(shoulder, arm, wing.inner * (1 - fold * 0.2) * (1 - tuck * 0.55));
    const hand = unit(lerp3([-wing.sweep - fold * 1.1, Math.sin(a2), side * Math.cos(a2)], [-0.95, -0.2, 0], tuck)), tip = add(wrist, hand, wing.hand * (1 - tuck * 0.5));
    // Air holds the trailing edge back: up on the way down, down on the way up.
    const flex = Math.sin(phase) * 0.28 * effort, back = (span: V3): V3 => { const n = unit(cross(span, [-1, 0, 0])); return unit([-1, 0.02 - n[1] * side * flex, -n[2] * side * flex]); };
    const top = (span: V3, trail: V3): V3 => { const n = unit(cross(span, trail)); return [-n[0] * side, -n[1] * side, -n[2] * side]; };
    const [b1, b2] = [back(arm), back(hand)], n1 = top(arm, b1), n2 = top(hand, b2), seen = turn(n2)[2] > 0, seen1 = turn(n1)[2] > 0;
    const quill = seen ? bird.flight : bird.under, cover = seen1 ? bird.over : bird.under;
    for (let i = 9; i >= 0; i -= 1) {
      const t = i / 9, dir = unit(lerp3(b2, hand, 0.1 + wing.sweep * 0.62 + (0.88 - wing.sweep * 0.62) * t ** 0.8));
      const blunt = (0.6 + 0.4 * Math.sin(Math.PI * (0.16 + t * (0.62 - wing.round * 0.1)))) * (1 - wing.round * 0.32 * t);
      // A swept wing is a sickle: every feather out is longer and slimmer than the last.
      const length = wing.primary * mix(blunt, 0.3 + 0.72 * t, wing.sweep) * (1 - fold * 0.12);
      vane(lerp3(wrist, tip, t), dir, length, (0.05 + (1 - t) * 0.018) * (1 - wing.sweep * (0.3 + 0.35 * t)), n2, quill, (seen ? 0 : 0.2) + (i & 1 ? 0.25 : -0.25), Boolean(bird.bars));
    }
    for (let j = 9; j >= 0; j -= 1) {
      const t = j / 9;
      vane(lerp3(shoulder, wrist, t), unit(lerp3(b1, b2, t * 0.5)), wing.secondary * (0.86 + 0.14 * t), 0.056, n1, seen1 ? bird.flight : bird.under, (j & 1 ? 0.3 : -0.2), Boolean(bird.bars));
    }
    for (const [reachBack, step, tone] of [[0.52, 0.062, 0.1], [0.3, 0.054, 0.55]] as const) for (let k = 13; k >= 0; k -= 1) {
      const t = k / 13, out = t > 0.55, u = out ? (t - 0.55) / 0.45 : t / 0.55;
      vane(out ? lerp3(wrist, tip, u) : lerp3(shoulder, wrist, u), out ? unit(lerp3(b2, hand, u * 0.62)) : b1, wing.secondary * reachBack * (out ? 1 + u * 0.35 : 1), step, out ? n2 : n1, out ? (seen ? bird.over : bird.under) : cover, tone + (k & 1 ? 0.25 : -0.2), false);
    }
    // The leading edge.
    const edge = curve([...flat(shoulder).slice(0, 2), ...flat(wrist).slice(0, 2), ...flat(tip).slice(0, 2)], false, 10), id = matId(bird.over), r = Math.max(1, s * 0.022);
    for (let i = 0; i < edge.length; i += 2) for (let y = -r; y <= r; y += 1) for (let x = -r; x <= r; x += 1) if (x * x + y * y <= r * r) art.put(edge[i] + x, edge[i + 1] + y, id, 0.9, x / r * 0.6, y / r * 0.6);
  };

  const ribbon = () => {
    const { scarf } = bird;
    if (!scarf) return;
    for (const tail of [0, 1]) {
      const points: number[] = [];
      for (let i = 0; i <= 8; i += 1) {
        const t = i / 8, wave = Math.sin(time * 11 - i * 0.85 + tail * 1.7) * 0.07 * t;
        points.push(...flat([0.24 - t * scarf.length * (1 - tail * 0.3), 0.17 + wave + t * (0.05 + tail * 0.07), Math.cos(time * 9 - i * 0.7) * 0.05 * t]).slice(0, 2));
      }
      art.strip(points, scarf.width * s * (1 - tail * 0.25), scarf.mat, tail ? -0.9 : 0.1, (along, across) => Math.sin(along * 0.45 - time * 11) * 0.9 - across * 0.3, 0.7);
    }
  };
  const legs = () => {
    if (!bird.legs) return;
    for (const side of [-1, 1]) {
      if (ground !== undefined) {
        const [hx, hy] = flat([-0.06, -0.12, side * 0.09]), wide = Math.max(1.6, s * 0.034);
        art.strip([hx, hy, hx + s * 0.025, (hy + ground) / 2, hx, ground - 1], wide, bird.legs, 0.2);
        for (const toe of [-0.075, -0.03, 0.05]) art.strip([hx, ground - 1, hx + toe * s, ground], Math.max(1, wide * 0.6), bird.legs, 0.6);
        continue;
      }
      const belly = bird.spine[2][2], hip: V3 = [-0.12, mix(-belly * 0.72, -0.17, reach), side * 0.07], knee = add(hip, [mix(-0.1, 0.02, reach) - side * 0.03 * reach, mix(0.015, -0.14, reach), 0]), foot = add(knee, [mix(-0.11, -0.12, reach) * (bird.trail ?? 1), mix(0.03, -0.14, reach), 0]);
      art.strip([...flat(hip).slice(0, 2), ...flat(knee).slice(0, 2), ...flat(foot).slice(0, 2)], Math.max(1.6, s * mix(0.02, 0.035, reach)), bird.legs, mix(-0.9, 0.2, reach));
      for (const toe of [-0.05, 0.02, 0.08]) art.strip([...flat(foot).slice(0, 2), ...flat(add(foot, [toe - 0.05 * (1 - reach), -0.04 * reach - 0.02, toe * 0.3])).slice(0, 2)], Math.max(1, s * 0.018), bird.legs, mix(-0.5, 0.6, reach));
    }
  };
  const tail = () => {
    const { length, fan, fork, mat } = bird.tail, root: V3 = [-0.36, 0.03, 0], spread = fan * (1 + 0.35 * Math.sin(phase) * effort);
    for (let i = 0; i < 8; i += 1) {
      const order = [0, 7, 1, 6, 2, 5, 3, 4][i], t = (order - 3.5) / 3.5;
      vane(root, unit([-1, -0.04 + 0.1 * Math.sin(phase + 1) * effort, t * spread]), length * (1 - fork * (1 - Math.abs(t)) * 0.6), 0.045, [0, 1, 0], mat, i & 1 ? 0.2 : -0.2, Boolean(bird.bars));
    }
  };

  const spine = () => {
    const pts = bird.spine, steps = 30, tip = (x: number, y: number, z = 0): V3 => [x * Math.cos(nod) - y * Math.sin(nod), x * Math.sin(nod) + y * Math.cos(nod), z], sides = [turn([0, 1, 0]), turn([1, 0, 0]), turn(tip(0, 1)), turn(tip(1, 0))];
    const line = [0, 1, 2].map((axis) => curve(pts.flatMap((p) => [p[axis], 0]), false, 6).filter((_, i) => !(i & 1)));
    const n = line[0].length, depth = art.depth.fill(-1e9);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps, [up, front] = t > 0.8 ? sides.slice(2) : sides, f = t * (n - 1), k = Math.min(n - 2, f | 0), u = f - k, at = (axis: number) => mix(line[axis][k], line[axis][k + 1], u);
      const [x, y, z] = flat([at(0), at(1), 0]), r = at(2) * s;
      for (let py = Math.floor(y - r); py <= y + r; py += 1) for (let px = Math.floor(x - r); px <= x + r; px += 1) {
        const dx = (px + 0.5 - x) / r, dy = (py + 0.5 - y) / r, q = dx * dx + dy * dy;
        if (q > 1 || px < 0 || py < 0 || px >= art.w || py >= art.h) continue;
        const dz = Math.sqrt(1 - q), far = z + dz * r, o = py * art.w + px;
        if (depth[o] > far) continue;
        depth[o] = far;
        const facingUp = dx * up[0] - dy * up[1] + dz * up[2], forward = dx * front[0] - dy * front[1] + dz * front[2];
        const scale = Math.sin(t * 60 + Math.abs(facingUp) * 3) > 0.2 ? 0.35 : -0.25;
        art.put(px, py, matId(bird.skin(t, facingUp, forward)), scale - (q > 0.86 ? 0.6 : 0), dx * 0.95, dy * 0.95);
      }
    }
    const [hx, hy, hr] = pts[pts.length - 1], head: V3 = [hx, hy, 0], b = bird.beak, base = add(head, tip(hr * 0.82, -hr * 0.05));
    const jaw = (lift: number, long: number, tone: number) => {
      const mid = add(base, tip(b.length * 0.55 * long, lift * 0.5)), end = add(base, tip(b.length * long, lift - b.hook * b.length * 0.5));
      art.strip([...flat(base).slice(0, 2), ...flat(mid).slice(0, 2), ...flat(end).slice(0, 2)], Math.max(2, hr * s * 0.62), b.mat, tone, (_, across) => -across * 0.8, 0.12);
    };
    if (bird.crown) for (let i = 0; i < 5; i += 1) {
      const lean = 0.75 - i * 0.42, from = add(head, [Math.sin(lean) * hr * 0.8, Math.cos(lean) * hr * 0.8, 0]);
      art.strip([...flat(from).slice(0, 2), ...flat(add(from, [Math.sin(lean - 0.35), Math.cos(lean - 0.35), 0], hr * 0.45)).slice(0, 2), ...flat(add(from, [Math.sin(lean - 0.5), Math.cos(lean - 0.5), 0], hr * (1 + (i & 1) * 0.3))).slice(0, 2)], hr * s * 0.42, bird.crown, i & 1 ? -0.6 : 0.4, undefined, 0.05);
    }
    if (open > 0.1) jaw(-b.length * 0.75 * open, 0.86, -0.8);
    jaw(b.length * 0.12 * open, 1, 0.4);
    for (const side of [-1, 1]) {
      const eye = tip(0.52, 0.24, side * 0.84), spot = add(head, eye, hr), dir = turn(eye);
      if (dir[2] < 0.12) continue;
      const [ex, ey] = flat(spot), r = Math.max(1.3, hr * s * 0.2);
      if (bird.fierce) { art.ball(ex, ey, r * 1.35, 'iris', 2); art.ball(ex, ey, r * 0.5, 'pupil', 0); look = [ex, ey]; continue; }
      art.ball(ex, ey, r + Math.max(0.6, r * 0.25), 'cream', -1.2); art.ball(ex, ey, r, 'pupil', 0);
      art.put(ex - r * 0.3, ey - r * 0.4, matId('glint'), 4);
    }
  };

  // Far things first.
  const near = turn([0, 0, 1])[2] >= 0 ? 1 : -1;
  drawWing(-near as 1 | -1);
  tail(); legs(); spine(); ribbon();
  drawWing(near);
  return look;
}

/** Tiny birds for the distance: four pixels of body and a beat. */
export const speckWing = (beat: number) => Math.round(Math.sin(beat * Math.PI * 2) * 2);
