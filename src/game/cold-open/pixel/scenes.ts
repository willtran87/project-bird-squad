import { AMBER, CYAN, GOLD, ICE, LILAC, levelAt, lightAt, panelAt, SHOTS, TEAL } from '../film';
import { type Bust, makeBust } from './bust';
import { district, type LightAt, Plate, Sky, skyline } from './city';
import { clash, raid } from './fight';
import { drawFlyer, FLYERS } from './flight';
import { B4, blend, clamp, type Frame, ink, mix, noise, PH, PW, smooth } from './frame';
import { mastField, panelSpan, parapet, perchedSparrow, quay, roostTower } from './places';
import { type Grade, palette, Sculpt } from './sculpt';
import { calls, cityFar, cityMid, ease, mistField, out, type Props, type Scene, vivid, wave, windows } from './stage';
import { drawBokeh, drawBreath, drawCall, drawFeather, drawMist, drawMotes, drawRain, drawWater } from './weather';

const NIGHT = ink(0x03051a), TAU = Math.PI * 2;
const at = (id: string) => SHOTS.find((entry) => entry.id === id)!;
/** A blink every few seconds, sometimes a double. */
function blink(live: number, seed = 0) {
  const beat = (live + noise(seed, 3) * 3) / (2.7 + noise(seed, 4)), p = (beat % 1) * 2.7;
  const shut = (from: number) => clamp(1 - Math.abs(p - from - 0.07) / 0.08);
  return Math.max(shut(0.1), Math.floor(beat) % 3 === 2 ? shut(0.36) : 0);
}

interface Act { bust: Bust; lut: Uint32Array; x: number; y: number; open?: number; shut?: number; lift?: number; breath?: number; wind: number; live: number; rim?: { x: number; y: number; power: number; wrap: number }; flip?: boolean; base?: number; span?: (y: number) => readonly [number, number] }
/** Draws a close-up bird with its parts at their own places. */
function perform(f: Frame, { bust, lut, x, y, open = 0, shut = 0, lift = 0, breath = 0, wind, live, rim, flip = false, base, span }: Act) {
  const hx = x + lift * (flip ? -1 : 1), hy = y - lift + breath, style = { rim, flip, base, span };
  bust.head.draw(f, lut, hx, hy, { ...style, ripple: bust.ripple, wind: wind * (1.1 + Math.sin(live * 1.3) * 0.4), time: live });
  bust.lid(shut)?.draw(f, lut, hx, hy, style);
  bust.beak(open).draw(f, lut, hx, hy, style);
  bust.body.draw(f, lut, x, y + breath * 0.5, style);
}

function highRoost(props: Props): Scene {
  const entry = at('high-roost'), art = new Sculpt(300, 260), lut = palette({ tint: 0x8c9ce8, wash: 0.5, rim: AMBER });
  let sky: Sky, far: Plate, mid: Plate, near: Plate, tower: Plate;
  return {
    steps: [
      () => { sky = new Sky({ bands: [[0, 0x060820], [0.24, 0x10174a], [0.46, 0x29296e], [0.62, 0x544090], [0.74, 0x9a5c9a], [0.84, 0xe88f8c]], stars: 190, moon: [150, 96, 24, 0xfff2d8], clouds: [0x15174a, 0x25266a, 0x413d8e, 0x6d5dae, 0xb488c0, 0xf4c0c0], cover: 0.5, top: 0.04, bottom: 0.7, sun: [0.24, 0.26] }); },
      () => { far = cityFar(props); }, () => { mid = cityMid(props); }, () => { near = cityNear(props); },
      () => { tower = roostTower(0x2a2f68, 0x181c46, 0x7a80cc); }, () => { mistField(props); },
    ],
    draw(f, { t, live, lean }) {
      // The camera sinks from the moon to the rooftops.
      const rise = 78 * (1 - ease(t / 4.6)), pan = -t * 5, light = windows(entry, t, pan * 0.7, rise * 0.7), glint = wave(entry, t, pan * 0.7, rise * 0.7);
      sky.draw(f, live, t * 2);
      for (let i = 0; i < 9; i += 1) {
        const x = 92 + t * 34 - i * 11 + noise(i, 3) * 6, y = 66 + i * 3 + noise(i, 4) * 9 - t * 4 + rise * 0.1, up = Math.round(Math.sin(live * 9 + i) * 1.6);
        for (const side of [-1, 1]) { f.dot(x + side, y, NIGHT); f.dot(x + side * 2, y - up, NIGHT); f.dot(x + side * 3, y - up, NIGHT); }
        f.dot(x, y, NIGHT);
      }
      far.draw(f, -50 + pan * 0.35, 150 + rise * 0.35, { light, wave: glint, waveInk: ink(AMBER), glow: 0.7, time: live });
      if (!lean) drawMist(f, mistField(props), PW, 60, 196 + rise * 0.4 | 0, 284 + rise * 0.4 | 0, live * 9, 0x8a68b4, 0.6);
      mid.draw(f, -110 + pan * 0.7, 122 + rise * 0.7, { light, wave: glint, waveInk: ink(AMBER), time: live });
      tower.draw(f, 410 + pan * 0.7, 67 + rise * 0.7, { light, wave: glint, waveInk: ink(AMBER) });
      const pulse = Math.max(...entry.rings.map(([start]) => t > start ? Math.exp(-(t - start) * 1.6) : 0));
      const lampX = Math.round(470 + pan * 0.7), lampY = Math.round(92 + rise * 0.7), beam = 5 + pulse * 26;
      f.halo(lampX, lampY, ink(0xff9c2c), 200 + pulse * 480, 104);
      // The lamp throws a thin star when it calls.
      for (let k = 3; k < beam; k += 1) for (const [a, b, far] of [[k, 0, 1], [-k, 0, 1], [0, k, 0.5], [0, -k, 0.5]]) if (k < beam * far) f.spark(lampX + a, lampY + b, ink(0xffe2a0), (1 - k / beam / far) * (0.35 + pulse * 0.6));
      if (!lean) drawMist(f, mistField(props), PW, 60, 270 + rise * 0.7 | 0, 350 + rise * 0.7 | 0, live * 16 + 200, 0x3c3f86, 0.75);
      calls(f, entry, t, live, pan * 0.7, rise * 0.7);
      // Before anyone presses, the tower calls quietly to itself.
      const hush = live % 3.2 / 2.6;
      if (t < 0.6 && hush < 1) drawCall(f, 470 + pan * 0.7, 92 + rise * 0.7, 14 + out(hush) * 330, 0.86, AMBER, (1 - hush) * 0.6 * (1 - t / 0.6), live);
      near.draw(f, -150 + pan * 1.7, 206 + rise * 1.6, { light, wave: glint, waveInk: ink(AMBER), time: live });
      const p = t / entry.seconds, bx = mix(-130, 372, p ** 0.9), by = 262 - 96 * smooth(0, 0.85, p) + Math.sin(live * 2.1) * 3;
      drawFlyer(art.clear(), FLYERS.harrier, 150, 130, 118, { beat: live * 1.25, yaw: -0.5 + p * 0.2, climb: 0.2 - p * 0.12, bank: 0.1 + 0.14 * Math.sin(live * 0.9), above: 0.4 - p * 0.12, time: live, effort: 0.3 + 0.7 * smooth(-0.5, 0.4, Math.sin(live * 1.1 + 0.6)) });
      const dx = 470 - bx, dy = 92 - by, n = Math.hypot(dx, dy);
      art.draw(f, lut, bx - 150, by - 130, { base: 2.2, outline: ink(0x0c0c2a), rim: { x: dx / n, y: dy / n, power: levelAt(entry.lit, t), wrap: -0.1 } });
    },
  };
}
const cityNear = (props: Props) => props.get('near', () => skyline({ w: 1000, h: 240, seed: 21, low: 90, high: 166, narrow: 50, wide: 120, wall: 0x151b40, shade: 0x0a0d24, edge: 0x4a5a9c, haze: 0x0b0e24, fade: 0.4, pane: [5, 7, 5, 7], busy: 0.42, bright: 0.8, detail: true }));

function signalSpires(): Scene {
  const entry = at('signal-spires'), warm = palette({ tint: 0x9a8ce8, wash: 0.5, rim: AMBER, iris: 0x9a4a1c }), cool = palette({ tint: 0x9a8ce8, wash: 0.5, rim: CYAN, iris: 0x9a4a1c });
  let sky: Sky, back: Plate, masts: Plate, bust: Bust;
  return {
    steps: [
      () => { sky = new Sky({ bands: [[0, 0x0b0726], [0.3, 0x231250], [0.55, 0x4a1f78], [0.75, 0x8a3690], [0.92, 0xd8609a]], stars: 60, clouds: [0x1a0d3e, 0x2e1660, 0x4c2484, 0x7a3a9e, 0xb458a8, 0xf08cb4], cover: 0.46, top: 0, bottom: 0.75, sun: [0.7, 0.9], seed: 8 }); },
      () => { back = skyline({ w: 760, h: 230, seed: 14, low: 40, high: 190, narrow: 12, wide: 34, wall: 0x35206a, shade: 0x22134a, edge: 0x9a5cc0, haze: 0x7a3690, fade: 0.65, pane: [2, 2, 2, 3], busy: 0.5, bright: 1, spread: 0.6 }); },
      () => { masts = mastField(720, 330, 0x2c1f56, 0x150d30, 0x8a78d0); }, () => { bust = makeBust('falcon', 0.94); },
    ],
    draw(f, { t, live }) {
      const calling = t > 1.7, tint = ink(calling ? CYAN : AMBER), shift = -t * 4, light = windows(entry, t), glint = wave(entry, t);
      sky.draw(f, live, t * 3);
      back.draw(f, -40 + shift * 0.5, 112, { light, wave: glint, waveInk: tint, time: live });
      masts.draw(f, -30 + shift * 1.4, 30, { wave: glint, waveInk: tint, time: live });
      calls(f, entry, t, live);
      drawRain(f, live, entry.rain * 1.2, { color: 0xc4b4f4 });
      const open = levelAt(entry.voice, t), power = levelAt(entry.lit, t);
      // Lit from behind by the call that arrives, then by the falcon's own.
      perform(f, { bust, lut: calling ? cool : warm, x: -8 + shift * 0.4, y: 22, flip: true, open: open ? clamp(open + Math.sin(live * 34) * 0.08) : 0, shut: t < 1 ? blink(t + 1.9) : 0, lift: open * 5, breath: Math.sin(live * 2.2) * 1.2, wind: 1 + open * 0.6, live, base: 1.8, rim: calling ? { x: 0.92, y: -0.2, power, wrap: 0 } : { x: -0.85, y: -0.4, power, wrap: 0.1 } });
      if (open > 0.1) drawMotes(f, 26, CYAN, (i) => { const p = (live * 0.9 + noise(i, 1)) % 1; return [286 + p * 160, 156 + (noise(i, 2) - 0.5) * 120 * p, (1 - p) * open * 0.9]; });
    },
  };
}

function canalMarkets(props: Props): Scene {
  const entry = at('canal-markets'), art = new Sculpt(340, 250), lut = palette({ tint: 0xc8b0e0, wash: 0.25, rim: AMBER });
  let sky: Sky, back: Plate, houses: Plate, front: Plate;
  return {
    steps: [
      () => { sky = new Sky({ bands: [[0, 0x0a0a26], [0.3, 0x1a1748], [0.6, 0x4a2c6a], [0.8, 0x8c4a70]], stars: 60, clouds: [0x17153e, 0x2a2258, 0x4a3272, 0x7a4a84], cover: 0.45, top: 0, bottom: 0.5, seed: 12 }); },
      () => { back = skyline({ w: 900, h: 170, seed: 33, low: 60, high: 150, narrow: 16, wide: 40, wall: 0x2c2454, shade: 0x1c173c, edge: 0x6a5494, haze: 0x5a3668, fade: 0.6, pane: [2, 2, 2, 3], busy: 0.5, bright: 0.8 }); },
      () => { houses = quay(1300, 190); },
      () => {
        front = new Plate(1900, 90);
        const post = ink(0x0a0716), lip = ink(0x3a2a4c);
        for (let x = 60; x < 1900; x += 330) { front.rect(x, 0, 11, 90, post); front.rect(x, 0, 2, 90, lip, 2); front.rect(x - 3, 8, 17, 5, post, 1); for (let i = 0; i < 9; i += 1) front.rect(x - 1, 20 + i * 2, 13, 1, i % 2 ? lip : post); }
        front.finish();
      },
    ],
    draw(f, { t, live, lean }) {
      const go = t * 150 + 14 * t * t, light = windows(entry, t), glint = wave(entry, t), style = { light, wave: glint, waveInk: ink(AMBER), time: live };
      sky.draw(f, live, go * 0.05);
      back.draw(f, -20 - go * 0.12, 64, { ...style, glow: 0.6 });
      houses.draw(f, -30 - go * 0.72, 48, style);
      // Evening haze over the houses lifts the swift off them.
      if (!lean) drawMist(f, mistField(props), PW, 60, 70, 262, go * 0.72 + live * 6, 0x3c2c66, 1.1);
      calls(f, entry, t, live);
      const bx = mix(210, 330, ease(t / 4)), by = 178 - 34 * Math.sin(t * 0.9) + Math.sin(live * 3) * 3, open = levelAt(entry.voice, t);
      drawFlyer(art.clear(), FLYERS.swift, 170, 125, 118, { beat: live * 1.9, yaw: -0.42 + Math.sin(t * 1.4) * 0.16, climb: 0.1 * Math.cos(t * 0.9), bank: 0.35 * Math.sin(t * 1.3 + 0.4), above: 0.34, time: live, open, effort: 0.35 + 0.65 * smooth(-0.6, 0.2, Math.sin(live * 2)) });
      const fly = () => art.draw(f, lut, bx - 170, by - 125, { base: 3.1, outline: ink(0x0e0a20), rim: { x: t > 1.7 ? 0.7 : -0.8, y: 0.4, power: levelAt(entry.lit, t), wrap: -0.15 } });
      fly();
      drawWater(f, 236, PH, live, 0x140f36, 0xffc890, go * 0.9);
      fly();
      // Rain rings on the canal.
      if (!lean) for (let i = 0; i < 22; i += 1) {
        const p = (live * 1.3 + noise(i, 5)) % 1, lap = Math.floor(live * 1.3 + noise(i, 5)), y = 244 + noise(i, lap % 53) * 76, x = noise(lap % 53, i + 9) * (PW + 100) - p * 60, r = p * 9;
        for (let a = 0; a < 14; a += 1) f.spark(x + Math.cos(a / 14 * TAU) * r, y + Math.sin(a / 14 * TAU) * r * 0.35, ink(0xb8a8f0), (1 - p) * 0.4);
      }
      front.draw(f, -20 - go * 1.7, 262, {});
      drawRain(f, live, entry.rain, { color: 0xb8a8f0, wind: 0.5 });
    },
  };
}

const crowBust = (props: Props) => props.get('crow', () => makeBust('crow', 0.98));
function crow(props: Props): Scene {
  const entry = at('crow'), lut = palette({ tint: 0x8890d0, wash: 0.45, rim: AMBER, iris: 0xffb020, fierce: true });
  let sky: Sky, back: Plate, bust: Bust;
  return {
    steps: [
      () => { sky = new Sky({ bands: [[0, 0x05060f], [0.4, 0x10132e], [0.75, 0x232450], [0.95, 0x3c3466]], clouds: [0x080a18, 0x10132c, 0x1a1e42, 0x2a2d5a, 0x424078], cover: 0.68, top: 0, bottom: 0.85, sun: [0.1, 0.4], seed: 17 }); },
      () => { back = skyline({ w: 700, h: 190, seed: 41, low: 30, high: 150, narrow: 14, wide: 44, wall: 0x191c40, shade: 0x0f1129, edge: 0x3a3e74, haze: 0x2c2a58, fade: 0.6, pane: [2, 3, 2, 3], busy: 0.5, bright: 1 }); },
      () => { bust = crowBust(props); }, () => { mistField(props); },
    ],
    draw(f, { t, live, lean, flash }) {
      const power = levelAt(entry.lit, t), light = windows(entry, t);
      sky.draw(f, live * 2, 0);
      // Far lightning, behind the clouds.
      const bolt = flash ? Math.max(0, 1 - Math.abs(t - 3.05) / 0.09, 0.6 - Math.abs(t - 3.25) / 0.1) : 0;
      if (bolt > 0) for (let i = 0; i < PW * 240; i += 1) if (B4[(i / PW & 3) << 2 | i % PW & 3] < bolt * (1 - (i / PW) / 260)) f.px[i] = blend(f.px[i], ink(0x9aa0e8), 0.4);
      back.draw(f, -40 - t * 3, 158, { light, wave: wave(entry, t), waveInk: ink(AMBER), time: live });
      if (!lean) drawMist(f, mistField(props), PW, 60, 200, 330, live * 14, 0x2c3060, 0.7);
      calls(f, entry, t, live);
      drawRain(f, live, 0.7, {});
      // The light finds the Crow, and the Crow lets it die.
      const scorn = smooth(1.7, 2.5, t);
      perform(f, { bust, lut, x: 300 - t * 2.5, y: 14, shut: Math.max(scorn * 0.36, clamp(1 - Math.abs(t - 0.75) / 0.09)), lift: -scorn * 4, breath: Math.sin(live * 1.6) * 1.4, wind: 1, live, base: 1.7, rim: { x: -0.93, y: -0.22, power: power * 1.05, wrap: 0.02 } });
      if (t > 1 && t < 3.4) f.halo(300 - t * 2.5 + 157, 14 + 114, ink(0xff9410), 34 * (1 - scorn * 0.6), 40);
      drawRain(f, live + 40, 0.35, {});
    },
  };
}

interface PanelCast { name: string; color: number; deep: number; x: number; y: number; s?: number; grade?: Partial<Grade> }
const HALO = 78;
/** Distance and ray number for every pixel round a panel's halo, worked out once. */
let fan: { far: Float32Array; ray: Uint8Array } | undefined;
const FAN_W = 240;
function fanMap() {
  if (fan) return fan;
  const far = new Float32Array(FAN_W * PH * 2), ray = new Uint8Array(FAN_W * PH * 2);
  for (let i = 0; i < far.length; i += 1) { const dx = i % FAN_W - FAN_W / 2, dy = (i / FAN_W | 0) - PH; far[i] = Math.hypot(dx, dy); ray[i] = (Math.atan2(dy, dx) / TAU + 0.5) * 252; }
  return fan = { far, ray };
}
/** One slanted panel: a colour field, a halo, turning rays, and a bird. */
function drawPanel(f: Frame, i: number, cast: PanelCast, light: number, since: number, live: number, drop: number) {
  const span = panelSpan(i), cx = i * PW / 4 + PW / 8, cy = 150 + drop, deep = ink(cast.deep), color = ink(cast.color), black = ink(0x04050d), { far, ray } = fanMap(), turn = live * 2 | 0;
  const grounds = Array.from({ length: 6 }, (_, k) => blend(black, deep, k / 5)), base = clamp(0.25 + light * 0.75) * 5;
  for (let y = Math.max(0, drop | 0); y < PH + Math.min(0, drop); y += 1) {
    const [from, to] = span(y - drop), row = (y - cy + PH) * FAN_W + FAN_W / 2 - cx;
    for (let x = from; x < to; x += 1) {
      const d = far[row + x], b = B4[(y & 3) << 2 | x & 3];
      let v = (1.02 - d / 210) * 0.5 * light;
      if (light > 0.3 && (ray[row + x] + turn) % 18 < 8) v += 0.15 * light * clamp(1.3 - d / 190);
      if (d > HALO + 0.8 && d < HALO + 3.2) v += 0.5 * light;
      f.px[y * PW + x] = blend(grounds[base + b | 0] ?? deep, color, (clamp(v) * 9 + b | 0) / 9);
    }
  }
  if (light > 0.5 && since < 1.6) {
    // The Leader's answer bursts out in rings of their own colour.
    for (const late of [0, 0.22, 0.44]) {
      const p = (since - late) / 1.1;
      if (p <= 0 || p >= 1) continue;
      const r = 20 + out(p) * 190, steps = Math.ceil(r * 5);
      for (let k = 0; k < steps; k += 1) { const a = k / steps * TAU, x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r), [from, to] = span(y); if (y >= 0 && y < PH && x >= from && x < to) f.spark(x, y, color, (1 - p) * 0.9); }
    }
  }
}

function gates(props: Props): Scene {
  const entry = at('four-gates');
  const cast: PanelCast[] = [
    { name: 'owl', color: 0x8a90b4, deep: 0x1a1d34, x: -42, y: 84, grade: { iris: 0xffc21c } },
    { name: 'hawk', color: 0xc23a2c, deep: 0x2c0c18, x: -4, y: 84, grade: { iris: 0xffa414 } },
    { name: 'stalker', color: 0x1f9a90, deep: 0x07252e, x: -8, y: 84, grade: { iris: 0xffe23c } },
    { name: 'crow', color: 0x6a52c0, deep: 0x120e2c, x: -8, y: 84, grade: { iris: 0xffb020 } },
  ];
  const birds: Bust[] = [], luts = cast.map((c) => palette({ tint: 0x7e86c4, wash: 0.5, rim: c.color, fierce: true, ...c.grade }));
  return {
    bare: true,
    steps: cast.map((c, i) => () => { birds[i] = props.get(`panel-${c.name}`, () => makeBust(c.name, 0.68)); }),
    draw(f, { t, live, flash }) {
      f.px.fill(ink(0x04050d));
      const hit = Math.min(...entry.panels!.map((start) => t >= start + 0.16 ? t - start - 0.16 : 9)), jolt = hit < 0.3 ? Math.round(Math.sin(hit * 90) * 5 * (1 - hit / 0.3)) : 0;
      cast.forEach((c, i) => {
        const { shown, light, since } = panelAt(entry, i, t);
        if (since < 0) return;
        // Down like a shutter, then the eyes come on.
        const drop = Math.round((clamp(since / 0.16) ** 2 - 1) * PH) + jolt, wake = smooth(0.2, 0.32, since), k = shown * light;
        drawPanel(f, i, c, k * 0.9, 9, live, drop);
        const x = i * PW / 4 + c.x, y = c.y + drop, side = i ? -0.8 : -0.5;
        perform(f, { bust: birds[i], lut: luts[i], x, y, shut: wake ? blink(live * 0.8, i) * 0.4 + (1 - wake) : 1, breath: Math.sin(live * 1.5 + i) * 1, wind: 0.7, live, base: 1 + k * 1.1, rim: { x: side, y: -0.55, power: 0.45 + k * 0.75, wrap: 0.12 }, span: (row) => panelSpan(i)(row - drop) });
        if (wake > 0.5) for (const [ex, ey] of birds[i].eyes) f.halo(x + ex, y + ey, ink(c.grade!.iris!), 26, 30);
        // Sparks where steel meets stone.
        if (since > 0.16 && since < 0.7) {
          const p = (since - 0.16) / 0.54;
          drawMotes(f, 34, 0xffd890, (n) => { const a = -Math.PI * noise(n, i), v = 60 + noise(n, i + 7) * 150; return [i * PW / 4 + 80 + Math.cos(a) * v * p + (noise(n, 4) - 0.5) * 120, 322 + Math.sin(a) * v * p + 190 * p * p, (1 - p) * 1.4, n % 5 ? 1 : 2]; });
          if (flash && since < 0.26) for (let row = 318; row < 326; row += 1) for (let px = panelSpan(i)(row)[0]; px < panelSpan(i)(row)[1]; px += 1) f.px[row * PW + px] = ink(0xfff2d0);
        }
      });
    },
  };
}

function answers(props: Props): Scene {
  const entry = at('four-answers');
  const cast: PanelCast[] = [
    { name: 'weaver', color: GOLD, deep: 0x6a4210, x: -4, y: 84 }, { name: 'heron', color: TEAL, deep: 0x0c4a52, x: -8, y: 84 },
    { name: 'shrike', color: ICE, deep: 0x3a4a72, x: -4, y: 84 }, { name: 'roller', color: LILAC, deep: 0x5c1f66, x: -4, y: 84 },
  ];
  const birds: Bust[] = [], dark = palette({ tint: 0x5a66b0, wash: 0.85, rim: 0x5a66b0 }), luts = cast.map((c) => palette({ tint: 0xffffff, wash: 0, rim: c.color }));
  return {
    bare: true,
    steps: cast.map((c, i) => () => { birds[i] = props.get(`panel-${c.name}`, () => makeBust(c.name, 0.68)); }),
    draw(f, { t, live, flash }) {
      f.px.fill(ink(0x04050d));
      cast.forEach((c, i) => {
        const { light, since } = panelAt(entry, i, t), on = since >= 0, k = on ? light : 0;
        drawPanel(f, i, c, on ? k : 0.1, since, live, 0);
        const voice = on ? (since < 0.1 ? since / 0.1 : since < 0.95 ? 0.85 + Math.sin(live * 36) * 0.15 : clamp(1.25 - since)) : 0;
        perform(f, { bust: birds[i], lut: on ? luts[i] : dark, x: i * PW / 4 + c.x, y: c.y, open: clamp(voice), shut: on ? (since > 1.2 ? blink(live, i) : 0) : 0.7, lift: clamp(voice) * 4, breath: Math.sin(live * 2 + i * 2) * 1.1, wind: on ? 0.7 + voice : 0.3, live, base: on ? 2.5 : 0.9, rim: { x: 0.6, y: -0.6, power: on ? 0.55 + 0.5 * Math.exp(-since * 2) : 0.35, wrap: on ? 0.1 : 0.5 }, span: panelSpan(i) });
        if (on && since < 1.4) drawMotes(f, 26, c.color, (n) => { const p = (since * 0.8 + noise(n, i) * 0.5) % 1, a = noise(n, i + 3) * TAU, r = 30 + p * 150, x = i * PW / 4 + 80 + Math.cos(a) * r, y = 150 + Math.sin(a) * r, [from, to] = panelSpan(i)(y | 0); return [x, y, x > from && x < to ? (1 - p) * 0.9 : 0, n % 4 ? 1 : 2]; });
        if (flash && on && since < 0.08) for (let y = 0; y < PH; y += 1) { const [from, to] = panelSpan(i)(y); for (let x = from; x < to; x += 1) f.px[y * PW + x] = blend(f.px[y * PW + x], 0xffffffff, 0.35); }
      });
    },
  };
}

function waiting(props: Props): Scene {
  const entry = at('waiting'), lut = palette({ tint: 0x8a9ae0, wash: 0.5, rim: 0x9ab0ff });
  let sky: Sky, far: Plate, mid: Plate, ledge: Plate, bird: Sculpt;
  return {
    steps: [
      () => { sky = new Sky({ bands: [[0, 0x070b20], [0.35, 0x121a40], [0.65, 0x26305e], [0.85, 0x46487a]], clouds: [0x0c1230, 0x161f46, 0x222d5c, 0x344074, 0x4c568c], cover: 0.72, top: 0, bottom: 0.7, sun: [0.8, 0.1], seed: 27 }); },
      () => { far = cityFar(props); }, () => { mid = cityMid(props); },
      () => { ledge = parapet(430, 130, 0x2c3458, 0x141930, 0x8a9ad4); }, () => { bird = perchedSparrow(); mistField(props); },
    ],
    draw(f, { t, live, lean }) {
      const pan = t * 4, light = windows(entry, t);
      sky.draw(f, live * 1.6, 0);
      far.draw(f, -70 - pan * 0.3, 124, { light, glow: 0.9, time: live });
      if (!lean) drawMist(f, mistField(props), PW, 60, 200, 290, live * 12, 0x4a5490, 0.6);
      mid.draw(f, -30 - pan * 0.7, 112, { light, glow: 1.1, time: live });
      if (!lean) drawMist(f, mistField(props), PW, 60, 262, 350, live * 22 + 300, 0x232c5c, 0.8);
      drawRain(f, live, entry.rain * 0.7, {});
      // One lamp holds on after the rest, falters, and goes too.
      if (t < 3.25 || t > 3.4 && t < 3.8) {
        const wx = Math.round(131 - pan * 0.7), k = smooth(0, 0.3, t) * (t > 3.4 ? 0.55 : 1);
        for (let i = 0; i < 12; i += 1) { const o = (247 + (i / 3 | 0)) * PW + wx + i % 3; f.px[o] = blend(f.px[o], ink(0xffd070), k); }
        f.halo(wx + 1, 249, ink(0xffa030), 100 * k, 48);
      }
      // The city's glow stays behind the wall.
      f.bloom(lean ? 0 : 1);
      const lx = 262 - pan * 1.6, top = 262, bx = 388 - pan * 1.6, by = top - 118;
      ledge.draw(f, lx, top - 34, {});
      // The scarf is the only warm thing left, and the wind has hold of it.
      const tail = new Sculpt(120, 90);
      for (const k of [1, 0]) {
        const line: number[] = [];
        for (let i = 0; i <= 7; i += 1) line.push(8 + i * (9 - k * 2), 30 + i * (2.4 + k * 3) + Math.sin(live * 6.5 - i * 0.8 + k) * (0.6 + i * 0.9));
        tail.strip(line, 9 - k * 2, 'scarf', k ? -1 : 0.2, (along) => Math.sin(along * 0.4 - live * 6.5) * 0.7, 0.7);
      }
      tail.draw(f, lut, bx + 72, by + 26, { base: 2.8, outline: ink(0x090c22) });
      const settle = Math.sin(live * 2.4) > 0.7 ? 1 : 0;
      bird.draw(f, lut, bx, by + settle, { base: 2.4, key: [-0.5, -0.6], outline: ink(0x090c22), rim: { x: -0.8, y: -0.4, power: 0.35 * lightAt(entry, t, 200, 200) + 0.16, wrap: 0.25 } });
      if (blink(live, 6) > 0.4) f.rect(bx + 39, by + settle + 24, 5, 4, lut[8 << 6 | 3]);
      drawRain(f, live + 30, entry.rain * 0.45, { floor: (x) => x > lx ? top : PH });
    },
  };
}

const heroBust = (props: Props) => props.get('sparrow', () => makeBust('sparrow', 0.98));
const spots = (seed: number, warm: number) => Array.from({ length: 58 }, (_, i) => [noise(i, seed) * PW, 150 + noise(i, seed + 1) ** 0.7 * 170, 6 + noise(i, seed + 2) ** 2 * 22, ink(noise(i, seed + 3) < warm ? [0xffb860, 0xffd89a, 0xff8a5a][i % 3] : [0x5a78e0, 0x7a5ad0, 0x4ab0d8, 0xd070c0][i % 4]), noise(i, seed + 4)] as const);

/** Just in front of the sparrow's open beak. */
const VOICE = [SHOTS.find((entry) => entry.id === 'first-call')!.rings[0][1], SHOTS.find((entry) => entry.id === 'first-call')!.rings[0][2]] as const;
/** The two close-ups share everything but the light. */
function closeUp(props: Props, id: 'breath' | 'first-call'): Scene {
  const entry = at(id), calling = id === 'first-call', lut = calling ? palette({ tint: 0xc8a8c8, wash: 0.32, rim: AMBER, iris: 0xa8541c }) : palette({ tint: 0x8e9ce4, wash: 0.42, rim: 0x9ab4ff, iris: 0xa8541c });
  const lights = spots(60, 0.45), warmth = new Float32Array(PW * PH);
  let sky: Sky, bust: Bust;
  return {
    steps: [() => { sky = props.get('blur', () => new Sky({ bands: [[0, 0x080d28], [0.4, 0x141d4a], [0.7, 0x232a62], [1, 0x1a1c44]], clouds: [0x0e1536, 0x172050, 0x232c66, 0x35397a], cover: 0.6, top: 0, bottom: 0.6, seed: 35 })); }, () => { bust = heroBust(props); }, () => { if (calling) for (let i = 0; i < warmth.length; i += 1) warmth[i] = Math.max(0, 1 - Math.hypot(i % PW - VOICE[0], ((i / PW | 0) - VOICE[1]) * 1.15) / 400) ** 1.3; }],
    draw(f, { t, live, lean, flash }) {
      const heat = calling ? levelAt(entry.lit, t) : 0, open = levelAt(entry.voice, t), drift = Math.sin(live * 0.12), x = calling ? 288 : 294 + drift * 6, y = 18;
      sky.draw(f, live, 0);
      if (heat) {
        // The bird's own light warms the night, brightest at the beak.
        const ember = ink(0x6a2030), hot = ink(0xc04c1c), gold = ink(0xf09838);
        for (let i = 30 * PW; i < 330 * PW; i += 1) {
          const step = heat * warmth[i] * 9 + B4[(i / PW & 3) << 2 | i % PW & 3] | 0;
          if (step) f.px[i] = blend(f.px[i], step > 6 ? gold : step > 3 ? hot : ember, Math.min(0.88, 0.34 + step * 0.07));
        }
      }
      drawBokeh(f, lights, live, heat, 0xffc070, drift * 16);
      if (calling) calls(f, entry, t, live);
      drawRain(f, live, entry.rain, { color: heat ? 0xffd8a8 : 0xa9c4f4 });
      if (calling && flash && t < 0.14) for (let i = 0; i < f.px.length; i += 1) f.px[i] = blend(f.px[i], ink(0xffe0a0), 0.4 * (1 - t / 0.14));
      // Before the call: a breath in, eyes on the dark.
      const draw = calling ? 0 : smooth(0.9, 1.5, t), shut = calling ? (t > 2.3 ? blink(t - 0.4, 2) : 0) : blink(live + 0.6, 2);
      perform(f, { bust, lut, x, y, open: calling ? clamp(open + (open > 0.4 ? Math.sin(live * 38) * 0.09 : 0)) : draw * 0.12, shut, lift: open * 7 + draw * 2, breath: Math.sin(live * 2) * 1.6 - draw * 2, wind: 0.8 + open * 1.4, live, base: calling ? 2.2 : 2.1, rim: calling ? { x: -0.94, y: 0.05, power: 0.25 + heat * 0.8, wrap: -0.05 } : { x: -0.7, y: -0.6, power: 0.4, wrap: 0.3 } });
      if (!calling && !lean) {
        // Breath hangs in the cold.
        const p = (live * 0.45 + 0.8) % 1;
        drawBreath(f, mistField(props), PW, x + 12, y + 156, p, 0xb8caff, 0.8);
      }
      if (calling) {
        f.halo(...VOICE, ink(0xffb048), heat * 1000, 170);
        drawMotes(f, lean ? 30 : 80, 0xffd890, (i) => { const p = (t * (0.5 + noise(i, 1) * 0.6) + noise(i, 2) * 0.35), a = Math.PI + (noise(i, 3) - 0.5) * 2.3, r = 14 + out(p) * 280; return [VOICE[0] + Math.cos(a) * r, VOICE[1] + Math.sin(a) * r * 0.8 + p * p * 20, p < 1 ? (1 - p) * 1.1 : 0, i % 6 ? 1 : 2]; });
      }
    },
  };
}

function blocks(props: Props, id: 'silence' | 'five-lights'): Scene {
  const entry = at(id), answered = id === 'five-lights', lut = palette({ tint: 0x6a70b8, wash: 0.6, rim: 0xc0a8ff, iris: 0xffb020, fierce: true });
  let city: ReturnType<typeof district>, bust: Bust;
  return {
    steps: [() => { city = props.get('district', () => district(760, 480, 4, { wall: 0x26356e, shade: 0x172048, top: 0x3a4a86, street: 0x0b1028, busy: 0.62 })); }, () => { mistField(props); if (answered) bust = crowBust(props); }],
    draw(f, { t, live, lean }) {
      const dx = answered ? -t * 5 : 14 - t * 5, dy = answered ? 6 - t * 3 : 24 * (1 - ease(t / 3)), ox = -60 + dx, oy = -52 + dy, light = windows(entry, t, dx, dy);
      const nearest = (x: number, y: number) => {
        let best = 0, color = 0;
        for (const ring of entry.rings) { const state = t - ring[0]; if (state <= 0) continue; const k = 1 / (30 + Math.hypot(x - dx - ring[1], (y - dy - ring[2]) / ring[4])); if (k > best) { best = k; color = ring[3]; } }
        return color;
      };
      city.plate.draw(f, ox, oy, { light, glow: 2.2, time: live, wave: wave(entry, t, dx, dy), waveInk: ink(answered ? 0xe8dcff : AMBER), tint: answered ? (x, y, own) => blend(own, vivid(nearest(x, y) || AMBER), 0.86) : undefined });
      // Traffic: white one way, red the other.
      for (const car of city.cars) {
        const p = ((live * 0.55 + car.at) % 1 - 0.5) * (car.away ? -1 : 1) * 46, x = car.x + p * 0.5 + ox, y = car.y + p * 0.25 * car.slope + oy, i = (y | 0) * PW + (x | 0);
        if (x < 0 || y < 0 || x >= PW || y >= PH) continue;
        const c = ink(car.away ? 0xff5648 : 0xfff0c8);
        f.dot(x, y, c); f.dot(x + (car.away ? 1 : -1), y, blend(f.px[i], c, 0.4)); f.shine(x, y, c, 1.6);
      }
      for (const [start, x, y, color] of entry.rings) {
        const since = t - start;
        if (since <= 0) continue;
        const beat = answered ? 1 + 0.15 * Math.sin(live * 5 + x) : Math.max(0.35, Math.exp(-since * 0.5)), px = Math.round(x + dx), py = Math.round(y + dy);
        f.rect(px - 1, py - 1, 3, 3, ink(color)); f.dot(px, py, 0xffffffff); f.halo(px, py, vivid(color), (answered ? 480 : 300) * beat * Math.min(1, since * 5), answered ? 92 : 56);
        for (let k = 2; k < 7; k += 1) for (const [a, b] of [[k, 0], [-k, 0], [0, k], [0, -k]]) f.spark(px + a, py + b, ink(color), (1 - k / 7) * 0.8 * beat);
      }
      calls(f, entry, t, live, dx, dy);
      if (!lean) drawMist(f, mistField(props), PW, 60, 30, 170, live * 10, 0x2a3570, 0.55);
      drawRain(f, live, entry.rain, {});
      if (!answered) return;
      // The city's light stays behind the Crow.
      f.bloom(lean ? 0 : 1);
      // Someone else has seen it too.
      const enter = out((t - 0.9) / 1.6);
      if (enter > 0) {
        const x = mix(PW, 372, enter), y = 26, wake = smooth(1.9, 2.2, t);
        perform(f, { bust, lut, x, y, shut: 1 - wake * (1 - blink(live, 9) * 0.5), breath: Math.sin(live * 1.6) * 1.4, wind: 0.8, live, base: 0.8, rim: { x: -0.92, y: 0.12, power: levelAt(entry.lit, t) * 1.3, wrap: 0.2 } });
        if (wake > 0.5) f.halo(x + 157, y + 114, ink(0xff8a10), 44, 36);
      }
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

function leap(): Scene {
  const entry = at('leap'), art = new Sculpt(400, 330), small = new Sculpt(230, 190), lut = palette({ tint: 0xffe0c8, wash: 0.25, rim: 0xffd27a, iris: 0xa8541c }), distant = palette({ tint: 0xffc8a8, wash: 0.4, rim: 0xffd27a });
  const rays = new Uint16Array(PW * PH), sunX = 168, sunY = 214;
  let sky: Sky, far: Plate, mid: Plate, near: Plate, ledge: Plate;
  return {
    bare: true,
    steps: [
      () => { sky = new Sky({ bands: [[0, 0x40508e], [0.2, 0x7c6aa0], [0.4, 0xd07c92], [0.56, 0xf49a78], [0.7, 0xffc47e], [0.86, 0xffe6a4]], clouds: [0x8a5a90, 0xb86a92, 0xe48484, 0xffa878, 0xffcf8c, 0xfff2c4], cover: 0.54, top: 0, bottom: 0.66, sun: [sunX / PW, sunY / PH], seed: 44, moon: [sunX, sunY, 30, 0xfffbe0, true] }); },
      () => { for (let y = 0; y < PH; y += 1) for (let x = 0; x < PW; x += 1) { const dx = x - sunX, dy = y - sunY, far2 = Math.hypot(dx, dy); const strength = 0.3 * (1 - far2 / 400) * (0.5 + 0.5 * Math.abs(Math.sin(Math.atan2(dy, dx) * 9))); const level = strength * 14 + B4[(y & 3) << 2 | x & 3] | 0; if (far2 > 34 && level > 0) rays[y * PW + x] = ((Math.atan2(dy, dx) / TAU + 0.5) * 48 | 0) % 48 | level << 8; } },
      () => { far = skyline({ w: 860, h: 200, seed: 5, low: 30, high: 120, narrow: 8, wide: 26, wall: 0xe39a80, shade: 0xc87e7c, edge: 0xffe0a0, haze: 0xffc890, fade: 0.8, pane: [1, 1, 2, 2], busy: 0.3, bright: 0.3 }); },
      () => { mid = skyline({ w: 1000, h: 230, seed: 9, low: 50, high: 165, narrow: 20, wide: 50, wall: 0xa8627a, shade: 0x7e4868, edge: 0xffc084, haze: 0xe89a80, fade: 0.7, pane: [2, 3, 2, 3], busy: 0.3, bright: 0.5 }); },
      () => { near = skyline({ w: 1300, h: 210, seed: 21, low: 60, high: 130, narrow: 50, wide: 120, wall: 0x5c3a5c, shade: 0x3e2848, edge: 0xffa866, haze: 0x7a4862, fade: 0.5, pane: [5, 7, 5, 7], busy: 0.3, bright: 0.5, detail: true }); },
      () => { ledge = parapet(430, 200, 0x7a4e5e, 0x4a2e48, 0xffcf90); },
    ],
    draw(f, { t, live, lean }) {
      const push = Math.max(0, t - 0.42), go = push * 120 + push * push * 26, light: LightAt = (_x, _y, late) => late > 0.55 ? 1 : 0;
      sky.draw(f, live, -go * 0.04);
      if (!lean) for (let i = 0; i < PW * 290; i += 1) {
        const r = rays[i];
        if (r) f.px[i] = blend(f.px[i], ink(0xfff0b0), (r >> 8) * (0.065 + 0.03 * Math.sin((r & 255) * 0.785 + live * 0.9)));
      }
      const rise = push * 9;
      far.draw(f, -120 + go * 0.1, 152 + rise * 0.6, { light, glow: 0.3 });
      mid.draw(f, -230 + go * 0.28, 156 + rise * 1.6, { light, glow: 0.4 });
      near.draw(f, -420 + go * 0.62, 214 + rise * 4, { light, glow: 0.4 });
      f.halo(sunX, sunY, ink(0xffb850), 1100, 150);
      f.bloom(lean ? 0 : 1);
      // The others were only ever waiting to be asked.
      const crew = [['heron', 1.15, 172, -58, 62], ['shrike', 0.95, 142, 2, 58], ['roller', 1.25, 216, 40, 56], ['weaver', 1.1, 116, 86, 60]] as const;
      const bx = 446 - 196 * ease(push / 2.3) - Math.max(0, push - 1.9) * 30, by = 214 - 70 * out(push / 1.5) + Math.sin(live * 2.6) * 3;
      for (const [name, start, dx, dy, size] of crew) {
        const p = out((t - start) / 1.5);
        if (p <= 0) continue;
        drawFlyer(small.clear(), FLYERS[name], 115, 95, size, { beat: live * 2 + dx * 0.01, yaw: Math.PI + 0.42, climb: 0.12, bank: -0.12, above: 0.05, time: live + dx, effort: 0.9 });
        small.draw(f, distant, bx + dx + (1 - p) * 330 - 115, by + dy + (1 - p) * 110 - 95, { base: 2.6, outline: ink(0x5a3050), rim: { x: -0.95, y: 0.1, power: 0.8, wrap: 0.05 } });
      }
      ledge.draw(f, 372 + go * 1.5, 258 + push * 46, {});
      const crouch = smooth(0, 0.3, t) * (1 - smooth(0.36, 0.5, t)), first = clamp(push / 0.5);
      drawFlyer(art.clear(), FLYERS.sparrow, 200, 165, mix(112, 136, ease(push / 2.4)), { beat: t < 0.42 ? 0.94 + t * 0.12 : 0.99 + push * mix(3.1, 2.3, first), yaw: Math.PI + 0.5 - push * 0.06, climb: 0.42 * (1 - crouch * 0.6) - 0.2 * smooth(0.6, 2.2, push), bank: -0.16 * smooth(0.3, 1.6, push), above: 0.12 - push * 0.08, time: live, effort: smooth(0, 0.3, t), reach: 1 - smooth(0.1, 0.7, push), open: 0.5 * smooth(1.1, 1.3, push) });
      art.draw(f, lut, bx - 200, by - 165 + crouch * 7, { base: 2.7, outline: ink(0x4a2238), rim: { x: -0.95, y: 0.12, power: levelAt(entry.lit, t), wrap: -0.02 } });
      looseFeathers(f, t - 0.25);
    },
  };
}

/** One maker per shot; the title is drawn by the menu's own picture. */
export const SCENES: Record<string, (props: Props) => Scene> = {
  'high-roost': highRoost, 'signal-spires': signalSpires, 'canal-markets': canalMarkets, crow, 'four-gates': gates, waiting,
  breath: (props) => closeUp(props, 'breath'), 'first-call': (props) => closeUp(props, 'first-call'),
  silence: (props) => blocks(props, 'silence'), 'four-answers': answers, 'five-lights': (props) => blocks(props, 'five-lights'), raid, clash, leap,
};

