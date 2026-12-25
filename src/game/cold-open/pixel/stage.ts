import { AMBER, GOLD, ICE, LILAC, lightAt, ringAt, type Shot, TEAL } from '../film';
import { type LightAt, type Plate, type PlateStyle, skyline } from './city';
import { blend, clamp, type Frame, ink, lumps, PW } from './frame';
import { drawCall } from './weather';

/** What every scene of the film shares: its shape, its light, and the city. */
export interface Moment {
  /** Seconds into the shot. */
  t: number;
  /** Seconds on screen, the opening screen included, for wind, water and breath. */
  live: number;
  /** Fewer extras for slow devices. */
  lean: boolean;
  /** Full-screen flashes are allowed. */
  flash: boolean;
  /** Reduced motion: one still picture for each shot. */
  calm?: boolean;
}
export interface Scene {
  /** Pieces of the build, small enough to spread over frames. */
  steps: (() => void)[];
  draw: (f: Frame, m: Moment) => void;
  /** Leaves the corners alone, or darkens them itself. */
  bare?: boolean;
}

/** Things more than one shot uses, built once. */
export class Props {
  private readonly made = new Map<string, unknown>();
  get<T>(key: string, make: () => T): T {
    if (!this.made.has(key)) this.made.set(key, make());
    return this.made.get(key) as T;
  }
}

export const ease = (t: number) => { const p = clamp(t); return p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2; };
export const out = (t: number) => 1 - (1 - clamp(t)) ** 3;
/** The corners of the picture sink into this. */
export const CORNERS = ink(0x03051a);
/** A purer version of a colour, for light that lies over blue night. */
export const vivid = (hex: number) => { const c = [hex >> 16, hex >> 8 & 255, hex & 255], low = Math.min(...c) * 0.72; return ink(c.reduce((sum, v) => sum * 256 + Math.round((v - low) / (255 - low) * 255), 0)); };

/** Windows: each has its own threshold, so a brighter city is more lamps, not brighter ones. */
export const windows = (entry: Shot, t: number, dx = 0, dy = 0): LightAt => (x, y, late) => clamp((lightAt(entry, t, x - dx, y - dy, late) - late * 0.9) * 8);
/** Edges glint as the ring crosses them. */
export function wave(entry: Shot, t: number, dx = 0, dy = 0): PlateStyle['wave'] {
  const live = entry.rings.flatMap((ring) => { const state = ringAt(ring, entry.reach, t); return state && ring[3] ? [{ ring, ...state }] : []; });
  return live.length ? (x, y, face) => {
    let best = 0;
    for (const { ring: [, cx, cy, , squash], radius, alpha } of live) {
      const rx = x - dx - cx, ry = (y - dy - cy) / squash, far = Math.hypot(rx, ry) || 1, d = radius - far;
      if (d < -5 || d > 42) continue;
      const facing = face === 1 ? 0.6 + ry / far * 0.5 : face === 2 ? rx / far * 1.3 : -rx / far * 1.3;
      best = Math.max(best, (d < 0 ? 1 + d / 5 : (1 - d / 42) ** 1.4) * clamp(facing) * alpha * 1.25);
    }
    return best;
  } : undefined;
}
export function calls(f: Frame, entry: Shot, t: number, live: number, dx = 0, dy = 0) {
  for (const ring of entry.rings) {
    const state = ringAt(ring, entry.reach, t), [start, x, y, color, squash] = ring;
    if (state && color) drawCall(f, x + dx, y + dy, state.radius, squash, color, state.alpha, live);
    // The place it came from flares, then settles.
    const since = t - start;
    if (color && since > 0) f.halo(x + dx, y + dy, vivid(color), 420 * Math.exp(-since * 2.2), 84);
  }
}
/** Light that fills the picture from one point: 0 none, 1 nearly all of it. */
export function flood(f: Frame, color: number, k: number, x: number, y: number) {
  if (k > 0) for (let i = 0; i < f.px.length; i += 1) f.px[i] = blend(f.px[i], color, clamp(k * 1.7 - Math.hypot(i % PW - x, (i / PW | 0) - y) / 640));
}
/** What the last blow lights the picture with; softer when flashes are off. */
export const blaze = (flash: boolean) => ink(flash ? 0xfff2d4 : 0xe8a070);
/** One strong colour for each district. */
export const DISTRICTS = [TEAL, GOLD, AMBER, LILAC, ICE].map(vivid);
export const mistField = (props: Props) => props.get('mist', () => lumps(PW, 60, 8, 3, 23, 2));

export const cityFar = (props: Props) => props.get('far', () => skyline({ w: 780, h: 210, seed: 5, low: 30, high: 125, narrow: 8, wide: 26, wall: 0x3a3a7c, shade: 0x2b2c66, edge: 0x7d6cb4, haze: 0x8a5c9c, fade: 0.7, pane: [1, 1, 2, 2], busy: 0.42, bright: 1.2 }));
export const cityMid = (props: Props) => props.get('mid', () => skyline({ w: 880, h: 270, seed: 9, low: 60, high: 205, narrow: 20, wide: 50, wall: 0x222a5e, shade: 0x161b42, edge: 0x5a66b0, haze: 0x3a3a7c, fade: 0.6, pane: [2, 3, 2, 3], busy: 0.62, bright: 1, shape: (x) => 0.4 + 0.6 * Math.abs(Math.sin(x * 0.0105)) }));
