import { describe, expect, it } from 'vitest';
import { barsAt, BLOWS, FILM_SECONDS, FINAL_BLOW, FIRST_BLOW, FilmClock, LANDINGS, levelAt, lightAt, panelAt, ringAt, shotAt, SHOTS, shotStart, TITLE_SHOT } from './film';
import { CUES } from './score';

describe('cold open edit', () => {
  it('is 17 shots, with a quiet landing between the fight and the leap, ending on the title', () => {
    expect(SHOTS.length).toBe(17);
    expect(FILM_SECONDS).toBeCloseTo(67.8);
    expect(SHOTS.slice(-6).map(({ id }) => id)).toEqual(['raid', 'clash', 'hush', 'first-light', 'leap', 'title']);
    expect(SHOTS[TITLE_SHOT].id).toBe('title');
  });

  it('finds the shot on both sides of a cut', () => {
    expect([shotAt(0), shotAt(5.99), shotAt(6), shotAt(FILM_SECONDS), shotAt(999)]).toEqual([0, 0, 1, TITLE_SHOT, TITLE_SHOT]);
  });

  it('lights the city as the call passes, and lets it die or go out where the story says so', () => {
    const at = (id: string, seconds: number, x: number, y: number) => lightAt(SHOTS.find((entry) => entry.id === id)!, seconds, x, y);
    expect([at('high-roost', 0.5, 450, 150) < 0.1, at('high-roost', 6, 450, 150) > 0.85]).toEqual([true, true]);
    expect(at('silence', 1, 200, 250)).toBeGreaterThan(at('silence', 3, 200, 250) + 0.1);
    expect([at('waiting', 0.4, 100, 250), at('waiting', 5, 100, 250)]).toEqual([1, 0]);
    expect(at('five-lights', 4, 356, 262)).toBeGreaterThan(0.5);
  });

  it('shuts the gates and wakes the Leaders from right to left', () => {
    const [gates, answers] = ['four-gates', 'four-answers'].map((id) => SHOTS.find((entry) => entry.id === id)!);
    expect([3, 2, 1, 0].map((i) => panelAt(gates, i, 1.2).shown > 0)).toEqual([true, true, false, false]);
    expect([3, 2, 1, 0].map((i) => panelAt(answers, i, 1.4).light > 0.5)).toEqual([true, true, false, false]);
    expect(panelAt(answers, 0, 0).shown).toBe(1);
    expect(panelAt(gates, 3, 3).light).toBeLessThan(0.5);
  });

  it('lands every blow, and every bird, inside its shot, in order, with a sound on the same moment', () => {
    for (const [id, blows] of [['raid', [FIRST_BLOW]], ['clash', [...BLOWS, FINAL_BLOW]]] as const) {
      const shot = SHOTS.findIndex((entry) => entry.id === id), times = blows.map(([at]) => at);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(times[times.length - 1]).toBeLessThan(SHOTS[shot].seconds - 0.5);
      for (const at of times) expect(CUES[shot].some(([cue]) => cue === at), `${id} ${at}s`).toBe(true);
    }
    const ledge = SHOTS.findIndex(({ id }) => id === 'first-light');
    for (const [bird, at] of Object.entries(LANDINGS)) if (bird !== 'sparrow') expect(CUES[ledge].some(([cue]) => cue === at), `${bird} lands`).toBe(true);
    expect(CUES.length).toBe(SHOTS.length);
    CUES.forEach((cues, shot) => cues.forEach(([at], i) => {
      expect(at, SHOTS[shot].id).toBeLessThan(SHOTS[shot].seconds);
      expect(at, SHOTS[shot].id).toBeGreaterThanOrEqual(i ? cues[i - 1][0] : 0);
    }));
  });

  it('opens the cinema bars for the leap', () => {
    expect([barsAt(0), barsAt(20), barsAt(shotStart(TITLE_SHOT))]).toEqual([0, 1, 0]);
    expect([levelAt([[1, 0], [2, 1]], 0), levelAt([[1, 0], [2, 1]], 1.5), levelAt([[1, 0], [2, 1]], 9)]).toEqual([0, 0.5, 1]);
  });

  it('keeps rings and panels inside their shots', () => {
    for (const entry of SHOTS) {
      for (const at of [...entry.rings.map((ring) => ring[0]), ...entry.panels ?? []]) expect(at).toBeLessThan(entry.seconds);
      expect(entry.still, entry.id).toBeLessThanOrEqual(entry.seconds);
    }
    expect(ringAt(SHOTS[0].rings[0], 490, 0.9)).toBeUndefined();
    expect(ringAt(SHOTS[0].rings[0], 490, 1)!.radius).toBeGreaterThan(15);
  });
});

describe('cold open clock', () => {
  it('runs from the first picture to the title without stopping', () => {
    const clock = new FilmClock(), seen = new Set<number>();
    let steps = 0;
    for (; !clock.done && steps < 2000; steps += 1) {
      const before = clock.time;
      seen.add(clock.shot);
      clock.advance(0.05);
      expect(clock.time).toBeGreaterThan(before);
    }
    expect([...seen]).toEqual(SHOTS.map((_, index) => index));
    expect(Math.abs(steps * 0.05 - FILM_SECONDS)).toBeLessThan(0.11);
    clock.advance(60);
    expect(clock.time).toBe(FILM_SECONDS);
  });
});
