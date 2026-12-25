import type { InstrumentId } from './audio-instruments';
import type { MusicLayerId, MusicMood } from './audio-events';

/**
 * Pure music data and step planning: a district score is a four-bar chord
 * progression plus bass, comping, pad, percussion and lead-motif parts, and
 * each district boss has a theme with a Phase II variant. `planStep` turns one
 * eighth-note step and the active layers into notes; the sequencer only plays
 * them, so all of this is unit-tested (see audio-scores.test.ts).
 */

/** An instrument from the procedural bank, or a plain oscillator for synth parts. */
export type ScoreVoice = InstrumentId | OscillatorType;

export interface Score {
  id: string;
  /** Tonic as a MIDI note (bass sits an octave below, lead an octave above). */
  key: number;
  stepMs: number;
  /** Share of a step that off-beats lag behind (swing). */
  swing?: number;
  /** One chord per bar: root semitones above the key plus a quality, e.g. `2m7 7d7 0M7 9m7`. */
  chords: string;
  comp: ScoreVoice;
  /** Eight steps a bar: digits are chord tones (4+ climbs an octave), `c` a rootless stab, `-` holds, `.` rests. */
  compPattern: string;
  bass: ScoreVoice;
  /** Eight steps a bar: R root, 3 third, 5 fifth, o octave, w a walking approach to the next root. */
  bassPattern: string;
  pad: ScoreVoice;
  padFilter: number;
  lead: ScoreVoice;
  /** Thirty-two steps (four bars) in the comp digit language, over the bar's chord. */
  motif?: string;
  shimmer: ScoreVoice;
  /** Eight steps a bar: k kick, s brush snare, t tom/timpani, h shaker. */
  perc: string;
}

export interface BossTheme extends Score {
  /** Phase II: semitone shift, and parts that change (mode, density). Tempo always rises 15%. */
  phaseTwo: Partial<Score> & { shift: number };
}

const QUALITIES: Record<string, readonly number[]> = {
  M: [0, 4, 7, 12], m: [0, 3, 7, 12], M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], d7: [0, 4, 7, 10],
  mM: [0, 3, 7, 11], x: [0, 4, 10, 13], o: [0, 3, 6, 9], s: [0, 5, 7, 10],
};

/** Battle scores by district. Route plays the same score slower, with only the comp and the pad. */
export const DISTRICT_SCORES: readonly Score[] = [
  // Rooftop Blocks: lo-fi rain jazz. ii-V-I-vi in D, Rhodes stabs, walking upright, brushes, muted horn.
  {
    id: 'rooftop-rain-jazz', key: 50, stepMs: 380, swing: 0.16, chords: '2m7 7d7 0M7 9m7',
    comp: 'rhodes', compPattern: 'c..c-.c.', bass: 'upright', bassPattern: 'R.3.5.w.', pad: 'triangle', padFilter: 900,
    lead: 'horn', motif: '..4-5.6.7---6.5.4-2...3.2-1.0...', shimmer: 'rhodes', perc: 'k.h.s.hh',
  },
  // Canal Markets: warm acoustic. I-V-vi-IV in G, nylon picking, charango melody, koto sparkle, hand drum.
  {
    id: 'canal-warm-acoustic', key: 55, stepMs: 340, chords: '0M 7M 9m 5M',
    comp: 'nylon', compPattern: '02130213', bass: 'upright', bassPattern: 'R...5.3.', pad: 'triangle', padFilter: 1100,
    lead: 'charango', motif: '4.5.6-5.4---2...5.6.7-6.5---....', shimmer: 'koto', perc: 'k.h.t.hh',
  },
  // Signal Spires: tense arpeggios. Phrygian E minor, glass marimba ostinato, analog pulse bass and arp.
  {
    id: 'spire-tension-arp', key: 52, stepMs: 300, chords: '0m 8M 1M 11o',
    comp: 'marimba', compPattern: '01232103', bass: 'square', bassPattern: 'R.RR.R5o', pad: 'sawtooth', padFilter: 700,
    lead: 'glass', motif: '4---........6-5.4---....7-6-5-4-', shimmer: 'square', perc: 'k.hhs.hh',
  },
  // High Roost: orchestral brass. Heroic C minor, cello ostinato, horn section swells, timpani.
  {
    id: 'roost-orchestral-brass', key: 48, stepMs: 440, chords: '0m 8M 3M 10M',
    comp: 'cello', compPattern: '0-0.2-1.', bass: 'cello', bassPattern: 'R...5...', pad: 'horn', padFilter: 1400,
    lead: 'horn', motif: '0--2--4-6---5-4-4--5--6-7-------', shimmer: 'glass', perc: 'k...t.k.',
  },
];

/** One theme per district boss; Phase II pushes the tempo, thickens the drums and shifts key or mode. */
export const BOSS_THEMES: readonly BossTheme[] = [
  // The Tar-Crowned Crow: jazz noir in D minor (minor-major, tritone sub, flat-nine dominant). Phase II: up a semitone.
  {
    id: 'tar-crown', key: 50, stepMs: 400, swing: 0.12, chords: '0mM 10d7 7m7 9x',
    comp: 'rhodes', compPattern: 'c.c..c-.', bass: 'upright', bassPattern: 'R.3.5.w.', pad: 'sawtooth', padFilter: 700,
    lead: 'horn', motif: '4..3..2.1---0...2..3..4.5-6-7---', shimmer: 'glass', perc: 'k.hsk.hs',
    phaseTwo: { shift: 1, perc: 'khhskhhs', compPattern: 'c.cc.c.c' },
  },
  // The Canal Gatekeeper: a G minor nylon and koto ostinato. Phase II: Phrygian (the flat second) and a tremolo charango.
  {
    id: 'floodgate', key: 55, stepMs: 360, chords: '0m 8M 10M 7d7',
    comp: 'nylon', compPattern: '01020103', bass: 'upright', bassPattern: 'R..R..5.', pad: 'triangle', padFilter: 900,
    lead: 'koto', motif: '0.2.4.5.4-2-0...0.2.4.6.5-4-2-1-', shimmer: 'charango', perc: 't.ht.hkh',
    phaseTwo: { shift: 0, chords: '0m 1M 0m 1M', perc: 'tkhtkhkh', compPattern: '01230123' },
  },
  // The Beacon-Breaker: an E minor marimba ostinato over a pulse bass. Phase II: up a minor third, Phrygian alarm.
  {
    id: 'broken-beacon', key: 52, stepMs: 320, chords: '0m 1M 10M 6o',
    comp: 'marimba', compPattern: '01234321', bass: 'square', bassPattern: 'RRRRRRoR', pad: 'sawtooth', padFilter: 600,
    lead: 'glass', motif: '7.6.7.6.5---4---7.6.7.6.5-4-3-2-', shimmer: 'square', perc: 'k.hsk.hs',
    phaseTwo: { shift: 3, chords: '0m 1M 0m 1M', perc: 'kkhskkhs' },
  },
  // The Roost Warden: a C minor brass fanfare over cellos and timpani. Phase II: up a whole step.
  {
    id: 'wardens-ascent', key: 48, stepMs: 460, chords: '0m 8M 5m 7d7',
    comp: 'cello', compPattern: '00020003', bass: 'cello', bassPattern: 'R.R.5.R.', pad: 'horn', padFilter: 1400,
    lead: 'horn', motif: '4--4-5-67---6---5--5-6-78-------', shimmer: 'glass', perc: 'k.tsk.ts',
    phaseTwo: { shift: 2, perc: 'ktsktsts', compPattern: '0-020-03' },
  },
];

const VICTORY: Score = {
  id: 'roost-homecoming', key: 55, stepMs: 520, chords: '0M7 5M7 2m7 7d7',
  comp: 'rhodes', compPattern: '0123c-..', bass: 'upright', bassPattern: 'R...5...', pad: 'horn', padFilter: 1600,
  lead: 'horn', shimmer: 'glass', perc: '........',
};

const DEFEAT: Score = {
  id: 'scattered-feathers', key: 50, stepMs: 760, chords: '0m 10M 8M 7d7',
  comp: 'nylon', compPattern: '3.2.1.0.', bass: 'upright', bassPattern: 'R.......', pad: 'triangle', padFilter: 700,
  lead: 'nylon', shimmer: 'glass', perc: '........',
};

const district = (value: number) => Math.max(0, Math.min(3, Math.floor(Number.isFinite(value) ? value : 0)));

export function bossTheme(index: number, phase = 1): Score {
  const theme = BOSS_THEMES[district(index)];
  if (phase < 2) return theme;
  const { shift, ...parts } = theme.phaseTwo;
  return { ...theme, ...parts, id: `${theme.id}-ii`, key: theme.key + shift, stepMs: Math.round(theme.stepMs * 0.85) };
}

/** The score for a mood: battles play the district score, bosses their theme, the title the rooftop score slowed. */
export function scoreFor(mood: MusicMood, index: number, phase = 1): Score {
  if (mood === 'boss') return bossTheme(index, phase);
  if (mood === 'victory') return VICTORY;
  if (mood === 'defeat') return DEFEAT;
  const score = DISTRICT_SCORES[mood === 'menu' ? 0 : district(index)];
  return mood === 'battle' ? score : { ...score, stepMs: Math.round(score.stepMs * (mood === 'menu' ? 1.6 : 1.35)) };
}

/** The bar's chord as absolute MIDI tones (root position, four voices) at the score's key. */
export function chordAt(score: Score, bar: number) {
  const tokens = score.chords.split(' ');
  const [, root, quality] = /^(-?\d+)(\w+)$/.exec(tokens[((bar % tokens.length) + tokens.length) % tokens.length])!;
  return (QUALITIES[quality] ?? QUALITIES.M).map((tone) => score.key + Number(root) + tone);
}

export interface PlannedNote {
  role: MusicLayerId;
  voice: ScoreVoice;
  midi: number;
  /** Length in steps. */
  steps: number;
  gain: number;
  pan: number;
  /** Start offset in steps (swing, off-beats). */
  delay: number;
}

/** Length in steps of the note starting at `index` (one plus any `-` holds after it). */
function held(pattern: string, index: number) {
  let steps = 1;
  while (pattern[index + steps] === '-') steps += 1;
  return steps;
}

const toneOf = (chord: readonly number[], digit: number) => chord[digit % 4] + 12 * Math.floor(digit / 4);

/** Every note one step asks for, given the layers that are sounding. Steps are eighth notes, 8 to the bar. */
export function planStep(score: Score, step: number, layers: readonly MusicLayerId[]): PlannedNote[] {
  const on = (layer: MusicLayerId) => layers.includes(layer);
  const bar = Math.floor(step / 8);
  const beat = step % 8;
  const chord = chordAt(score, bar);
  const delay = beat % 2 ? score.swing ?? 0 : 0;
  const notes: PlannedNote[] = [];
  const add = (role: MusicLayerId, voice: ScoreVoice, midi: number, steps: number, gain: number, pan: number, at = delay) =>
    notes.push({ role, voice, midi, steps, gain, pan, delay: at });
  const comp = score.compPattern[beat];
  if (on('pulse') && comp && comp !== '.' && comp !== '-') {
    const steps = held(score.compPattern, beat);
    if (comp === 'c') chord.slice(1).forEach((tone, index) => add('pulse', score.comp, tone + 12, steps, 0.16, (index - 1) * 0.2));
    else add('pulse', score.comp, toneOf(chord, Number(comp)) + 12, steps, 0.3, -0.15);
  }
  if (on('harmony') && beat % 4 === 0) chord.slice(0, 3).forEach((tone, index) => add('harmony', score.pad, tone, 4, 0.08, (index - 1) * 0.3, 0));
  const bass = score.bassPattern[beat];
  if (on('bass')) {
    if (bass && bass !== '.') {
      const next = chordAt(score, bar + 1)[0] - 12;
      const tone = ({ 3: chord[1], 5: chord[2], o: chord[0] + 12 } as Record<string, number>)[bass] ?? chord[0];
      const midi = bass === 'w' ? next - 1 : tone - 12;
      add('bass', score.bass, midi, held(score.bassPattern, beat) + 0.6, 0.36, 0);
    }
    if (score.perc[beat] === 'k') add('bass', 'kick', 60, 1, 0.34, 0);
  }
  const hit = score.perc[beat];
  if (on('hat') && hit && 'hst'.includes(hit)) {
    const voice = hit === 'h' ? 'shaker' : hit === 's' ? 'brush' : 'tom';
    add('hat', voice, hit === 't' ? chord[0] : 60, 1, hit === 'h' ? 0.1 : 0.22, hit === 'h' ? 0.25 : -0.1);
  }
  if (on('drive')) {
    add('drive', 'shaker', 62, 1, 0.07, 0.3, delay + 0.5);
    if (beat % 2 === 0 && hit !== 'k') add('drive', 'kick', 60, 1, 0.22, 0);
  }
  if (on('shimmer') && beat % 2 === 0) add('shimmer', score.shimmer, chord[(beat >> 1) % 4] + 24, 1, 0.12, beat % 4 ? 0.35 : -0.35);
  const motif = score.motif?.[step % 32];
  if (on('lead') && motif && motif !== '.' && motif !== '-') add('lead', score.lead, toneOf(chord, Number(motif)) + 12, held(score.motif!, step % 32), 0.24, 0.12);
  if (on('sub') && beat === 0) add('sub', 'sine', chord[0] - 24, 8, 0.2, 0);
  if (on('molt')) add('molt', 'glass', chord[step % 4] + 24, 1, 0.12, ((step % 3) - 1) * 0.25);
  if (on('drone') && beat === 0) add('drone', 'sine', chord[0] - 12, 8, 0.14, 0);
  if (on('alarm') && beat % 2 === 0) add('alarm', 'triangle', chord[0] - 6, 1, 0.16, 0);
  return notes;
}
