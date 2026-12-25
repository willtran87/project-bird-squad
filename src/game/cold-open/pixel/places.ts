import { blend, ink, mix, noise, PH, PW, randomFrom } from './frame';
import { lampInk, Plate } from './city';
import { Sculpt, curve, inside, matId } from './sculpt';

/** The High Roost: a stepped tower with a nest of girders and one great lamp. */
export function roostTower(wall: number, shade: number, edge: number) {
  const plate = new Plate(120, 280), rnd = randomFrom(77), [body, dark, lit] = [wall, shade, edge].map(ink), cx = 60;
  const tier = (half: number, top: number, bottom: number) => {
    plate.rect(cx - half, top, half * 2, bottom - top, body); plate.rect(cx + half * 0.45, top, half * 0.55 + 1, bottom - top, dark);
    plate.rect(cx - half, top, half * 2, 1, lit, 1); plate.rect(cx - half, top, 1, bottom - top, lit, 2); plate.rect(cx + half, top, 1, bottom - top, dark, 3);
    for (let x = -half + 4; x < half - 3; x += 5) for (let y = top + 6; y < bottom - 4; y += 6) {
      plate.rect(cx + x, y, 2, 4, blend(dark, body, 0.2));
      if (rnd() < 0.62) plate.panes.push({ x: cx + x, y, w: 2, h: 4, color: lampInk(0.2 + rnd() * 0.8), dark: blend(dark, body, 0.2), late: rnd(), bright: 1 });
    }
    // Stone birds lean out from every ledge.
    for (const side of [-1, 1]) for (let i = 0; i < 5; i += 1) plate.rect(cx + side * (half + i) - (side < 0 ? 1 : 0), top - 4 + i, 1, 5 - i, i ? body : lit, side < 0 ? 2 : 3);
  };
  tier(34, 190, 280); tier(27, 130, 191); tier(19, 82, 131); tier(11, 46, 83);
  // The nest: bent girders, wider than the tower that holds it.
  for (let i = 0; i < 34; i += 1) {
    const a = noise(i, 1) * 2 - 1, y = 44 - noise(i, 2) * 14, x = cx + a * 17;
    plate.line(x - 9 + noise(i, 3) * 4, y + 3 - Math.abs(a) * 7, x + 9, y - 1 - Math.abs(a) * 6 + noise(i, 4) * 4, i % 3 ? body : i % 2 ? dark : lit, i % 3 ? 0 : 1);
  }
  plate.rect(cx - 1, 8, 2, 24, dark);
  for (let y = 0; y < 9; y += 1) for (let x = 0; x < 9; x += 1) if (Math.hypot(x - 4, y - 4) < 4.4) plate.dot(cx - 4 + x, 21 + y, Math.hypot(x - 3, y - 3) < 2 ? 0xffffffff : ink(0xffdc8a));
  return plate.cull().finish();
}

/** Signal masts: steel lattice, dishes, platforms and red lamps. */
export function mastField(w: number, h: number, steel: number, shade: number, edge: number) {
  const plate = new Plate(w, h), [body, dark, lit] = [steel, shade, edge].map(ink);
  const mast = (cx: number, top: number, foot: number, seed: number) => {
    const half = (y: number) => 3 + (y - top) / (h - top) * foot;
    for (let y = top; y < h;) {
      const a = half(y), step = Math.max(9, a * 1.5), b = half(y + step);
      plate.line(cx - a, y, cx + b, y + step, dark); plate.line(cx + a, y, cx - b, y + step, dark);
      plate.rect(cx - b, y + step, b * 2, 1, body, 1);
      for (let k = 0; k < step; k += 1) { const e = half(y + k); plate.rect(cx - e - 1, y + k, 2, 1, k % 7 ? body : lit, 2); plate.rect(cx + e, y + k, 2, 1, dark, 3); }
      y += step | 0;
    }
    plate.rect(cx, top - 26, 1, 26, lit, 2);
    for (const [at, size] of [[0.12, 8], [0.34, 12], [0.58, 9]]) {
      const y = top + (h - top) * at | 0, side = noise(seed, at) < 0.5 ? -1 : 1, x = cx + side * (half(y) + size * 0.7);
      for (let dy = -size; dy <= size; dy += 1) { const r = Math.sqrt(size * size - dy * dy) * 0.55; plate.rect(x - r, y + dy, r * 2, 1, dy < -size * 0.3 ? lit : dy < size * 0.3 ? body : dark, side < 0 ? 2 : 3); }
      plate.line(x, y, x + side * size * 0.9, y - 2, lit);
      plate.rect(cx - half(y) - 4, y + size, half(y) * 2 + 8, 2, body, 1);
    }
    for (const at of [-26, h * 0.16, h * 0.36]) plate.lamps.push({ x: cx, y: top + at | 0, color: ink(0xff4358), every: 1.5 + noise(seed, at) });
  };
  mast(w * 0.1, 60, 34, 1); mast(w * 0.63, 34, 58, 2); mast(w * 0.88, 92, 40, 3); mast(w * 0.42, 130, 26, 4);
  return plate.finish();
}

/** Canal Markets: old brick houses over a quay of awnings, crates and lanterns. */
export function quay(w: number, h: number) {
  const plate = new Plate(w, h), rnd = randomFrom(31), dark = ink(0x120d1e), stone = ink(0x2a2440), ledge = ink(0x57466e);
  const walls = [0x4a2834, 0x3b2a48, 0x54323a, 0x2f2c4c, 0x5a3a36].map(ink), cloth = [[0xb8402e, 0xe8d2a8], [0x1f6e74, 0xd8e4cc], [0x7a3c86, 0xf0c0d8], [0xc4812a, 0xf4e2b0]].map((pair) => pair.map(ink));
  for (let x = -10; x < w;) {
    const wide = 58 + rnd() * 58 | 0, top = 8 + rnd() * 62 | 0, wall = walls[rnd() * walls.length | 0], shade = blend(wall, dark, 0.55), lit = blend(wall, 0xffd8b8e8, 0.35), gable = rnd() < 0.55;
    plate.rect(x, top, wide, h - top, wall);
    for (let y = top; y < h; y += 3) for (let bx = x + (y % 6 ? 0 : 3); bx < x + wide; bx += 6) if (rnd() < 0.5) plate.rect(bx, y, 5, 1, blend(wall, dark, 0.12 + rnd() * 0.2));
    plate.rect(x + wide - 7, top, 7, h - top, shade); plate.rect(x, top, 1, h - top, lit, 2);
    if (gable) for (let i = 0; i < wide / 2 + 3; i += 1) { plate.rect(x - 3 + i, top - i * 0.62, wide + 6 - i * 2, 1, i % 4 ? blend(shade, wall, 0.3) : shade); plate.dot(x - 3 + i, top - i * 0.62, lit, 1); plate.dot(x + wide + 2 - i, top - i * 0.62, lit, 1); }
    else { plate.rect(x - 2, top - 3, wide + 4, 4, shade); plate.rect(x - 2, top - 4, wide + 4, 1, lit, 1); if (rnd() < 0.6) { plate.rect(x + 9, top - 15, 8, 12, shade); plate.rect(x + 8, top - 16, 10, 2, lit, 1); } }
    for (let y = top + 13; y < h - 66; y += 26) for (let px = x + 9; px + 11 < x + wide - 9; px += 20) {
      const glass = blend(dark, wall, 0.18);
      plate.rect(px - 1, y - 2, 13, 18, shade); plate.rect(px, y - 1, 11, 16, glass); plate.rect(px - 2, y + 16, 15, 1, lit, 1);
      const color = lampInk(rnd(), 0.2), on = rnd() < 0.75, late = rnd();
      // Four panes, so the frame stays dark between them.
      if (on) for (const [dx, dy] of [[0, 0], [6, 0], [0, 7], [6, 7]]) plate.panes.push({ x: px + dx, y: y + dy, w: 5, h: 6, color, dark: glass, late, bright: 0.55 });
    }
    // A market stall under a striped awning.
    const sx = x + 5, sw = wide - 12, sy = h - 46, [a, b] = cloth[rnd() * cloth.length | 0];
    plate.rect(sx, sy + 8, sw, 38, blend(dark, wall, 0.25));
    for (let i = 0; i < 12; i += 1) for (let k = 0; k < sw + i; k += 1) plate.dot(sx - i / 2 + k, sy + i, blend((k / 6 | 0) & 1 ? a : b, dark, 0.42 - i * 0.02), i === 0 ? 1 : 0);
    for (let k = 0; k < sw + 11; k += 1) if (k % 6 < 5) plate.rect(sx - 6 + k, sy + 12, 1, 2, blend((k / 6 | 0) & 1 ? a : b, dark, 0.6));
    for (let k = sx + 3; k < sx + sw - 10; k += 11 + rnd() * 5 | 0) {
      const tall = 7 + rnd() * 7 | 0, crate = blend(ink(0x7a5236), dark, rnd() * 0.4);
      plate.rect(k, h - 8 - tall, 10, tall, crate); plate.rect(k, h - 8 - tall, 10, 1, blend(crate, 0xffffffff, 0.25), 1); plate.rect(k, h - 5 - tall, 10, 1, dark);
      for (let i = 0; i < 4; i += 1) plate.rect(k + 1 + i * 2, h - 10 - tall, 2, 2, ink([0xe0583a, 0xe8b23c, 0x6cae58, 0xd070a0][(i + k) & 3]), 1);
    }
    plate.panes.push({ x: sx + sw / 2 - 2 | 0, y: sy + 15, w: 4, h: 5, color: ink(0xffd27a), dark: ink(0x3a2a30), late: rnd() * 0.5, bright: 3 });
    plate.rect(sx + sw / 2 - 2, sy + 15, 4, 5, ink(0x3a2a30));
    x += wide + (rnd() < 0.25 ? 12 : 0);
  }
  // Paper lanterns sag between the houses.
  for (let x = 10, k = 0; x < w - 120; k += 1) {
    const span = 90 + noise(k, 5) * 60, y0 = 62 + noise(k, 6) * 46, y1 = 62 + noise(k + 1, 6) * 46, sag = 14 + noise(k, 7) * 12;
    for (let i = 0; i <= span; i += 1) {
      const t = i / span, y = mix(y0, y1, t) + Math.sin(t * Math.PI) * sag;
      plate.dot(x + i, y, dark);
      if (i % 15 === 8) {
        const color = ink([0xffb84a, 0xff7a58, 0xffd98a, 0xf08ad0, 0x7fe2e0][(k + (i / 15 | 0)) % 5]), dull = blend(color, dark, 0.72), lx = x + i - 2 | 0, ly = (y | 0) + 2;
        plate.dot(x + i, y + 1, dark); plate.rect(lx, ly, 5, 6, dull); plate.rect(lx + 1, ly - 1, 3, 1, dark); plate.rect(lx + 1, ly + 6, 3, 1, dark);
        plate.panes.push({ x: lx, y: ly, w: 5, h: 6, color, dark: dull, late: noise(k, i) * 0.35, bright: 2.2 });
      }
    }
    x += span;
  }
  plate.rect(0, h - 8, w, 8, stone); plate.rect(0, h - 8, w, 1, ledge, 1);
  for (let x = 0; x < w; x += 14) { plate.rect(x, h - 7, 1, 7, dark); if (x % 42 === 0) { plate.rect(x + 3, h - 14, 3, 7, ledge, 2); plate.rect(x + 2, h - 15, 5, 2, ledge, 1); } }
  // Moored boats.
  for (let x = 120; x < w; x += 290) {
    const hull = ink(0x3a2238), rail = ink(0x9a5a4a);
    for (let i = 0; i < 9; i += 1) plate.rect(x + i, h - 9 + i, 92 - i * 2, 1, i === 1 ? rail : hull, i ? 0 : 1);
    plate.rect(x + 26, h - 26, 38, 17, ink(0x46304a)); plate.rect(x + 23, h - 28, 44, 2, rail, 1);
    for (const px of [31, 43, 55]) { plate.rect(x + px, h - 22, 7, 7, ink(0x1a1220)); plate.panes.push({ x: x + px, y: h - 22, w: 7, h: 7, color: ink(0xffc46a), dark: ink(0x1a1220), late: 0.2, bright: 1 }); }
    plate.rect(x + 80, h - 34, 1, 26, dark);
  }
  return plate.cull().finish();
}

/** The parapet the sparrow waits on: wet stone, weeds and an old vent. */
export function parapet(w: number, h: number, stone: number, shade: number, edge: number) {
  const plate = new Plate(w, h), [body, dark, lit] = [stone, shade, edge].map(ink), rnd = randomFrom(5), top = 34;
  plate.rect(0, top, w, h - top, body);
  for (let y = top + 13, row = 0; y < h; y += 11, row += 1) for (let x = (row & 1) * -14; x < w; x += 28) {
    const brick = blend(body, dark, 0.2 + rnd() * 0.4);
    plate.rect(x + 1, y + 1, 26, 9, brick); plate.rect(x + 1, y + 1, 26, 1, blend(brick, lit, 0.3)); plate.rect(x, y, 1, 11, dark); plate.rect(x, y, 28, 1, dark);
    for (let i = 0; i < 5; i += 1) plate.dot(x + 2 + rnd() * 24, y + 2 + rnd() * 7, blend(brick, dark, 0.5));
  }
  plate.rect(0, top, w, 11, blend(body, lit, 0.22)); plate.rect(0, top + 10, w, 3, dark);
  for (let x = 0; x < w; x += 1) { plate.dot(x, top, lit, 1); if (noise(x >> 3, 9) > 0.62) plate.dot(x, top + 1, blend(lit, 0xffffffff, 0.3), 1); }
  for (let x = 22; x < w; x += 58) plate.rect(x, top + 1, 1, 9, dark);
  plate.rect(0, top, 1, h, lit, 2);
  // Weeds that found a crack.
  for (const at of [w * 0.1, w * 0.64, w * 0.9]) for (let i = 0; i < 9; i += 1) {
    const lean = (i - 4) * 1.9 + noise(i, at) * 3, tall = 9 + noise(at, i) * 13;
    for (let k = 0; k < tall; k += 1) plate.dot(at + i + lean * (k / tall) ** 2 * 1.6, top - k, blend(ink(0x1d3a3c), ink(0x4f8a6a), k / tall * 0.7), k > tall - 3 ? 1 : 0);
  }
  return plate.finish();
}

/** The sparrow from behind, small on the parapet. The scarf's tails are drawn live. */
export function perchedSparrow() {
  const art = new Sculpt(120, 130), quill = matId('umber'), rust = matId('chestnut'), pale = matId('cream');
  // The round back, with the belly showing on the near side.
  art.blob([33, 58, 44, 44, 64, 42, 82, 54, 90, 76, 88, 98, 72, 108, 50, 106, 35, 94, 29, 76], 'cream', { round: 30 });
  art.feather({ mat: (x, y) => x < 46 - (y - 60) * 0.1 || y > 100 ? 'cream' : 'chestnut', flow: [[50, 44, 60, 70, 80, 106], [36, 50, 35, 80, 46, 108]], size: () => [8, 4], from: [48, 40] });
  // The folded wing: long quills first, then rows of edged coverts over them.
  for (let i = 8; i >= 0; i -= 1) art.plume(58 + i * 3.2, 74 + i * 0.6, 1.08 - i * 0.035, 40 - i * 0.6, 6, quill, i & 1 ? 0.7 : -0.5);
  for (const [row, long, mat] of [[2, 17, quill], [1, 15, pale], [0, 13, rust]] as const) for (let i = 7; i >= 0; i -= 1) art.plume(50 + i * 4.6 + row * 2.4, 55 + row * 8 + Math.abs(i - 3.5) * 0.7, 1.05 - i * 0.03, long, 6.4, mat, (i & 1 ? 0.4 : -0.3) - (row === 1 ? 0.9 : 0));
  // Head turned to the city: chestnut cap, pale cheek with its dark spot.
  const cap = curve([33, 25, 40, 12, 54, 6, 70, 12, 78, 28, 74, 46, 62, 48, 54, 32, 44, 27]), cheek = curve([32, 28, 44, 26, 54, 32, 56, 44, 46, 52, 34, 46]);
  const skin = (x: number, y: number) => Math.hypot(x - 47, y - 38) < 4 ? 'soot' as const : inside(cap, x, y) ? 'chestnut' as const : inside(cheek, x, y) && !(x < 38 && y > 34) ? 'cream' as const : y > 30 && x < 40 ? 'soot' as const : 'chestnut' as const;
  art.blob([34, 27, 40, 13, 54, 7, 68, 12, 76, 27, 73, 42, 60, 50, 44, 49, 35, 40], 'chestnut', { round: 20, dye: skin });
  art.feather({ mat: skin, flow: [[36, 22, 52, 9, 70, 17, 75, 40], [36, 34, 50, 36, 62, 47]], size: () => [6, 2.6], from: [34, 30], within: (x, y) => y < 50 && y < 74 - x * 0.35 });
  art.blob([37, 26, 28, 28, 18, 33, 28, 35, 38, 34], 'beak', { round: 4 });
  art.eye(43, 25, 2.8, 'soot');
  // Tail and legs come out from under all of that.
  art.behind = true;
  for (let i = 0; i < 7; i += 1) art.plume(72 + i * 2, 88 + i * 0.4, 1.0 - i * 0.05, 40 - i, 7, quill, (i & 1 ? 0.5 : -0.5));
  for (const x of [48, 63]) { art.strip([x, 100, x - 1, 112, x - 2, 118], 3, 'ruddy', 0.4); for (const toe of [-8, -3, 4]) art.strip([x - 2, 117, x - 2 + toe, 119.5], 2, 'ruddy', 0.8); }
  art.behind = false;
  // Scarf: a wrap, the kerchief down the back, and the satchel.
  art.blob([32, 45, 46, 47, 62, 44, 76, 37, 81, 47, 70, 55, 52, 59, 34, 56], 'cloak', { round: 6 });
  art.blob([33, 53, 52, 57, 72, 52, 84, 48, 91, 60, 83, 74, 71, 84, 57, 74, 40, 65], 'scarf', { round: 12, folds: [[[40, 59, 60, 63, 84, 55], 3, 3], [[52, 68, 68, 72, 84, 64], 3, 3]] });
  for (const [r, mat] of [[5, 'cream'], [3, 'scarf']] as const) art.blob([69 - r, 68, 69, 68 - r, 69 + r, 68, 69, 68 + r], mat, { round: 2, edge: 0 }, true);
  art.strip([44, 58, 50, 78, 56, 92], 4, 'olive', 0.3);
  art.blob([48, 88, 66, 86, 68, 100, 51, 102], 'olive', { round: 5, tone: 0.4 }, true);
  return art;
}

/** Rows a slanted panel covers, as a span per row. */
export const panelSpan = (i: number, gap = 2) => (y: number): readonly [number, number] => {
  const edge = (n: number) => n * PW / 4 + (PH / 2 - y) * 0.12;
  return [i ? Math.round(edge(i)) + gap : 0, i < 3 ? Math.round(edge(i + 1)) - gap : PW];
};
