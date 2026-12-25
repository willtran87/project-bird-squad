import { LANDINGS, levelAt, SHOTS } from '../film';
import { type LightAt, type Plate, Sky, skyline } from './city';
import { drawFlyer, FLYERS, type Pose } from './flight';
import { B4, blend, clamp, type Frame, ink, mix, noise, PH, PW, smooth } from './frame';
import { parapet } from './places';
import { palette, Sculpt } from './sculpt';
import { blaze, CORNERS, DISTRICTS, ease, flood, mistField, out, type Props, type Scene } from './stage';
import { drawFeather, drawMist, drawRain } from './weather';

/** From the last blow to the first flight of the day: the light goes home, five
 * birds find a ledge, the sun comes up, and they leave from where they sat. */
const TAU = Math.PI * 2, SUN = [168, 214] as const, LEFT = Math.PI + 0.5, BLACK = [0x5a4e90, 0x140f2a] as const;
/** The ledge at the moment of the leap, and how far its top is below its picture's. */
const LEDGE = [372, 258] as const, LIP = 34;

/** The same rooftops and the same clouds, before the sun and after it. */
const LOOKS = [
  { sky: [0x0b1136, 0x20225a, 0x4c3474, 0x8c4c80, 0xc4707a, 0xe8a07c], clouds: [0x12163c, 0x20204e, 0x382c62, 0x5c3c74, 0x92527e, 0xd07c88], far: [0x4a3a70, 0x382e60, 0x9a6a94, 0x80507e], mid: [0x2c2858, 0x1f1c44, 0x6a5490, 0x54406c], near: [0x191a3a, 0x11122a, 0x464478, 0x2a2650], ledge: [0x2c2c50, 0x191a36, 0x8a80b4], stars: 60 },
  { sky: [0x40508e, 0x7c6aa0, 0xd07c92, 0xf49a78, 0xffc47e, 0xffe6a4], clouds: [0x8a5a90, 0xb86a92, 0xe48484, 0xffa878, 0xffcf8c, 0xfff2c4], far: [0xe39a80, 0xc87e7c, 0xffe0a0, 0xffc890], mid: [0xa8627a, 0x7e4868, 0xffc084, 0xe89a80], near: [0x5c3a5c, 0x3e2848, 0xffa866, 0x7a4862], ledge: [0x7a4e5e, 0x4a2e48, 0xffcf90], stars: 0 },
] as const;
interface Scape { sky: Sky; far: Plate; mid: Plate; near: Plate; ledge: Plate }
/** Builds one look a piece at a time. Every shot that asks gets the same one. */
function scape(props: Props, day: 0 | 1) {
  const look = LOOKS[day], set = props.get(`scape-${day}`, () => ({}) as Scape), once = <K extends keyof Scape>(key: K, make: () => Scape[K]) => () => { set[key] ??= make(); };
  const inks = ([wall, shade, edge, haze]: readonly number[]) => ({ wall, shade, edge, haze });
  return {
    set,
    steps: [
      once('sky', () => new Sky({ bands: [0, 0.2, 0.4, 0.56, 0.7, 0.86].map((at, i) => [at, look.sky[i]] as const), clouds: look.clouds, stars: look.stars, cover: 0.54, top: 0, bottom: 0.66, sun: [SUN[0] / PW, SUN[1] / PH], seed: 44 })),
      once('far', () => skyline({ w: 860, h: 200, seed: 5, low: 30, high: 120, narrow: 8, wide: 26, ...inks(look.far), fade: 0.8, pane: [1, 1, 2, 2], busy: 0.3, bright: 0.3 })),
      once('mid', () => skyline({ w: 1000, h: 230, seed: 9, low: 50, high: 165, narrow: 20, wide: 50, ...inks(look.mid), fade: 0.7, pane: [2, 3, 2, 3], busy: 0.3, bright: 0.5 })),
      once('near', () => skyline({ w: 1300, h: 210, seed: 21, low: 60, high: 130, narrow: 50, wide: 120, ...inks(look.near), fade: 0.5, pane: [5, 7, 5, 7], busy: 0.3, bright: 0.5, detail: true })),
      once('ledge', () => parapet(480, 200, look.ledge[0], look.ledge[1], look.ledge[2])),
    ],
  };
}
const awake: LightAt = (_x, _y, late) => late > 0.55 ? 1 : 0;
/** Rooftops as seen from `go` pixels along and `rise` up. */
function roofs(f: Frame, { far, mid, near }: Scape, go: number, rise: number, glow = 0.35, tint?: (x: number, y: number, own: number) => number) {
  far.draw(f, -120 + go * 0.1, 152 + rise * 0.6, { light: awake, glow, tint });
  mid.draw(f, -230 + go * 0.28, 156 + rise * 1.6, { light: awake, glow, tint });
  near.draw(f, -420 + go * 0.62, 214 + rise * 4, { light: awake, glow, tint });
}

let beams: Uint16Array | undefined;
/** The sun and what it does to the air. It is always in the same corner of the sky. */
function sunlight(f: Frame, y: number, live: number, strength: number, lean: boolean) {
  const face = ink(0xfffbe0), [sx, sy] = SUN;
  beams ??= Uint16Array.from({ length: PW * 290 }, (_, i) => {
    const dx = i % PW - sx, dy = (i / PW | 0) - sy, far = Math.hypot(dx, dy), turn = Math.atan2(dy, dx), level = 0.3 * (1 - far / 400) * (0.5 + 0.5 * Math.abs(Math.sin(turn * 9))) * 14 + B4[((i / PW | 0) & 3) << 2 | i % PW & 3] | 0;
    return far > 34 && level > 0 ? ((turn / TAU + 0.5) * 48 | 0) % 48 | level << 8 : 0;
  });
  if (!lean && strength > 0) for (let i = 0; i < beams.length; i += 1) {
    const r = beams[i];
    if (r) f.px[i] = blend(f.px[i], ink(0xfff0b0), (r >> 8) * strength * (0.065 + 0.03 * Math.sin((r & 255) * 0.785 + live * 0.9)));
  }
  for (let py = Math.max(0, y - 120 | 0); py < Math.min(PH, y + 120); py += 1) for (let px = sx - 120; px < sx + 120; px += 1) {
    const d = Math.hypot(px - sx, py - y) / 30, i = py * PW + px, k = Math.max(0, (4 - d) / 3);
    f.px[i] = d <= 1 ? face : blend(f.px[i], face, (k * k * 3.4 + B4[(py & 3) << 2 | px & 3] | 0) / 8);
  }
}

/** Where everyone sits and how they hold themselves. */
const ROW = [
  { name: 'sparrow', slot: 74, size: 112, stand: 0.47, climb: 0.42 },
  { name: 'weaver', slot: 178, size: 86, stand: 0.47, climb: 0.5 },
  { name: 'roller', slot: 246, size: 84, stand: 0.47, climb: 0.55 },
  { name: 'heron', slot: 322, size: 92, stand: 0.62, climb: 0.85 },
  { name: 'shrike', slot: 386, size: 82, stand: 0.47, climb: 0.52 },
] as const;
const INK_NIGHT = ink(0x0c0a20), INK_DAY = ink(0x4a2238);
/** Coats from night to morning, in nine steps. */
function coats(props: Props) {
  return props.get('coats', () => {
    const night = palette({ tint: 0xa4a0e4, wash: 0.42, rim: 0xffa070, iris: 0xa8541c }), day = palette({ tint: 0xffe0c8, wash: 0.25, rim: 0xffd27a, iris: 0xa8541c });
    return Array.from({ length: 9 }, (_, i) => night.map((color, k) => blend(color, day[k], i / 8)));
  });
}

/** After the last blow: the light goes back into the bird it came from. */
export function hush(props: Props): Scene {
  const { set, steps } = scape(props, 0), art = new Sculpt(300, 250), lut = coats(props), dark = palette({ tint: 0x9a90e0, wash: 0.5, rim: 0xd09cff, iris: 0xffb020 });
  // The four, spread out behind the one in front.
  const flock = [['shrike', 96, -62, 74], ['roller', 118, 46, 72], ['heron', 190, -14, 80], ['weaver', 208, 66, 70]] as const;
  return {
    bare: true,
    steps: [...steps.slice(0, 4), () => { mistField(props); }],
    draw(f, { t, live, lean, flash }) {
      const down = ease(t / 4.4), x = 268 - t * 12, y = 118 + down * 62 + Math.sin(live * 1.7) * 3;
      const bird = (name: string, bx: number, by: number, size: number, coat: Uint32Array, pose: Partial<Pose>, power: number) => {
        drawFlyer(art.clear(), FLYERS[name], 150, 125, size, { beat: 0, yaw: LEFT - 0.1, climb: -0.06, bank: 0, above: 0.1, time: live, effort: 0.2, ...pose });
        art.draw(f, coat, bx - 150, by - 125, { base: 2.7, outline: INK_NIGHT, rim: { x: -0.8, y: 0.45, power, wrap: 0 } });
      };
      set.sky.draw(f, live, 0);
      // What is left of the dark goes back where it came from, small and in no order.
      for (let i = 0; i < 7; i += 1) {
        const go = t * (0.8 + noise(i, 2) * 0.5), bx = 330 + i * 34 + go * (112 + noise(i, 4) * 40), by = 254 - noise(i, 5) * 34 - go * 8 + Math.sin(t * 2 + i) * 4;
        if (bx < PW + 30) bird('raider', bx, by, 24 - go * 3, dark, { beat: live * 2.7 + i * 0.37, yaw: -0.35, climb: 0.14, effort: 1 }, 0.4);
      }
      roofs(f, set, 40 - t * 16, 34 * (1 - down), 0.8, (px, _y, own) => blend(own, DISTRICTS[(px + 700) / 118 % 5 | 0], 0.7));
      if (!lean) drawMist(f, mistField(props), PW, 60, 220, 330, live * 14, 0x7a5490, 0.5);
      f.bloom(lean ? 0 : 1);
      flock.forEach(([name, dx, dy, size], i) => {
        const late = 1 - out((t - 0.2 - i * 0.16) / 2.4), beat = live * 1.9 + i * 0.29, push = smooth(0.35, 0.75, Math.sin(live * 1.1 + i * 1.9));
        bird(name, x + dx + late * 90, y + dy - late * 40 + Math.sin(live * 1.5 + i) * 3, size, lut[1], { beat, effort: 0.16 + 0.6 * push, bank: Math.sin(live * 0.9 + i) * 0.12 }, 0.35);
      });
      // Tired, whole, and still burning a little.
      const ember = Math.exp(-t * 0.7);
      f.halo(x, y, ink(0xffa040), 260 * ember, 120);
      bird('sparrow', x, y, 112, lut[1], { beat: live * 1.4, effort: 0.2 + 0.5 * smooth(1.9, 2.3, t) * (1 - smooth(2.7, 3.2, t)), climb: -0.1 + 0.1 * smooth(1.8, 2.6, t), bank: Math.sin(live * 0.8) * 0.1 }, 0.35 + ember * 0.9);
      // The Crow's feathers come down slowly, long after.
      for (let i = 0; i < (lean ? 12 : 26); i += 1) {
        const near = noise(i, 12) ** 2, fall = 26 + near * 44, sway = Math.sin(live * (0.9 + noise(i, 13)) + i * 2.1), fy = (noise(i, 14) * 420 + t * fall) - 40;
        if (fy < PH + 20) drawFeather(f, noise(i, 15) * PW + sway * (12 + near * 16) - t * 9, fy, 8 + near * 17, live * 1.3 + i, sway * 0.7 + i, BLACK[0], BLACK[1]);
      }
      drawRain(f, live, 0.45 * (1 - smooth(0.2, 2, t)), { wind: 0.4, color: 0xc4b4f4 });
      f.vignette(CORNERS);
      flood(f, blaze(flash), (flash ? 1.2 : 0.8) * (1 - out(t / 1.9)), mix(362, x, ease(t / 0.8)), mix(176, y, ease(t / 0.8)));
    },
  };
}

/** One ledge, five birds, and the end of the night. */
export function firstLight(props: Props): Scene {
  const night = scape(props, 0), day = scape(props, 1), art = new Sculpt(300, 250), lut = coats(props), dusk = new Uint32Array(PW * PH);
  return {
    bare: true,
    steps: [...night.steps, ...day.steps],
    draw(f, { t, live, lean }) {
      // The view turns towards the light as it comes.
      const go = -118 * (1 - ease((t - 3) / 2.4)), light = smooth(1.4, 5.2, t), sun = 214 + 84 * (1 - out((t - 2.9) / 2.5)), lx = LEDGE[0] + go * 1.5, top = LEDGE[1] + LIP;
      night.set.sky.draw(f, live, -go * 0.04);
      f.halo(SUN[0], 250, ink(0xff8a5a), 420 * smooth(0, 3, t), 190);
      roofs(f, night.set, go, 0, 0.6);
      night.set.ledge.draw(f, lx, LEDGE[1]);
      if (light > 0) {
        dusk.set(f.px);
        day.set.sky.draw(f, live, -go * 0.04);
        sunlight(f, sun, live, smooth(3.6, 5.4, t), lean);
        roofs(f, day.set, go, 0);
        f.halo(SUN[0], sun, ink(0xffb850), 1100 * smooth(3, 5, t), 150);
        day.set.ledge.draw(f, lx, LEDGE[1]);
        // Morning spreads from where the sun is, a step at a time.
        for (let i = 0; i < f.px.length; i += 1) {
          const x = i % PW, y = i / PW | 0, k = clamp(light * 1.9 - Math.hypot(x - SUN[0], y - 236) / 560) * 10 + B4[(y & 3) << 2 | x & 3] | 0;
          if (k < 10) f.px[i] = blend(dusk[i], f.px[i], k / 10);
        }
      }
      f.bloom(lean ? 0 : 1);
      // One black feather settles beside them. The first wind of the day takes it.
      const rest = clamp(t / 2.1), gone = Math.max(0, t - 3.7), sway = Math.sin(t * 2.6) * (1 - rest);
      const feather = () => drawFeather(f, lx + 26 + sway * 30 + gone * gone * 150, top - 3 - (1 - rest) * 210 - gone * 34 + Math.sin(gone * 5) * 7, 17, gone * 4 + sway * 2, 0.1 + sway * 0.8 + gone * 2, BLACK[0], BLACK[1]);
      // They sit down in turn, right to left, the first one last so nobody covers it.
      for (let i = ROW.length - 1; i >= 0; i -= 1) {
        const { name, slot, size, stand, climb } = ROW[i], land = LANDINGS[name], away = 1 - clamp((t - land + 0.95) / 0.95), since = t - land;
        if (away >= 1) continue;
        const down = since > 0, hop = down ? Math.exp(-since * 7) * Math.sin(since * 22) * 3 : 0, say = i ? 0 : smooth(3.5, 3.6, t) * (1 - smooth(3.85, 4, t)), nod = i ? Math.max(0, Math.sin((t - 4 - i * 0.12) * 9)) * smooth(4 + i * 0.12, 4.05 + i * 0.12, t) * (1 - smooth(4.3 + i * 0.12, 4.36 + i * 0.12, t)) : 0;
        const x = lx + slot + away ** 1.3 * 190, y = top - size * stand - away * 120 + Math.sin(away * Math.PI) * 26 + hop + Math.sin(live * 2 + i) * 0.6, tuck = smooth(0.02, 0.34, since), flare = smooth(0.55, 0, away);
        drawFlyer(art.clear(), FLYERS[name], 150, 125, size, { beat: live * 2.7 + i * 0.3, yaw: LEFT, climb: mix(0.05, climb + 0.35 * (1 - tuck), flare), bank: 0, above: 0.12, time: live * 0.45 + i, effort: 0.95, reach: flare, tuck, nod: -climb * 0.75 * flare - nod * 0.35 + say * 0.3, open: say, ground: down ? top + 2 - y + 125 : undefined });
        const warm = clamp(light * 1.9 - (lx + slot - SUN[0]) / 560);
        art.draw(f, lut[Math.round(warm * 8)], x - 150, y - 125, { base: 2.6, outline: blend(INK_NIGHT, INK_DAY, warm), rim: { x: -0.95, y: 0.12, power: 0.18 + warm * 0.5, wrap: 0 } });
      }
      feather();
    },
  };
}

/** Feathers shaken loose by the leap, still falling when the title arrives. */
export function looseFeathers(f: Frame, since: number, count = 20) {
  for (let i = 0; i < count; i += 1) {
    const t = since - 0.25 - noise(i, 4) * 0.8;
    if (t < 0 || t > 6) continue;
    const go = 1 - Math.exp(-t * 2.4), angle = noise(i, 6) * TAU, far = 70 + noise(i, 7) * 270, sway = Math.sin(t * (1.3 + noise(i, 5)) + i);
    drawFeather(f, 400 + Math.cos(angle) * far * go + sway * 17, 190 + Math.sin(angle) * far * 0.6 * go + t * (15 + noise(i, 9) * 20), 9 + noise(i, 8) * 13, t * 2.2 + i, sway * 0.8 + i, i % 3 ? 0xfff0d4 : 0xe8a468, i % 3 ? 0xb89a86 : 0x8a4a34, clamp((6 - t) / 1.4));
  }
}

/** When each of the others follows, and where they fall in: beside, below, and smaller with distance. */
const FOLLOW = { weaver: [0.52, 116, 86, 60], roller: [0.66, 216, 40, 56], heron: [0.8, 172, -58, 62], shrike: [0.7, 142, 2, 58] } as const;

export function leap(props: Props): Scene {
  const entry = SHOTS.find(({ id }) => id === 'leap')!, { set, steps } = scape(props, 1), art = new Sculpt(400, 330), small = new Sculpt(260, 220), lut = coats(props)[8];
  return {
    bare: true,
    steps,
    draw(f, { t, live, lean }) {
      const push = Math.max(0, t - 0.42), go = push * 120 + push * push * 26, lx = LEDGE[0] + go * 1.5, ly = LEDGE[1] + push * 46, ground = ly + LIP;
      set.sky.draw(f, live, -go * 0.04);
      sunlight(f, SUN[1], live, 1, lean);
      roofs(f, set, go, push * 9);
      f.halo(...SUN, ink(0xffb850), 1100, 150);
      f.bloom(lean ? 0 : 1);
      set.ledge.draw(f, lx, ly);
      const crouch = smooth(0, 0.3, t) * (1 - smooth(0.36, 0.5, t)), first = clamp(push / 0.5), up = smooth(0, 0.12, push);
      const bx = 446 - 196 * ease(push / 2.3) - Math.max(0, push - 1.9) * 30, by = 292 - 112 * 0.47 - 95 * out(push / 1.5) + Math.sin(live * 2.6) * 3 * up;
      // The others were only ever waiting to be asked.
      for (const { name, slot, size, stand, climb } of ROW.slice(1).reverse()) {
        const [start, dx, dy, far] = FOLLOW[name as keyof typeof FOLLOW], p = ease((t - start) / 1.5), sat = t < start, dip = smooth(start - 0.2, start - 0.05, t) * (1 - smooth(start - 0.05, start, t));
        const x = mix(lx + slot, bx + dx, p), y = mix(ground - size * stand + dip * 6, by + dy, p) - Math.sin(p * Math.PI) * 26, tuck = 1 - smooth(start - 0.16, start + 0.06, t);
        if (x > PW + 90) continue;
        drawFlyer(small.clear(), FLYERS[name], 130, 110, mix(size, far, p), { beat: 0.95 + Math.max(0, t - start) * 2.5, yaw: mix(LEFT, Math.PI + 0.42, p), climb: mix(climb, 0.12, smooth(0, 0.5, p)), bank: -0.12 * p, above: 0.12 - 0.07 * p, time: live + dx, effort: 0.95, tuck, nod: -climb * 0.75 * tuck, reach: 1 - smooth(0, 0.3, p), ground: sat ? ground + 2 - y + 110 : undefined });
        small.draw(f, lut, x - 130, y - 110, { base: 2.6, outline: INK_DAY, rim: { x: -0.95, y: 0.1, power: 0.75, wrap: 0 } });
      }
      const spread = smooth(0.02, 0.3, t), y = by + crouch * 7;
      drawFlyer(art.clear(), FLYERS.sparrow, 200, 165, mix(112, 136, ease(push / 2.4)), { beat: t < 0.42 ? 0.94 + t * 0.12 : 0.99 + push * mix(3.1, 2.3, first), yaw: LEFT - push * 0.06, climb: 0.42 * (1 - crouch * 0.6) - 0.2 * smooth(0.6, 2.2, push), bank: -0.16 * smooth(0.3, 1.6, push), above: 0.12 - push * 0.08, time: live, effort: 1, tuck: 1 - spread, nod: -0.315 * (1 - spread), reach: 1 - smooth(0.1, 0.7, push), open: 0.5 * smooth(1.1, 1.3, push), ground: push > 0 ? undefined : ground + 2 - y + 165 });
      art.draw(f, lut, bx - 200, y - 165, { base: 2.7, outline: INK_DAY, rim: { x: -0.95, y: 0.12, power: Math.max(0.6, levelAt(entry.lit, t)), wrap: -0.02 } });
      looseFeathers(f, t - 0.25);
    },
  };
}
