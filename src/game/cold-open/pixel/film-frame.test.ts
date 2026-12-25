import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHOTS, TITLE_SHOT } from '../film';
import { DIVES, raiderAt } from './fight';
import { openDesk, PixelFilm, type Print } from './film-frame';
import { PH, PW } from './frame';

const film = new PixelFilm(), playing = { live: 3, lean: false, flash: true };
const look = (px: Uint32Array) => ({ solid: px.every((color) => color >>> 24 === 255), colors: new Set(px).size });
/** How far apart two pictures are on average, 0 to 255, leaving out grain and rain. */
const apart = (a: Uint32Array, b: Uint32Array) => {
  let sum = 0;
  for (let y = 0; y < PH; y += 8) for (let x = 0; x < PW; x += 8) for (const shift of [0, 8, 16]) {
    let d = 0;
    for (let i = 0; i < 64; i += 1) { const at = (y + (i >> 3)) * PW + x + (i & 7); d += (a[at] >>> shift & 255) - (b[at] >>> shift & 255); }
    sum += Math.abs(d) / 64;
  }
  return sum / (PW * PH / 64 * 3);
};
const changed = (a: Uint32Array, b: Uint32Array) => a.reduce((sum, color, i) => sum + Number(color !== b[i]), 0) / a.length;

describe('cold open pictures', () => {
  // The last frame of a shot is drawn past its end, under the next one's dissolve.
  SHOTS.slice(0, TITLE_SHOT).forEach((entry, shot) => it(`draws ${entry.id} from its first moment to past its last`, () => {
    // The gates open on black, before the first one falls; the fight ends in plain light, and the quiet starts in it.
    for (const t of [0, entry.seconds / 2, entry.seconds + 1.2]) {
      const { solid, colors } = look(film.draw(shot, 1, { ...playing, t }));
      expect(solid, `${t}s`).toBe(true);
      expect(colors, `${t}s`).toBeGreaterThan((t || !entry.panels) && (t <= entry.seconds || entry.id !== 'clash') && (t || entry.id !== 'hush') ? 60 : 0);
    }
  }, 60_000));

  it('moves while it plays, and holds one picture for each shot in Reduced Motion', () => {
    const shot = SHOTS.findIndex((entry) => entry.id === 'waiting');
    const at = (t: number, calm: boolean) => film.draw(shot, 1, { ...playing, t, live: t, calm }).slice();
    expect(changed(at(2, false), at(2.5, false))).toBeGreaterThan(0.01);
    expect(changed(at(1, true), at(4, true))).toBe(0);
  }, 60_000);

  it('ends the fight in light, and only warms the picture when flashes are off', () => {
    const shot = SHOTS.findIndex((entry) => entry.id === 'clash');
    const white = (flash: boolean) => film.draw(shot, 1, { ...playing, flash, t: SHOTS[shot].seconds }).reduce((sum, color) => sum + Number((color & 255) > 240 && (color >>> 16 & 255) > 200), 0) / (PW * PH);
    expect(white(true)).toBeGreaterThan(0.95);
    expect(white(false)).toBeLessThan(0.05);
  }, 60_000);

  it('keeps every raider in the air until it is hit or has flown out of the picture', () => {
    DIVES.forEach((dive, i) => {
      const gone = ({ x, y, size }: { x: number; y: number; size: number }) => x < -size || y < -size || y > PH + size;
      let last = raiderAt(dive, dive.go + 0.01)!, s = dive.go + 0.03;
      for (; !gone(last) && s < 7; s += 0.02) {
        const bird = raiderAt(dive, s);
        expect(bird, `raider ${i} at ${s.toFixed(2)}s`).toBeDefined();
        expect(Math.hypot(bird!.x - last.x, bird!.y - last.y), `raider ${i} at ${s.toFixed(2)}s`).toBeLessThan(26);
        last = bird!;
      }
      expect(gone(last), `raider ${i} leaves`).toBe(true);
    });
  });

  it('runs from the first wing to the leap without a jolt', () => {
    const cut = (id: string) => {
      const shot = SHOTS.findIndex((entry) => entry.id === id), live = 20;
      return apart(film.draw(shot, 1, { ...playing, t: SHOTS[shot].seconds, live }).slice(), film.draw(shot + 1, 1, { ...playing, t: 0, live }));
    };
    // One take, then light into light, then the same ledge at the same hour.
    for (const id of ['raid', 'clash', 'first-light']) expect(cut(id), id).toBeLessThan(3);
  }, 60_000);

  it('never jumps, however long the player waits to begin', () => {
    const at = (live: number) => film.draw(0, 1, { ...playing, t: 0, live }).slice();
    for (const live of [30, 60, 120, 600]) expect(changed(at(live - 0.02), at(live + 0.02)), `${live}s`).toBeLessThan(0.25);
  }, 60_000);

  it('breaks the dawn up into clear pixels, so the painted title shows through', () => {
    const clear = (mix: number) => film.draw(TITLE_SHOT, mix, { ...playing, t: mix }).reduce((sum, color) => sum + Number(!color), 0) / (PW * PH);
    expect([clear(0) < 0.01, Math.abs(clear(0.5) - 0.5) < 0.1, clear(1) > 0.95]).toEqual([true, true, true]);
  }, 60_000);
});

describe('drawing desk', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('answers each order with its shot, reuses the pixels, and says when every scene is built', () => {
    vi.useFakeTimers();
    const prints: Print[] = [], take = openDesk((print) => prints.push(print)), pixels = new ArrayBuffer(PW * PH * 4);
    take({ shot: 9, mix: 1, moment: { ...playing, t: 1 }, pixels });
    expect(prints).toEqual([{ shot: 9, pixels }]);
    expect(new Uint32Array(pixels).some(Boolean)).toBe(true);
    vi.runAllTimers();
    expect(prints.at(-1)).toEqual({ shot: 9 });
  }, 60_000);
});
