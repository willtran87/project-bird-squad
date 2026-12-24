/** The cold open, "Nobody answers": shot list and clock. Pure data and timing,
 * so the edit can be tested and retimed without a renderer.
 *
 * Every shot is a stack of pictures in assets/runtime/cold-open/, back to front:
 * base, ledge, bird, or four slanted panels. A `-light` picture is added on top
 * of the one below it, so the film decides when and where the light falls.
 * tools/build-cold-open-frames.py makes them and records their places in
 * plates.json. */

/** Scale, then offset from centre as a percentage of the stage. */
export type Framing = readonly [scale: number, x: number, y: number];
/** Start second, centre, colour and vertical squash of one ring of the call. */
export type Ring = readonly [at: number, x: number, y: number, color: number, squash: number];
/** A value over time: pairs of second and level, straight lines between. */
export type Curve = readonly (readonly [at: number, level: number])[];

export interface Shot {
  id: string;
  seconds: number;
  from: Framing;
  to: Framing;
  /** Seconds of dissolve from the shot before; 0 is a hard cut. */
  dissolve: number;
  /** 0..1 loudness of the rain bed. */
  rain: number;
  /** How far a ring travels before it fades. */
  reach: number;
  rings: readonly Ring[];
  /** What a ring leaves behind: lit windows, a glimmer that dies, or darkness. */
  wake: 'stay' | 'pass' | 'out';
  /** City light before the first ring, 0..1. */
  glow: number;
  /** Out of focus: light spreads smoothly instead of window by window. */
  soft?: boolean;
  /** The bird's light also warms the night around it. */
  warm?: boolean;
  /** Rings colour the city, instead of showing its own lamps. */
  tinted?: boolean;
  /** Light that stays where a ring began, 0..1. */
  ember: number;
  /** Camera movement of the bird relative to the city; above 1 is nearer. */
  near: number;
  /** The bird's own path, in stage pixels: from x, y to x, y. */
  fly: readonly [number, number, number, number];
  /** Pixels the bird rises and falls: wingbeats, or breath. */
  bob: number;
  /** Radians the bird lifts its head by, right at the start. */
  tilt: number;
  /** Strength of the light on the bird. */
  lit: Curve;
  /** Four slanted panels, right to left at these seconds. */
  panels?: readonly number[];
  /** Low cloud, 0..1. */
  fog: number;
  /** The moment that stands for the whole shot when motion is reduced. */
  still: number;
  caption?: { from: number; to: number; text: string };
  /** The film holds here until the player calls. */
  waitAt?: number;
}

const AMBER = 0xffce78, CYAN = 0x78e2f0, TEAL = 0x60d6cc, LILAC = 0xec8cdc, ICE = 0xd6ecff, GOLD = 0xfabe46;
/** Added light, so a black ring is one that is felt and not seen. */
const UNSEEN = 0x000000;
const STILL: Framing = [1, 0, 0];
const shot = (id: string, seconds: number, dissolve: number, rain: number, rest: Partial<Shot> = {}): Shot => ({
  id, seconds, dissolve, rain, from: STILL, to: STILL, reach: 1300, rings: [], wake: 'stay', glow: 0, ember: 0,
  near: 1.3, fly: [0, 0, 0, 0], bob: 0, tilt: 0, lit: [[0, 0]], fog: 0.5, still: seconds, ...rest,
});

export const SHOTS: readonly Shot[] = [
  // The call: beauty first. A ring of light is what a call looks like.
  shot('high-roost', 6, 1.2, 0.9, {
    from: [1.3, -9, 13], near: 1.7, fly: [-250, 110, 90, -30], bob: 9,
    rings: [0.9, 2.3, 3.7].map((at): Ring => [at, 1070, 74, AMBER, 0.86]),
    lit: [[1.3, 0], [1.9, 0.9], [2.6, 0.5], [3.3, 1], [4, 0.6], [4.7, 1], [6, 0.7]], still: 4.6,
    caption: { from: 1.2, to: 5.4, text: 'Every night, one call crosses the city.' },
  }),
  shot('signal-spires', 4, 0.5, 0.8, {
    from: [1.14, 4.5, 4], to: [1.05, -2, 3], near: 1.45, bob: 3, rings: [[0.2, -60, 200, AMBER, 0.9], [1.7, 995, 250, CYAN, 1]],
    lit: [[0.2, 0], [1, 0.75], [1.7, 0.5], [1.95, 1], [4, 0.8]], still: 2.9,
  }),
  shot('canal-markets', 4, 0.5, 0.8, {
    from: [1.24, 9, -5], to: [1.2, -8, 4], near: 1.1, fly: [-330, 100, 260, -40], bob: 7,
    rings: [[0.2, 420, 420, AMBER, 0.6], [1.8, 760, 350, AMBER, 0.6]], lit: [[0.1, 0.2], [0.7, 0.9], [1.7, 0.6], [2, 1], [4, 0.8]], still: 3.1,
  }),
  // The cut: the Crow, then every district boss, back the way the call came.
  shot('crow', 4, 0.4, 0.7, {
    to: [1.07, 3, 1], near: 1.3, bob: 3, rings: [[0.1, -240, 300, AMBER, 0.95]], wake: 'pass', glow: 0.5, soft: true,
    lit: [[0.5, 0], [1, 1], [1.5, 0.85], [2.8, 0]], still: 1.25,
  }),
  shot('four-gates', 3, 0, 0.5, { panels: [0, 0.65, 1.3, 1.95], wake: 'pass', fog: 0 }),
  shot('waiting', 5, 0.8, 1, {
    from: [1.02, 0, 0], to: [1.12, -3, 4], near: 1.12, bob: 1.5, reach: 1700, rings: [[0.7, 1500, 260, UNSEEN, 0.8]], wake: 'out', glow: 1, fog: 0.8, still: 1.6,
    caption: { from: 1.3, to: 4.6, text: 'Tonight, it never arrived.' },
  }),
  // The answer: the player makes the first sound, and it is almost nothing.
  shot('breath', 4, 0.6, 0.35, { from: [1.02, 0, 0], to: [1.09, 3, 1], near: 1.2, bob: 4, fog: 0.4, waitAt: 1.6 }),
  shot('first-call', 3, 0, 0.6, {
    from: [1.14, 4, 1], to: [1.05, 1.5, 0], near: 1.2, bob: 3, tilt: 0.045, soft: true, warm: true, rings: [[0, 556, 318, AMBER, 1], [0.5, 556, 318, AMBER, 1]],
    lit: [[0, 0.15], [0.16, 1], [0.5, 0.8], [0.66, 1], [3, 0.7]], still: 1.4,
  }),
  shot('silence', 3, 0.4, 0.9, { from: [1.2, 6, -7], to: [1.05, 0, 0], reach: 900, rings: [[0.2, 330, 560, AMBER, 0.7]], wake: 'pass', ember: 0.55, fog: 0.8, still: 1.1 }),
  shot('four-answers', 5, 0, 0.6, { panels: [0, 1.15, 2.3, 3.45], fog: 0 }),
  shot('five-lights', 4, 0.4, 0.6, {
    from: [1.4, 18, -6], near: 1.9, bob: 2, reach: 330, tinted: true, ember: 0.5, lit: [[1.6, 0], [2.6, 0.9], [4, 0.7]],
    rings: [[0.2, 330, 560, AMBER, 0.75], [0.5, 690, 520, LILAC, 0.75], [0.8, 440, 330, ICE, 0.75], [1.1, 150, 210, TEAL, 0.75], [1.4, 720, 150, GOLD, 0.75]],
  }),
  // The leap: the only daylight in the film, straight into the title.
  shot('leap', 3, 0.15, 0, {
    from: [1.16, -7, -7], to: [1.07, 2.5, 3], near: 1.15, fly: [10, 70, -500, -10], bob: 5, fog: 0, lit: [[0, 0.5], [1.4, 1], [3, 1]],
  }),
  shot('title', 5, 1.1, 0, { rings: [[1.3, 640, 200, AMBER, 0.6]], fog: 0 }),
];

export const TITLE_SHOT = SHOTS.length - 1;
export const WAIT_SHOT = SHOTS.findIndex((entry) => entry.waitAt !== undefined);
/** If nobody presses, the sparrow calls anyway. */
export const WAIT_SECONDS = 8;
export const RING_SECONDS = 2.2;
/** The logo lands with the last chord, once the dissolve has settled. */
export const LOGO = { at: 1.2, seconds: 0.35 } as const;
/** Cinema bars, in stage pixels. They open for the leap. */
export const BAR = 74;

const STARTS = SHOTS.map((_, index) => SHOTS.slice(0, index).reduce((sum, entry) => sum + entry.seconds, 0));
export const FILM_SECONDS = STARTS[TITLE_SHOT] + SHOTS[TITLE_SHOT].seconds;

export const shotStart = (index: number) => STARTS[index];

export function shotAt(time: number) {
  let index = TITLE_SHOT;
  while (index > 0 && time < STARTS[index]) index -= 1;
  return index;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2);

export function framingAt(entry: Shot, seconds: number): Framing {
  const p = ease(clamp(seconds / entry.seconds));
  const at = (axis: 0 | 1 | 2) => entry.from[axis] + (entry.to[axis] - entry.from[axis]) * p;
  return [at(0), at(1), at(2)];
}

/** Where the bird is on its own path. A leap starts fast; cruising flight is even. */
export function flightAt(entry: Shot, seconds: number): readonly [number, number] {
  const p = clamp(seconds / entry.seconds), q = entry.id === 'leap' ? 1 - (1 - p) ** 2.2 : p, [x0, y0, x1, y1] = entry.fly;
  return [x0 + (x1 - x0) * q, y0 + (y1 - y0) * q];
}

export function levelAt(curve: Curve, seconds: number) {
  const next = curve.findIndex(([at]) => at > seconds);
  if (next === 0) return curve[0][1];
  if (next < 0) return curve[curve.length - 1][1];
  const [a, from] = curve[next - 1], [b, to] = curve[next];
  return from + (to - from) * (seconds - a) / (b - a);
}

const front = (seconds: number, reach: number) => 30 + (1 - (1 - clamp(seconds / RING_SECONDS)) ** 2) * reach;

/** Radius and strength of one ring, or nothing while it is not on screen. */
export function ringAt(ring: Ring, reach: number, seconds: number) {
  const p = (seconds - ring[0]) / RING_SECONDS;
  return p > 0 && p < 1 ? { radius: front(seconds - ring[0], reach), alpha: (1 - p) * 0.85 } : undefined;
}

/** City light at one point, as red, green and blue from 0 to 1. `late` holds a
 * spot back by that many pixels, so windows change in ones and twos. */
export function lightAt(entry: Shot, seconds: number, x: number, y: number, late = 0): [number, number, number] {
  let level = entry.glow;
  const tint: [number, number, number] = [0, 0, 0];
  for (const [at, cx, cy, color, squash] of entry.rings) {
    if (seconds <= at) continue;
    const behind = front(seconds - at, entry.reach) - Math.hypot(x - cx, (y - cy) / squash) - late;
    const passed = clamp(behind / 110);
    if (entry.wake === 'out') level *= 1 - passed;
    else if (entry.wake === 'pass') level = level * (1 - passed) + passed * Math.exp(-Math.max(0, behind) / 460 - (seconds - at) * 0.35);
    else if (!entry.tinted) level = 1 - (1 - level) * (1 - 0.55 * passed);
    else if (passed) for (let i = 0; i < 3; i += 1) tint[i] = Math.min(1, tint[i] + (((color >> (16 - 8 * i)) & 255) / 255) ** 1.8 * passed);
  }
  return entry.tinted ? tint : [level, level, level];
}

/** How far panel `i`, counted from the left, has come in, and how lit it is. */
export function panelAt(entry: Shot, i: number, seconds: number) {
  const since = seconds - entry.panels![3 - i], gates = entry.wake === 'pass';
  if (since < 0) return { shown: gates ? 0 : 1, light: 0 };
  const strike = clamp(since / 0.1);
  // A gate slams shut and goes cold; an answer, once lit, stays.
  return gates ? { shown: 1 - (1 - clamp(since / 0.22)) ** 3, light: strike * (0.3 + 0.7 * Math.exp(-since * 1.5)) } : { shown: 1, light: strike * (0.86 + 0.14 * Math.exp(-since * 3)) };
}

export function captionAlpha(entry: Shot, seconds: number) {
  const line = entry.caption;
  if (!line || seconds <= line.from || seconds >= line.to) return 0;
  return Math.min(1, (seconds - line.from) / 0.7, (line.to - seconds) / 0.5);
}

/** 0..1 of the cinema bars: they close on the first picture and open for the leap. */
export function barsAt(time: number) {
  return Math.min(ease(clamp(time / 1.2)), 1 - ease(clamp((time - STARTS[TITLE_SHOT - 1]) / 0.9)));
}

/** Runs the edit forward, holding once for the player's call. */
export class FilmClock {
  time = 0;
  private called = false;
  private held = 0;

  get shot() { return shotAt(this.time); }
  get seconds() { return this.time - STARTS[this.shot]; }
  get done() { return this.time >= FILM_SECONDS; }
  get waiting() { return !this.called && this.time === STARTS[WAIT_SHOT] + SHOTS[WAIT_SHOT].waitAt!; }

  advance(dt: number) {
    if (this.waiting) {
      this.held += dt;
      if (this.held >= WAIT_SECONDS) this.call();
      return;
    }
    const hold = STARTS[WAIT_SHOT] + SHOTS[WAIT_SHOT].waitAt!;
    const next = Math.min(FILM_SECONDS, this.time + dt);
    this.time = !this.called && this.time < hold && next >= hold ? hold : next;
  }

  /** The player's call. Ignored unless the film is holding for it. */
  call() {
    if (!this.waiting) return false;
    this.called = true;
    this.time = STARTS[WAIT_SHOT + 1];
    return true;
  }
}
