import { describe, expect, it } from 'vitest';
import { barsAt, captionAlpha, FILM_SECONDS, FilmClock, framingAt, levelAt, lightAt, panelAt, ringAt, shotAt, SHOTS, shotStart, TITLE_SHOT, WAIT_SECONDS, WAIT_SHOT } from './film';
import plates from './plates.json';

const run = (clock: FilmClock, seconds: number) => { for (let t = 0; t < seconds; t += 0.05) clock.advance(0.05); };
const hold = shotStart(WAIT_SHOT) + SHOTS[WAIT_SHOT].waitAt!;

describe('cold open edit', () => {
  it('is the approved 13 shots and 53 seconds, ending on the title', () => {
    expect([SHOTS.length, FILM_SECONDS]).toEqual([13, 53]);
    expect(SHOTS[TITLE_SHOT]).toMatchObject({ id: 'title', from: [1, 0, 0], to: [1, 0, 0] });
  });

  it('finds the shot on both sides of a cut', () => {
    expect([shotAt(0), shotAt(5.99), shotAt(6), shotAt(FILM_SECONDS), shotAt(999)]).toEqual([0, 0, 1, TITLE_SHOT, TITLE_SHOT]);
  });

  it('never shows the edge of a picture while the camera moves', () => {
    SHOTS.forEach((entry, index) => {
      const base = (plates as unknown as Record<string, number[]>)[`shot-${String(index + 1).padStart(2, '0')}-base`];
      expect(Boolean(base), entry.id).toBe(!entry.panels && index !== TITLE_SHOT);
      if (!base) return expect([entry.from, entry.to]).toEqual([[1, 0, 0], [1, 0, 0]]);
      const [cx, cy, width, height] = base;
      for (let u = 0; u <= entry.seconds; u += 0.1) {
        const [scale, x, y] = framingAt(entry, u), left = 640 + x * 12.8 + (cx - width / 2 - 640) * scale, top = 360 + y * 7.2 + (cy - height / 2 - 360) * scale;
        const where = `${entry.id} at ${u.toFixed(1)}s`;
        expect(Math.max(left, top), where).toBeLessThanOrEqual(0.01);
        expect(Math.min(left + width * scale - 1280, top + height * scale - 720), where).toBeGreaterThanOrEqual(-0.01);
      }
    });
  });

  it('lights the city as the call passes, and lets it die or go out where the story says so', () => {
    const at = (id: string, seconds: number, x: number, y: number) => lightAt(SHOTS.find((entry) => entry.id === id)!, seconds, x, y)[0];
    expect([at('high-roost', 0.5, 900, 300), at('high-roost', 6, 900, 300) > 0.85]).toEqual([0, true]);
    expect(at('silence', 1, 400, 500)).toBeGreaterThan(at('silence', 3, 400, 500) + 0.1);
    expect([at('waiting', 0.4, 200, 500), at('waiting', 5, 200, 500)]).toEqual([1, 0]);
    const lilac = lightAt(SHOTS.find((entry) => entry.id === 'five-lights')!, 4, 690, 500);
    expect(lilac[0]).toBeGreaterThan(lilac[1] * 1.5);
  });

  it('shuts the gates and wakes the Leaders from right to left', () => {
    const [gates, answers] = ['four-gates', 'four-answers'].map((id) => SHOTS.find((entry) => entry.id === id)!);
    expect([3, 2, 1, 0].map((i) => panelAt(gates, i, 1.2).shown > 0)).toEqual([true, true, false, false]);
    expect([3, 2, 1, 0].map((i) => panelAt(answers, i, 1.4).light > 0.5)).toEqual([true, true, false, false]);
    expect(panelAt(answers, 0, 0).shown).toBe(1);
    expect(panelAt(gates, 3, 3).light).toBeLessThan(0.5);
  });

  it('opens the cinema bars for the leap', () => {
    expect([barsAt(0), barsAt(20), barsAt(shotStart(TITLE_SHOT))]).toEqual([0, 1, 0]);
    expect([levelAt([[1, 0], [2, 1]], 0), levelAt([[1, 0], [2, 1]], 1.5), levelAt([[1, 0], [2, 1]], 9)]).toEqual([0, 0.5, 1]);
  });

  it('keeps rings, captions and panels inside their shots', () => {
    for (const entry of SHOTS) {
      for (const at of [...entry.rings.map((ring) => ring[0]), ...entry.panels ?? []]) expect(at).toBeLessThan(entry.seconds);
      expect(entry.still, entry.id).toBeLessThanOrEqual(entry.seconds);
      if (entry.caption) expect(entry.caption.to).toBeLessThanOrEqual(entry.seconds);
    }
    expect(ringAt(SHOTS[0].rings[0], 980, 0.9)).toBeUndefined();
    expect(ringAt(SHOTS[0].rings[0], 980, 1)!.radius).toBeGreaterThan(30);
    expect([captionAlpha(SHOTS[0], 1.2), captionAlpha(SHOTS[0], 3), captionAlpha(SHOTS[1], 1)]).toEqual([0, 1, 0]);
  });
});

describe('cold open clock', () => {
  it('holds for the call and moves on the moment it is given', () => {
    const clock = new FilmClock();
    expect(clock.call()).toBe(false);
    run(clock, hold + 2);
    expect([clock.waiting, clock.time]).toEqual([true, hold]);
    expect(clock.call()).toBe(true);
    expect([clock.waiting, clock.time, clock.call()]).toEqual([false, shotStart(WAIT_SHOT + 1), false]);
    run(clock, FILM_SECONDS);
    expect([clock.done, clock.time]).toEqual([true, FILM_SECONDS]);
  });

  it('calls on its own when nobody presses', () => {
    const clock = new FilmClock();
    run(clock, hold + WAIT_SECONDS + 1);
    expect([clock.waiting, clock.shot > WAIT_SHOT]).toEqual([false, true]);
  });

  it('cannot step over the hold in one long frame', () => {
    const clock = new FilmClock();
    clock.advance(60);
    expect([clock.waiting, clock.time]).toEqual([true, hold]);
  });
});
