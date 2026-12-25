/** The cold open, "Nobody answers": shot list and clock. Pure data and timing,
 * so the edit can be tested and retimed without a renderer.
 *
 * The pictures are drawn from code, one scene per shot, in pixel/scenes.ts.
 * Positions here are pixels on their 640x360 stage. */

/** Start second, centre, colour and vertical squash of one ring of the call. */
export type Ring = readonly [at: number, x: number, y: number, color: number, squash: number];
/** A value over time: pairs of second and level, straight lines between. */
export type Curve = readonly (readonly [at: number, level: number])[];

export interface Shot {
  id: string;
  seconds: number;
  /** Seconds of dissolve from the shot before; 0 is a hard cut. */
  dissolve: number;
  /** 0..1 loudness and thickness of the rain. */
  rain: number;
  /** How far a ring travels before it fades. */
  reach: number;
  rings: readonly Ring[];
  /** What a ring leaves behind: lit windows, a glimmer that dies, or darkness. */
  wake: 'stay' | 'pass' | 'out';
  /** City light before the first ring, 0..1. */
  glow: number;
  /** Strength of the call's light on the bird. */
  lit: Curve;
  /** How far the beak is open. */
  voice: Curve;
  /** Four slanted panels, right to left at these seconds. */
  panels?: readonly number[];
  /** The moment that stands for the whole shot when motion is reduced. */
  still: number;
}

export const AMBER = 0xffc25c, CYAN = 0x6fe6f4, TEAL = 0x4fe0c8, LILAC = 0xf07ee0, ICE = 0xcfe6ff, GOLD = 0xffc62e;
const shot = (id: string, seconds: number, dissolve: number, rain: number, rest: Partial<Shot> = {}): Shot => ({
  id, seconds, dissolve, rain, reach: 640, rings: [], wake: 'stay', glow: 0, lit: [[0, 0]], voice: [[0, 0]], still: seconds, ...rest,
});

/** One blow of the fight: when it lands, where, and whose colour it flies in.
 * The picture and the score both follow these. */
export type Blow = readonly [at: number, x: number, y: number, color: number];
/** The one the sparrow takes, alone. */
export const FIRST_BLOW: Blow = [1.55, 262, 176, 0xff5a48];
export const BLOWS: readonly Blow[] = [[0.6, 404, 126, ICE], [1.2, 432, 238, TEAL], [1.65, 330, 160, LILAC], [2.1, 462, 140, GOLD]];
/** Sparrow and Crow meet, and the night breaks. */
export const FINAL_BLOW: Blow = [3.7, 362, 176, AMBER];
/** A blow holds the picture still for a moment, so it is felt. */
export const HOLD = 0.08;

/** When each bird settles on the ledge after the fight, in seconds of its shot. */
export const LANDINGS = { sparrow: 0.3, heron: 1.3, roller: 1.95, weaver: 2.5, shrike: 3 } as const;

export const SHOTS: readonly Shot[] = [
  // The call: beauty first. A ring of light is what a call looks like.
  shot('high-roost', 6, 1.2, 0.15, {
    rings: [0.9, 2.3, 3.7].map((at): Ring => [at, 470, 92, AMBER, 0.86]), glow: 0.06,
    lit: [[1.3, 0], [1.9, 0.9], [2.6, 0.45], [3.3, 1], [4, 0.5], [4.7, 1], [6, 0.6]], still: 4.6,
  }),
  shot('signal-spires', 4, 0.5, 0.45, {
    rings: [[0.2, -60, 110, AMBER, 0.9], [1.75, 290, 154, CYAN, 1], [2.35, 290, 154, CYAN, 1]], glow: 0.12,
    lit: [[0.2, 0], [0.7, 0.9], [1.6, 0.35], [1.8, 1], [2.3, 0.7], [2.45, 1], [4, 0.6]], voice: [[1.6, 0], [1.75, 1], [2.9, 0.85], [3.2, 0]], still: 2.6,
  }),
  shot('canal-markets', 4, 0.5, 0.3, {
    rings: [[0.1, -80, 170, AMBER, 0.7], [1.8, 334, 143, AMBER, 0.7]], glow: 0.05,
    lit: [[0.1, 0.1], [0.7, 0.9], [1.7, 0.5], [2, 1], [4, 0.7]], voice: [[1.7, 0], [1.85, 1], [2.5, 0.8], [2.7, 0]], still: 2.5,
  }),
  // The cut: the Crow, then every district boss, back the way the call came.
  shot('crow', 4, 0.4, 0.9, {
    rings: [[0.1, -120, 150, AMBER, 0.95]], wake: 'pass', glow: 0.35, lit: [[0.5, 0], [1, 1], [1.6, 0.85], [2.8, 0]], still: 1.25,
  }),
  shot('four-gates', 3, 0, 0, { panels: [0, 0.65, 1.3, 1.95], wake: 'pass' }),
  shot('waiting', 5, 0.8, 0.8, {
    reach: 850, rings: [[0.7, 700, 130, 0, 0.8]], wake: 'out', glow: 1, still: 1.6,
  }),
  // The answer: one held breath, then a first sound that is almost nothing.
  shot('breath', 2.6, 0.6, 0.35),
  shot('first-call', 3, 0, 0.35, {
    rings: [[0, 306, 164, AMBER, 1], [0.5, 306, 164, AMBER, 1]],
    lit: [[0, 0.15], [0.16, 1], [0.5, 0.75], [0.66, 1], [3, 0.55]], voice: [[0, 0], [0.12, 1], [0.42, 0.6], [0.55, 1], [1.7, 0.8], [2.2, 0]], still: 0.95,
  }),
  shot('silence', 3, 0.4, 0.7, { reach: 420, rings: [[0.2, 196, 246, AMBER, 0.5]], wake: 'pass', still: 1.1 }),
  shot('four-answers', 5, 0, 0, { panels: [0, 1.15, 2.3, 3.45] }),
  shot('five-lights', 4, 0.4, 0.35, {
    reach: 190, lit: [[1.6, 0], [2.6, 0.9], [4, 0.7]],
    rings: [[0.2, 196, 246, AMBER, 0.5], [0.5, 356, 262, LILAC, 0.5], [0.8, 250, 150, ICE, 0.5], [1.1, 92, 130, TEAL, 0.5], [1.4, 388, 92, GOLD, 0.5]],
  }),
  // The fight: the Crow sends the dark down, and everyone who answered comes.
  shot('raid', 2.7, 0, 0.6, { glow: 0.7, still: 1.62 }),
  shot('clash', 4.3, 0, 0.6, {
    reach: 230, glow: 0.7, still: 1.26,
    rings: [...BLOWS, FINAL_BLOW].map(([at, x, y, color]): Ring => [at, x, y, color, 1]),
  }),
  // The quiet after: the light goes home, five birds find a ledge, and the sun comes up.
  shot('hush', 3.6, 0, 0.12, { glow: 0.75, still: 2.6 }),
  shot('first-light', 5.6, 0.9, 0, { still: 4.9 }),
  // The leap: off that same ledge, into the day, and straight into the title.
  shot('leap', 3, 0.25, 0, { lit: [[0, 0.4], [1.2, 0.9], [3, 1]], still: 1.5 }),
  shot('title', 5, 1.1, 0, { rings: [[1.3, 320, 100, AMBER, 0.6]] }),
];

export const TITLE_SHOT = SHOTS.length - 1;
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

export function levelAt(curve: Curve, seconds: number) {
  const next = curve.findIndex(([at]) => at > seconds);
  if (next === 0) return curve[0][1];
  if (next < 0) return curve[curve.length - 1][1];
  const [a, from] = curve[next - 1], [b, to] = curve[next];
  return from + (to - from) * (seconds - a) / (b - a);
}

const front = (seconds: number, reach: number) => 15 + (1 - (1 - clamp(seconds / RING_SECONDS)) ** 2) * reach;

/** Radius and strength of one ring, or nothing while it is not on screen. */
export function ringAt(ring: Ring, reach: number, seconds: number) {
  const p = (seconds - ring[0]) / RING_SECONDS;
  return p > 0 && p < 1 ? { radius: front(seconds - ring[0], reach), alpha: (1 - p) * 0.85 } : undefined;
}

/** City light at one point, 0..1. `late` (0..1) holds a window back, so they
 * change in ones and twos as the ring goes by. */
export function lightAt(entry: Shot, seconds: number, x: number, y: number, late = 0) {
  let level = entry.glow;
  for (const [at, cx, cy, , squash] of entry.rings) {
    if (seconds <= at) continue;
    const behind = front(seconds - at, entry.reach) - Math.hypot(x - cx, (y - cy) / squash) - late * 90, passed = clamp(behind / 40);
    if (entry.wake === 'out') level *= 1 - passed;
    else if (entry.wake === 'pass') level = level * (1 - passed) + passed * Math.exp(-Math.max(0, behind) / 230 - (seconds - at) * 0.35);
    else level = 1 - (1 - level) * (1 - 0.6 * passed);
  }
  return level;
}

/** How far panel `i`, counted from the left, has come in, and how lit it is. */
export function panelAt(entry: Shot, i: number, seconds: number) {
  const since = seconds - entry.panels![3 - i], gates = entry.wake === 'pass';
  if (since < 0) return { shown: gates ? 0 : 1, light: 0, since };
  const strike = clamp(since / 0.1);
  // A gate slams shut and goes cold; an answer, once lit, stays.
  return gates ? { shown: 1 - (1 - clamp(since / 0.22)) ** 3, light: strike * (0.3 + 0.7 * Math.exp(-since * 1.5)), since } : { shown: 1, light: strike * (0.86 + 0.14 * Math.exp(-since * 3)), since };
}

/** 0..1 of the cinema bars: they close on the first picture and open for the leap. */
export function barsAt(time: number) {
  return Math.min(ease(clamp(time / 1.2)), 1 - ease(clamp((time - STARTS[TITLE_SHOT - 1]) / 0.9)));
}

/** Runs the edit forward. */
export class FilmClock {
  time = 0;

  get shot() { return shotAt(this.time); }
  get seconds() { return this.time - STARTS[this.shot]; }
  get done() { return this.time >= FILM_SECONDS; }

  advance(dt: number) { this.time = Math.min(FILM_SECONDS, this.time + dt); }
}
