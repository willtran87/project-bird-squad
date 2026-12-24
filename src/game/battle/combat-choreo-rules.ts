/**
 * Pure rules for combat choreography (pose layers, the boss Phase II
 * awakening, suit finishers and reactive rooftop props). No Phaser imports:
 * everything here is unit tested and decides presentation only.
 */

/** A strike at or above this much damage earns a suit finisher, by district.
 * Decks hit harder as a flight goes on, so the bar rises with them: about one
 * or two finishers per fight everywhere (measured with simulate-combat). */
const FINISHER_DAMAGE: readonly number[] = [12, 14, 16, 20];
export function finisherDamage(mapIndex: number) {
  return FINISHER_DAMAGE[Math.max(0, Math.min(FINISHER_DAMAGE.length - 1, Math.floor(mapIndex) || 0))]!;
}
/** Phase II awakening length in ms (scaled by Animation Pace / Fast Mode). */
export const AWAKENING_MS = 900;
/** Peak camera zoom of the awakening punch. */
export const AWAKENING_ZOOM = 1.05;
/** Length of one afterimage in ms, and the spawn interval of a trail. */
export const GHOST_LIFE_MS = 220;
export const GHOST_EVERY_MS = 42;

export type FinisherKind = 'thermal-spiral' | 'tidal-prism' | 'cross-slash' | 'anvil-slam';
export type QualityTier = 'full' | 'trimmed' | 'lean';

const SUIT_FINISHER: Record<string, FinisherKind> = {
  plumes: 'thermal-spiral', basins: 'tidal-prism', quills: 'cross-slash', nests: 'anvil-slam',
};
/** Suit colours: [primary, secondary]. */
export const FINISHER_COLORS: Record<FinisherKind, readonly [number, number]> = {
  'thermal-spiral': [0xffb347, 0xffe08a],
  'tidal-prism': [0x2fc6c9, 0xb28dff],
  'cross-slash': [0xdfe9ff, 0x9fb7d7],
  'anvil-slam': [0xe8c24a, 0x8a6b2c],
};

/** The card's suit picks the choreography; a suitless Major borrows the Leader's suit. */
export function finisherKind(suit: string | null | undefined, leaderSuit?: string): FinisherKind {
  return SUIT_FINISHER[String(suit ?? '').toLowerCase()] ?? SUIT_FINISHER[String(leaderSuit ?? '').toLowerCase()] ?? 'thermal-spiral';
}

/** A big single strike, or a Major Arcana card's first play this fight, earns
 * the bespoke finisher. Repeat Majors do not: starter decks replay one often. */
export function earnsFinisher(play: { damage?: number; cardType?: string; repeat?: boolean }, mapIndex: number) {
  return (play.cardType === 'major' && !play.repeat) || (play.damage ?? 0) >= finisherDamage(mapIndex);
}

/** A hit is heavy (sparrows scatter) at a fifth of max or 8+ raw damage. */
export function heavyStrike(damage: number, maxHp: number) {
  return damage > 0 && (damage >= 8 || damage / Math.max(1, maxHp) >= 0.2);
}

export interface MotionGate { reduced: boolean; tier: QualityTier }

/** Afterimages per lunge: none under Reduced Motion or Lean. */
export function ghostBudget(gate: MotionGate) {
  return gate.reduced || gate.tier === 'lean' ? 0 : gate.tier === 'trimmed' ? 3 : 5;
}

/** Particle counts follow the graphics tier; Reduced Motion draws none. */
export function particleCount(base: number, gate: MotionGate) {
  if (gate.reduced || gate.tier === 'lean') return 0;
  return Math.max(1, Math.round(base * (gate.tier === 'trimmed' ? 0.6 : 1)));
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** The awakening timeline at progress t (0..1): camera punch, lightning,
 * nameplate crack progress and plate alpha. */
export function awakeningFrame(t: number, gate: MotionGate & { shake: boolean; flash: boolean }) {
  t = clamp01(t);
  const rise = clamp01(t / 0.16), fall = clamp01((t - 0.16) / 0.84);
  const punch = t < 0.16 ? 1 - (1 - rise) ** 3 : 0.5 + 0.5 * Math.cos(Math.PI * fall);
  const zoom = gate.reduced || !gate.shake ? 1 : 1 + (AWAKENING_ZOOM - 1) * punch;
  // Two sheet-lightning strikes, 60 ms each.
  const strike = (at: number) => Math.max(0, 1 - Math.abs(t - at) / 0.065);
  const lightning = gate.flash && !gate.reduced ? Math.max(strike(0.06), 0.7 * strike(0.24)) : 0;
  const crack = gate.reduced ? 1 : clamp01(t / 0.34);
  const plate = t < 0.1 ? t / 0.1 : t > 0.8 ? (1 - t) / 0.2 : 1;
  return { zoom, lightning, crack, plate };
}

/** Crimson-gold blend used by the Phase II plate and aura (0 crimson .. 1 gold). */
export function crimsonGold(k: number) {
  const a = 0xd8283c, b = 0xffcf6b, t = clamp01(k);
  const c = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t) << s;
  return c(16) | c(8) | c(0);
}

export interface Sway { angle: number; vel: number }

/** One damped-spring step for a hanging prop (degrees). Allocation free. */
export function swayStep(s: Sway, dtMs: number, stiffness = 0.00006, damping = 0.0042) {
  let left = Math.max(0, Math.min(200, dtMs));
  while (left > 0) {
    const h = Math.min(16, left);
    s.vel += (-stiffness * s.angle - damping * s.vel) * h;
    s.angle += s.vel * h;
    left -= h;
  }
  if (Math.abs(s.angle) < 0.01 && Math.abs(s.vel) < 0.0005) { s.angle = 0; s.vel = 0; }
  return s;
}

/** A gust: kicks the swing so the first peak is about `degrees`. */
export function swayKick(s: Sway, degrees: number, dir = 1) {
  s.vel += dir * degrees * 0.0075;
  return s;
}

export type PropKind = 'lanterns' | 'capacitors' | 'sparrows';

/** Which reactive props dress a district (0 Rooftop, 1 Canal, 2 Spires, 3 High Roost). */
export function districtProps(mapIndex: number): PropKind[] {
  if (mapIndex === 2) return ['capacitors', 'sparrows'];
  return ['lanterns', 'sparrows'];
}

/** Lantern colour and count per district. */
export function lanternStyle(mapIndex: number) {
  return mapIndex === 1 ? { color: 0xffa94d, count: 3 } : mapIndex === 3 ? { color: 0xffe2a0, count: 2 } : { color: 0xffd48a, count: 2 };
}

/** A scattering sparrow's offset at time `ms` after the scare: out and up, wings beating. */
export function sparrowFlight(ms: number, seed: number, away: number) {
  const t = clamp01(ms / 900), k = 1 - (1 - t) ** 2;
  const dx = away * (120 + (seed % 5) * 34) * k;
  const dy = -(90 + (seed % 3) * 40) * k - 18 * Math.sin(Math.PI * t);
  const flap = Math.abs(Math.sin(ms * 0.06 + seed));
  return { dx, dy, flap: 0.35 + 0.65 * flap, alpha: 1 - clamp01((t - 0.55) / 0.45) };
}

/** Points along a sagging cable, for perches and lanterns (u in 0..1). */
export function cablePoint(x1: number, y1: number, x2: number, y2: number, sag: number, u: number) {
  return { x: x1 + (x2 - x1) * u, y: y1 + (y2 - y1) * u + sag * 4 * u * (1 - u) };
}
