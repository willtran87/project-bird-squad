import { AMBER, type Blow, BLOWS, FINAL_BLOW, FIRST_BLOW, GOLD, HOLD, ICE, LILAC, SHOTS, TEAL } from '../film';
import type { Plate } from './city';
import { Sky } from './city';
import { drawFlyer, FLYERS, type Pose } from './flight';
import { blend, clamp, type Frame, ink, mix, noise, PH, PW, smooth } from './frame';
import { palette, Sculpt } from './sculpt';
import { blaze, calls, cityFar, cityMid, CORNERS, DISTRICTS, ease, flood, mistField, type Moment, out, type Props, type Scene, wave, windows } from './stage';
import { drawBurst, drawFeather, drawMist, drawMotes, drawRain, drawSlash, drawTrail } from './weather';

/** The fight over the city: the Crow's flock comes down on one sparrow, and the
 * four who answered come to meet it. */
type Spot = readonly [x: number, y: number];
const TAU = Math.PI * 2, OUTLINE = ink(0x080616), HEM = ink(0x6a4aa8), EMBER = 0xff7a10;
/** Facing right and a little towards us, or the same to the left. */
const RIGHT = -0.38, LEFT = Math.PI + 0.38;
/** Seconds from the last blow until its light has filled the picture. */
const LIT = 0.42;

/** Seconds with the holds taken out: birds stop on a blow, sparks do not. */
const moving = (t: number, blows: readonly Blow[]) => t - blows.reduce((sum, [at]) => sum + clamp(t - at, 0, HOLD), 0);
/** The two shots are one take. This is where the second begins, in seconds and with the holds out. */
const CUT = SHOTS.find((one) => one.id === 'raid')!.seconds, START = moving(CUT, [FIRST_BLOW]);
function shake(t: number, blows: readonly Blow[], size: number): Spot {
  let x = 0, y = 0;
  for (const [at] of blows) { const p = (t - at) / 0.3; if (p > 0 && p < 1) { x += Math.sin(p * 31) * size * (1 - p); y += Math.cos(p * 26) * size * 0.7 * (1 - p); } }
  return [Math.round(x), Math.round(y)];
}

/** Everything a blow throws off: a burst, a cut, sparks and feathers. */
function strike(f: Frame, [at, x, y, color]: Blow, t: number, angle: number, plumes: readonly [number, number], size: number, lean: boolean) {
  const since = t - at;
  if (since <= 0 || since > 2.2) return;
  const last = size > 100;
  if (!last) drawSlash(f, x, y, angle, size * 1.1, since / 0.34, color);
  drawBurst(f, x, y, size, since / (last ? 0.5 : 0.24), color, at * 10);
  if (since < 0.8) drawMotes(f, lean ? 14 : 34, color, (i) => {
    const p = since / 0.8, a = angle + (noise(i, at) - 0.5) * 3.4, far = (30 + noise(i, at + 1) * 150) * out(p);
    return [x + Math.cos(a) * far, y + Math.sin(a) * far + p * p * 60, (1 - p) * 1.5, i % 4 ? 1 : 2];
  });
  for (let i = 0; i < (lean ? 4 : 9); i += 1) {
    const go = 1 - Math.exp(-since * 3.4), a = angle + (noise(i, at + 2) - 0.5) * 3, far = 26 + noise(i, at + 3) * 96;
    drawFeather(f, x + Math.cos(a) * far * go + Math.sin(since * 2.4 + i) * 9, y + Math.sin(a) * far * go + since * since * 26 + since * 14, 8 + noise(i, 5) * 9, since * 5 + i, a + since * 2.4, plumes[0], plumes[1], clamp((2.2 - since) / 0.6));
  }
}

function stage(props: Props) {
  let sky: Sky, far: Plate, mid: Plate;
  return {
    steps: [
      () => { sky = props.get('storm', () => new Sky({ bands: [[0, 0x0a0c2a], [0.3, 0x1a1e54], [0.55, 0x43307c], [0.75, 0x964a84], [0.92, 0xe88468]], clouds: [0x0e1130, 0x1b1f4c, 0x30306c, 0x54428c, 0x885498, 0xcc7894], cover: 0.6, top: 0, bottom: 0.72, sun: [0.42, 0.95], seed: 51 })); },
      () => { far = cityFar(props); }, () => { mid = cityMid(props); }, () => { mistField(props); },
    ],
    /** Sky and city, every district lit in its own Leader's colour. */
    draw(f: Frame, { t, live, lean }: Moment, id: string, pan: number, [sx, sy]: Spot) {
      const entry = SHOTS.find((one) => one.id === id)!, light = windows(entry, t, sx, sy), glint = wave(entry, t, sx, sy), tint = (x: number, _y: number, own: number) => blend(own, DISTRICTS[(x + pan + 640) / 118 % 5 | 0], 0.72);
      sky.draw(f, live * 3, pan * 0.12 - sx);
      far.draw(f, -60 - pan * 0.3 + sx, 158 + sy, { light, tint, wave: glint, waveInk: ink(0xe8dcff), glow: 0.8, time: live });
      if (!lean) drawMist(f, mistField(props), PW, 60, 214 + sy, 306 + sy, live * 26, 0x7a4c8c, 0.6);
      mid.draw(f, -90 - pan * 0.7 + sx, 156 + sy, { light, tint, wave: glint, waveInk: ink(0xe8dcff), glow: 1, time: live });
    },
  };
}

const heroLut = () => palette({ tint: 0xc4b0e4, wash: 0.28, rim: AMBER, iris: 0xa8541c }), darkLut = () => palette({ tint: 0x9a90e0, wash: 0.42, rim: 0xd09cff, iris: 0xffb020, fierce: true });
const ALONE = [0xe8a468, 0x8a4a34] as const, BLACK = [0x6a5ea0, 0x1c1636] as const;

/** A bird of the Crow's, with its eyes alight. */
function dark(f: Frame, art: Sculpt, lut: Uint32Array, name: 'raider' | 'crow', x: number, y: number, size: number, pose: Pose, power = 0.95, base = 2.8) {
  if (y > PH + size * 0.7 || y < -size * 1.1 || x > PW + size * 1.2 || x < -size * 1.2) return;
  const cx = art.w / 2, cy = art.h / 2, eye = drawFlyer(art.clear(), FLYERS[name], cx, cy, size, pose);
  art.draw(f, lut, x - cx, y - cy, { base, power: 3, outline: HEM, rim: { x: -0.55, y: 0.5, power, wrap: -0.1 } });
  if (eye) f.halo(x - cx + eye[0], y - cy + eye[1], ink(EMBER), size * 0.16, 16 + size * 0.08);
}

/** Who lands each blow, from where, and where they gather afterwards. */
const CREW = [
  { name: 'shrike', from: [-0.72, -0.7], home: [150, 98], size: 72, color: ICE },
  { name: 'heron', from: [-0.8, 0.6], home: [72, 176], size: 78, color: TEAL },
  { name: 'roller', from: [-1, -0.08], home: [92, 262], size: 74, color: LILAC },
  { name: 'weaver', from: [-0.75, 0.66], home: [186, 288], size: 74, color: GOLD },
] as const;

/** Eyes in the cloud, each a bird waiting its turn. The last pair is the Crow's. */
const LURKERS = [[560, 84], [470, 70], [612, 134], [520, 128], [424, 98], [586, 178], [484, 164], [628, 74]] as const;
const CROW = { eye: 7, go: START + 2.2 } as const;
const eyeAt = (i: number, s: number): Spot => [LURKERS[i][0] - s * 6, LURKERS[i][1]];

interface Dive { eye: number; go: number; end: number; to: Spot; size: number; then: 'bounce' | 'pass' | 'fall'; push: Spot }
/** Every raider from the eye it leaves to where it is going, and what becomes of it there. */
export const DIVES: readonly Dive[] = [
  { eye: 3, go: 0.7, end: FIRST_BLOW[0], to: [FIRST_BLOW[1] + 40, FIRST_BLOW[2] - 8], size: 92, then: 'bounce', push: [0, 0] },
  { eye: 1, go: 0.85, end: 1.67, to: [60, 62], size: 118, then: 'pass', push: [0, 0] },
  { eye: 5, go: 1, end: 1.92, to: [84, 326], size: 128, then: 'pass', push: [0, 0] },
  ...BLOWS.map(([at, x, y], i): Dive => { const end = START + moving(at, BLOWS), [fx, fy] = CREW[i].from; return { eye: [0, 6, 4, 2][i], go: end - 1.15, end, to: [x + 34, y], size: 84, then: 'fall', push: [-fx * 150, -fy * 70] }; }),
];
/** Where a raider is, `s` seconds into the fight. Once it has left its cloud it is always somewhere. */
export function raiderAt({ eye, go, end, to, size, then, push }: Dive, s: number) {
  if (s <= go) return undefined;
  const p = (s - go) / (end - go), u = Math.max(0, s - end), q = (then === 'pass' ? p : Math.min(1, p)) ** 1.7, [ex, ey] = eyeAt(eye, go), hurt = 1 - Math.exp(-u * 3);
  let x = mix(ex, to[0], q), y = mix(ey, to[1], q) + Math.sin(Math.min(1, p) * Math.PI) * 20;
  if (then === 'bounce') { x += 130 * hurt; y -= u * 60 + u * u * 400; }
  if (then === 'fall') { x += push[0] * hurt; y += push[1] * hurt + u * u * 260; }
  return { x, y, size: size * mix(0.2, 1, Math.min(1.2, q)), p, u };
}

/** The cloud looks back: every bird that has not dropped yet. */
function lurk(f: Frame, s: number, live: number) {
  LURKERS.forEach((_, i) => {
    const start = 0.08 + i * 0.065, leave = i === CROW.eye ? CROW.go : DIVES.find((one) => one.eye === i)!.go, wide = smooth(start, start + 0.12, s) * (1 - smooth(leave, leave + 0.08, s));
    if (wide < 0.2 || Math.abs((live * 0.9 + noise(i, 8) * 5) % 3 - 0.05) < 0.05) return;
    const [x, y] = eyeAt(i, s), ex = Math.round(x), ey = Math.round(y + Math.sin(live * 2 + i) * 2);
    for (const side of [0, 7]) { f.rect(ex + side - 1, ey - 1, 5, 4, OUTLINE); f.rect(ex + side, ey, 3, wide > 0.7 ? 2 : 1, ink(0xffd060)); f.dot(ex + side + 1, ey, 0xffffffff); }
    f.halo(ex + 4, ey, ink(EMBER), 15 * wide, 24);
  });
}

function drawRaider(f: Frame, art: Sculpt, lut: Uint32Array, k: number, s: number, live: number, [jx, jy]: Spot) {
  const bird = raiderAt(DIVES[k], s);
  if (!bird) return;
  const { x, y, size, p, u } = bird, { then } = DIVES[k], falling = then === 'fall' && u > 0;
  dark(f, art, lut, 'raider', x + jx, y + jy, size, falling
    ? { beat: 0.05 + u * 0.5, yaw: LEFT + u * 2, climb: 0.5 + u * 8.5, bank: u * 5, above: 0.12, time: live, effort: 0.6, reach: 0.5, open: 1 }
    : { beat: p < 0.75 ? 0.72 + p * 0.1 : 0.8 + (p - 0.75) * 1.4, yaw: LEFT - 0.1, climb: -0.42 + (then === 'bounce' ? Math.min(1.5, u * 5) : Math.max(0, p - 0.8) * 0.5), bank: 0.25 - k % 4 * 0.16, above: 0.2, time: live, effort: 0.95, reach: smooth(0.7, 1, p), open: smooth(0.55, 0.8, p) });
}

/** Where the raid leaves the sparrow, and the clash picks it up. */
const SHAKEN: Spot = [172, 186];

export function raid(props: Props): Scene {
  const back = stage(props), art = new Sculpt(330, 270), hero = new Sculpt(300, 250), lut = heroLut(), night = darkLut(), [hit] = FIRST_BLOW;
  return {
    steps: back.steps,
    draw(f, m) {
      const { t, live, lean } = m, jolt = shake(t, [FIRST_BLOW], 7), time = moving(t, [FIRST_BLOW]), after = Math.max(0, time - hit);
      back.draw(f, m, 'raid', t * 22, jolt);
      lurk(f, time, live);
      f.bloom(lean ? 0 : 1);
      const fly = (k: number) => drawRaider(f, art, night, k, time, live, jolt);
      for (let k = DIVES.length - 1; k > 2; k -= 1) fly(k);
      if (!after) fly(0);
      // Alone, and hit hard, and still in the air.
      const hurt = Math.exp(-after * 3.2) * Number(after > 0), knock = out(after / 0.5), brace = smooth(0.35, 0.9, t);
      const rest = smooth(0.5, 1.05, after), x = mix(214 - brace * 8 - knock * 74, SHAKEN[0], rest), y = mix(190 + knock * 30, SHAKEN[1], rest) + Math.sin(live * 5) * 3;
      drawFlyer(hero.clear(), FLYERS.sparrow, 150, 125, 110, { beat: live * 2.6, yaw: RIGHT + hurt * 0.5, climb: 0.18 + brace * 0.12 + hurt * 1.5, bank: hurt * -0.9, above: 0.08, time: live, effort: 0.85, open: Math.max(hurt, smooth(0.75, 1, after)), reach: brace * 0.7 });
      hero.draw(f, lut, x - 150 + jolt[0], y - 125 + jolt[1], { base: 2.9, outline: OUTLINE, rim: { x: 0.7, y: 0.3, power: 0.5 + 0.5 * hurt, wrap: 0.05 } });
      if (after) fly(0);
      strike(f, FIRST_BLOW, t, 2.5, ALONE, 62, lean);
      fly(1); fly(2);
      drawRain(f, live, 0.6, { wind: 0.7, color: 0xc4b4f4 });
    },
  };
}

export function clash(props: Props): Scene {
  const back = stage(props), art = new Sculpt(270, 230), big = new Sculpt(560, 460), lut = heroLut(), night = darkLut(), all = [...BLOWS, FINAL_BLOW], entry = SHOTS.find((one) => one.id === 'clash')!;
  const luts = CREW.map(({ color }) => palette({ tint: 0xe0d8ff, wash: 0.16, rim: color })), [end, ex, ey] = FINAL_BLOW;
  return {
    bare: true,
    steps: back.steps,
    draw(f, m) {
      const { t, live, lean, flash } = m, warm = blaze(flash);
      if (flash && t > end + LIT) { f.px.fill(warm); return; }
      const [jx, jy] = shake(t, all, 5), time = moving(t, all), when = all.map(([at]) => moving(at, all)), s = START + time, pan = CUT * 22 + t * 34, last = Math.max(0, time - when[4]);
      back.draw(f, m, 'clash', pan, [jx, jy]);
      calls(f, entry, t, live, jx, jy);
      lurk(f, s, live);
      // Those already beaten fall away behind the rest.
      for (let k = 0; k < DIVES.length; k += 1) drawRaider(f, art, night, k, s, live, [jx, jy]);
      // The last eyes were the Crow's. He comes out of the cloud himself, and one small bird goes up to meet him.
      const come = smooth(CROW.go, CROW.go + 1, s), lunge = ease((time - when[4] + 0.42) / 0.42), wind = smooth(2.45, 3.05, time) * (1 - lunge);
      if (come > 0) {
        const [ox, oy] = eyeAt(CROW.eye, CROW.go), x = mix(ox, 500, come) + wind * 14 - lunge * 40, y = mix(oy, 168, come) - wind * 14 + lunge * 24;
        dark(f, big, night, 'crow', x + jx, y + jy, 176 * mix(0.12, 1, come ** 1.4), { beat: time < 3.05 ? 0.2 + (time - 2.25) * 0.95 : 0.96 + (time - 3.05) * 0.16, yaw: LEFT, climb: 0.3 * (1 - lunge) - 0.16, bank: -0.12 + lunge * 0.2, above: 0.06, time: live, effort: 1, reach: lunge, open: smooth(2.7, 2.95, time) }, 1.15, 1.9);
      }
      CREW.forEach(({ name, from: [fx, fy], home, size, color }, i) => {
        const [, x, y] = BLOWS[i], n = Math.hypot(fx, fy), dx = -fx / n, dy = -fy / n;
        // In along a straight line, through the blow, and round to the others.
        const path = (at: number): Spot => {
          const u = at - when[i], sx = x - dx * 40, sy = y - dy * 34;
          if (u <= 0) return [sx + dx * u * 760, sy + dy * u * 760 - u * u * 160];
          const p = Math.min(1, u / 1.15), a = 1 - p, bx = sx + dx * 170, by = sy + dy * 120;
          return [a ** 3 * sx + 3 * a * a * p * bx + 3 * a * p * p * (home[0] + 60) + p ** 3 * home[0], a ** 3 * sy + 3 * a * a * p * by + 3 * a * p * p * (home[1] - 30) + p ** 3 * home[1]];
        };
        const u = time - when[i];
        if (u < -0.6) return;
        const [px, py] = path(time), settle = smooth(0.1, 1, u), dive = u < 0.04;
        if (u < 0.3) drawTrail(f, color, size * 0.16, (b) => { const [qx, qy] = path(time - b * 0.2); return [qx + jx, qy + jy]; });
        drawFlyer(art.clear(), FLYERS[name], 135, 115, size, { beat: dive ? 0.76 : live * 2.2 + i * 0.27, yaw: RIGHT - Math.sin(clamp(u / 0.9) * Math.PI) * 0.9, climb: dive ? Math.atan2(-dy, dx) * 0.85 : 0.6 * (1 - settle) + 0.06, bank: Math.sin(clamp(u / 1) * Math.PI) * 0.8, above: 0.08, time: live + i, effort: 0.9, reach: u > -0.12 && u < 0.2 ? 1 : 0, open: u > -0.2 && u < 0.35 || time > 3 ? 0.8 : 0 });
        art.draw(f, luts[i], px - 135 + jx, py - 115 + Math.sin(live * 3 + i * 2) * 2 * settle + jy, { base: 2.9, outline: OUTLINE, rim: { x: 0.75, y: -0.3, power: 0.65 + 0.4 * Math.exp(-Math.max(0, u) * 2), wrap: 0 } });
      });
      const rally = smooth(0, 1, time), hx = mix(SHAKEN[0], 226, rally) - wind * 22 + lunge * 80, hy = mix(SHAKEN[1], 196, rally) + Math.sin(live * 5) * 3 * (1 - lunge) + wind * 22 - lunge * 12, charge = smooth(2.5, 3.4, time);
      if (lunge > 0) drawTrail(f, AMBER, 20, (b) => [hx - b * 110 * lunge + jx, hy + b * 40 * lunge + jy]);
      drawFlyer(art.clear(), FLYERS.sparrow, 135, 115, 110, { beat: live * 2.6, yaw: RIGHT, climb: 0.34 - rally * 0.22 + wind * 0.25 + lunge * 0.1, bank: 0.1 * rally * Math.sin(live * 2), above: 0.07, time: live, effort: 0.88 - lunge * 0.6, open: charge > 0.5 ? 1 : clamp(1 - time / 0.3), reach: 0.7 * (1 - rally) });
      art.draw(f, lut, hx - 135 + jx, hy - 115 + jy, { base: 2.9 + charge * 0.5, outline: OUTLINE, rim: { x: 0.85, y: 0, power: 0.55 + charge * 0.6, wrap: -0.05 * charge } });
      if (charge > 0 && !last) {
        // The call gathers in before it goes out.
        f.halo(hx + 58, hy - 8, ink(0xffa838), charge * 420, 40 + charge * 70);
        drawMotes(f, lean ? 16 : 40, 0xffd890, (i) => { const p = (time * 1.4 + noise(i, 2)) % 1, a = noise(i, 3) * TAU, r = (1 - p) * 120; return [hx + 58 + Math.cos(a) * r, hy - 8 + Math.sin(a) * r * 0.8, p * charge * 1.2, i % 5 ? 1 : 2]; });
      }
      f.bloom(lean ? 0 : 1);
      strike(f, FIRST_BLOW, CUT + t, 2.5, ALONE, 62, lean);
      BLOWS.forEach((blow, i) => strike(f, blow, t, Math.atan2(-CREW[i].from[1], -CREW[i].from[0]), BLACK, 66, lean));
      strike(f, FINAL_BLOW, t, 0, BLACK, 250, lean);
      drawRain(f, live, 0.6, { wind: 0.7, color: 0xc4b4f4 });
      f.vignette(CORNERS);
      // Everything goes to light.
      flood(f, warm, flash ? smooth(0.1, LIT, t - end) : 0.8 * smooth(0, 0.6, t - end), ex, ey);
    },
  };
}
