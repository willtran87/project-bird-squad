import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHOTS, TITLE_SHOT } from '../film';
import { openDesk, PixelFilm, type Print } from './film-frame';
import { PH, PW } from './frame';

const film = new PixelFilm(), playing = { live: 3, lean: false, flash: true };
const look = (px: Uint32Array) => ({ solid: px.every((color) => color >>> 24 === 255), colors: new Set(px).size });
const changed = (a: Uint32Array, b: Uint32Array) => a.reduce((sum, color, i) => sum + Number(color !== b[i]), 0) / a.length;

describe('cold open pictures', () => {
  // The last frame of a shot is drawn past its end, under the next one's dissolve.
  SHOTS.slice(0, TITLE_SHOT).forEach((entry, shot) => it(`draws ${entry.id} from its first moment to past its last`, () => {
    // The gates open on black, before the first one falls; the fight ends in plain light.
    for (const t of [0, entry.seconds / 2, entry.seconds + 1.2]) {
      const { solid, colors } = look(film.draw(shot, 1, { ...playing, t }));
      expect(solid, `${t}s`).toBe(true);
      expect(colors, `${t}s`).toBeGreaterThan((t || !entry.panels) && (t <= entry.seconds || entry.id !== 'clash') ? 60 : 0);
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
