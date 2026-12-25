import { describe, expect, it } from 'vitest';
import { selectMusicLayers, type MusicLayerId } from './audio-events';
import { INSTRUMENT_SECONDS, InstrumentBank, RENDER_RATE, midiHz, renderInstrument, sampleRoot, type InstrumentId } from './audio-instruments';
import { BOSS_THEMES, DISTRICT_SCORES, bossTheme, chordAt, planStep, scoreFor, type Score } from './audio-scores';

const EVERY_LAYER: MusicLayerId[] = ['pulse', 'harmony', 'bass', 'shimmer', 'lead', 'hat', 'drive', 'sub', 'molt', 'drone', 'alarm'];
const scores: Score[] = [
  ...DISTRICT_SCORES, ...BOSS_THEMES.flatMap((_, index) => [bossTheme(index), bossTheme(index, 2)]), scoreFor('victory', 0), scoreFor('defeat', 0),
];
const bars = (score: Score, layers: MusicLayerId[]) => Array.from({ length: 32 }, (_, step) => planStep(score, step, layers));

describe('music scores', () => {
  it.each(scores.map((score) => [score.id, score] as const))('%s is complete: whole bars, known chords and known instruments', (_id, score) => {
    expect([score.compPattern.length, score.bassPattern.length, score.perc.length]).toEqual([8, 8, 8]);
    if (score.motif) expect(score.motif).toHaveLength(32);
    expect(score.chords).toMatch(/^(\d+(M7|m7|d7|mM|M|m|x|o|s)( |$)){4}$/);
    for (const note of bars(score, EVERY_LAYER).flat()) {
      expect(note.voice in INSTRUMENT_SECONDS || /^(sine|square|sawtooth|triangle)$/.test(note.voice)).toBe(true);
      // Inside a piano's range.
      expect(note.midi).toBeGreaterThanOrEqual(21);
      expect(note.midi).toBeLessThanOrEqual(108);
      expect(note.steps).toBeGreaterThan(0);
    }
  });

  it('fits every orchestration in the instrument cache, so nothing is rendered twice', () => {
    const limit = new InstrumentBank({} as AudioContext).limit;
    for (const score of scores) for (const mood of ['battle', 'boss'] as const) for (const flightState of ['planning', 'flow', 'molt', 'open-sky', 'boss-phase']) {
      const { layers } = selectMusicLayers({ mood, flightState, formation: 'surging', tier: 'elite' });
      const roots = new Set(bars(score, layers).flat().filter((note) => note.voice in INSTRUMENT_SECONDS)
        .map((note) => note.voice + sampleRoot(note.voice as InstrumentId, note.midi)));
      expect(roots.size, `${score.id} ${flightState}`).toBeLessThanOrEqual(limit);
    }
  });

  it('gives every district and boss its own score, and Phase II a faster, changed one', () => {
    expect(new Set([0, 1, 2, 3].map((district) => scoreFor('battle', district).id)).size).toBe(4);
    for (const district of [0, 1, 2, 3]) {
      const [one, two] = [bossTheme(district), bossTheme(district, 2)];
      expect(two.stepMs).toBeLessThan(one.stepMs);
      expect([two.key, two.chords, two.perc]).not.toEqual([one.key, one.chords, one.perc]);
    }
  });

  it('plays only the layers it is asked for, and leads the walking bass into the next chord', () => {
    const score = scoreFor('battle', 0);
    expect(new Set(bars(score, ['pulse', 'bass']).flat().map((note) => note.role))).toEqual(new Set(['pulse', 'bass']));
    const walk = planStep(score, 6, ['bass']).find((note) => note.voice === 'upright')!;
    expect(walk.midi).toBe(chordAt(score, 1)[0] - 13);
  });
});

describe('music instruments', () => {
  /** Fundamental by autocorrelation around the expected period, past the attack. */
  const pitchOf = (data: Float32Array, expected: number) => {
    const from = Math.floor(RENDER_RATE * 0.25);
    const period = RENDER_RATE / expected;
    const score = (lag: number) => {
      let sum = 0;
      for (let i = from; i < from + 4000; i += 1) sum += data[i] * data[i + lag];
      return sum;
    };
    // Ten periods at once, for a tenth of the rounding error.
    let best = 0;
    for (let lag = Math.floor(period * 9.6); lag <= period * 10.4; lag += 1) if (!best || score(lag) > score(best)) best = lag;
    return (RENDER_RATE * 10) / best;
  };

  it.each(['nylon', 'koto', 'upright', 'rhodes', 'marimba', 'horn', 'cello'] as InstrumentId[])('%s is in tune, repeatable and never clips', (id) => {
    const root = sampleRoot(id, 54);
    const { data, hz } = renderInstrument(id, root);
    expect(renderInstrument(id, root).data).toEqual(data);
    expect(data.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)).toBeCloseTo(0.85, 3);
    // Within a fifth of a semitone of the pitch the bank corrects from, which is itself close to the note.
    expect(Math.abs(12 * Math.log2(pitchOf(data, hz) / hz))).toBeLessThan(0.2);
    expect(Math.abs(12 * Math.log2(hz / midiHz(root)))).toBeLessThan(0.5);
  });
});
