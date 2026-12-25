/**
 * Procedural acoustic instruments for the music. There are no recordings: each
 * voice is a physical or spectral model rendered once per instrument and root
 * pitch into a small mono AudioBuffer at 22.05 kHz, kept in an LRU cache, and
 * pitched to neighbouring notes with playbackRate, like a multisampler.
 *   plucked strings  - Karplus-Strong (nylon guitar, koto, charango, upright bass)
 *   tine/bell keys   - two-operator FM (Rhodes, glass celesta)
 *   struck bars      - modal synthesis (marimba)
 *   bowed and brass  - additive saw whose brightness swells, with delayed vibrato (cello, horn)
 *   percussion       - shaped noise and pitched membranes (brush, shaker, kick, tom)
 * Loaded lazily by the music the first time it plays; nothing here runs at boot.
 */

export type InstrumentId =
  | 'nylon' | 'koto' | 'charango' | 'upright'
  | 'rhodes' | 'glass' | 'marimba'
  | 'horn' | 'cello'
  | 'brush' | 'shaker' | 'kick' | 'tom';

export const RENDER_RATE = 22050;
/** Roots sit every 6 semitones, so playback never stretches a sample more than 3. */
export const ROOT_SPACING = 6;

export const INSTRUMENT_SECONDS: Record<InstrumentId, number> = {
  nylon: 1.6, koto: 1.5, charango: 0.9, upright: 1.2, rhodes: 1.8, glass: 1.5, marimba: 0.9,
  horn: 1.8, cello: 1.8, brush: 0.3, shaker: 0.12, kick: 0.4, tom: 0.6,
};

const PERCUSSION = new Set<InstrumentId>(['brush', 'shaker', 'kick', 'tom']);
/** Karplus-Strong [loop decay, excitation brightness]. */
const PLUCKS: Partial<Record<InstrumentId, readonly [number, number]>> = {
  nylon: [0.996, 0.35], koto: [0.9975, 0.72], charango: [0.991, 0.88], upright: [0.993, 0.16],
};

/**
 * Playing level per instrument. Samples share one peak, but a pluck dies away
 * at once and a bow holds, so equal peaks are far from equally loud. Set by
 * measured loudness (BS.1770) against the Rooftop score.
 */
const LEVELS: Partial<Record<InstrumentId, number>> = {
  nylon: 2.5, koto: 2.2, charango: 2.6, horn: 0.5, cello: 0.64,
};

export const midiHz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** The cached root a note is pitched from. Percussion is one sample, pitched from middle C. */
export const sampleRoot = (id: InstrumentId, midi: number) =>
  PERCUSSION.has(id) ? 60 : Math.round(midi / ROOT_SPACING) * ROOT_SPACING;

/** Small deterministic noise (-1..1), so a render is the same every time. */
function noiseFrom(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648) - 1;
}

const TAU = Math.PI * 2;

/** Renders one root. `hz` is the true fundamental (a plucked loop rounds its period), for exact pitching. */
export function renderInstrument(id: InstrumentId, root: number, rate = RENDER_RATE) {
  const data = new Float32Array(Math.floor(INSTRUMENT_SECONDS[id] * rate));
  const n = data.length;
  const noise = noiseFrom(root * 977 + id.charCodeAt(0) * 31 + id.length);
  const nyquist = rate / 2;
  let hz = PERCUSSION.has(id) ? midiHz(60) : midiHz(root);
  const pluck = PLUCKS[id];
  if (pluck) {
    const period = Math.max(2, Math.round(rate / hz - 0.5));
    hz = rate / (period + 0.5);
    const line = new Float32Array(period);
    let low = 0;
    let mean = 0;
    for (let i = 0; i < period; i += 1) mean += line[i] = low += (noise() - low) * pluck[1];
    mean /= period;
    for (let i = 0, j = 0; i < n; i += 1) {
      const next = j + 1 === period ? 0 : j + 1;
      data[i] = line[j] - mean;
      line[j] = pluck[0] * 0.5 * (line[j] + line[next]);
      j = next;
    }
  } else if (id === 'rhodes' || id === 'glass') {
    const [ratio, index, decay] = id === 'rhodes' ? [1, 1.7, 1.1] : [3.5, 2.2, 0.7];
    const tine = id === 'rhodes' && hz * 14 < nyquist;
    for (let i = 0; i < n; i += 1) {
      const t = i / rate;
      const env = Math.exp(-t / decay) * Math.min(1, t * 400);
      data[i] = env * Math.sin(TAU * hz * t + index * Math.exp(-t / (decay * 0.3)) * Math.sin(TAU * hz * ratio * t))
        + (tine ? 0.12 * Math.exp(-t * 30) * Math.sin(TAU * hz * 14 * t) : 0);
    }
  } else if (id === 'marimba') {
    // Tuned bar modes near 1 : 4 : 10.6, higher modes dying faster, over a mallet click.
    for (let i = 0; i < n; i += 1) {
      const t = i / rate;
      data[i] = Math.exp(-t * 3.2) * Math.sin(TAU * hz * t)
        + (hz * 4 < nyquist ? 0.4 * Math.exp(-t * 9) * Math.sin(TAU * hz * 3.99 * t) : 0)
        + (hz * 10.7 < nyquist ? 0.15 * Math.exp(-t * 18) * Math.sin(TAU * hz * 10.65 * t) : 0)
        + (i < 60 ? 0.3 * noise() * (1 - i / 60) : 0);
    }
  } else if (id === 'horn' || id === 'cello') {
    const horn = id === 'horn';
    const attack = horn ? 0.09 : 0.16;
    const partials = Math.max(1, Math.min(14, Math.floor(nyquist / (hz * 1.02)) - 1));
    let phase = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / rate;
      const swell = Math.min(1, t / attack);
      // Vibrato arrives after the attack, as a player's would.
      phase += (TAU * hz * (1 + (horn ? 0.0035 : 0.005) * Math.sin(TAU * 5.3 * t) * Math.min(1, t / 0.45))) / rate;
      // A horn opens up as it swells; the bowed string stays mid-bright.
      const bright = 1.4 + (horn ? 5 : 3.5) * swell;
      // Sum of sin(k * phase) * exp(-k / bright) / k. Each partial follows from the last two, which
      // costs three maths calls a sample in place of two per partial.
      const fade = Math.exp(-1 / bright);
      const turn = 2 * Math.cos(phase);
      let sum = 0;
      let before = 0;
      let partial = Math.sin(phase);
      for (let k = 1, weight = fade; k <= partials; k += 1, weight *= fade) {
        sum += (partial * weight) / k;
        const after = turn * partial - before;
        before = partial;
        partial = after;
      }
      data[i] = swell * swell * Math.min(1, (n - i) / (rate * 0.12)) * (sum + (horn ? 0 : 0.03 * noise()));
    }
  } else if (id === 'kick' || id === 'tom') {
    const kick = id === 'kick';
    let phase = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / rate;
      phase += (TAU * (kick ? 45 + 75 * Math.exp(-t * 28) : 98 * (1 + 0.15 * Math.exp(-t * 20)))) / rate;
      data[i] = Math.exp(-t * (kick ? 7 : 5)) * (Math.sin(phase) + (kick ? 0 : 0.5 * Math.sin(phase * 1.5) + 0.3 * Math.sin(phase * 1.99)))
        + (i < 50 ? 0.4 * noise() * (1 - i / 50) : 0);
    }
  } else {
    // Brush and shaker: high-passed noise, a soft swish or a short tight rattle.
    const brush = id === 'brush';
    let low = 0;
    let smooth = 0;
    for (let i = 0; i < n; i += 1) {
      const t = i / rate;
      const x = noise();
      low += (x - low) * (brush ? 0.12 : 0.45);
      smooth += (x - low - smooth) * (brush ? 0.55 : 0.8);
      data[i] = smooth * Math.min(1, t / (brush ? 0.004 : 0.012)) * Math.exp(-t * (brush ? 14 : 30));
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i += 1) peak = Math.max(peak, Math.abs(data[i]));
  if (peak > 0) for (let i = 0; i < n; i += 1) data[i] *= 0.85 / peak;
  return { data, hz };
}

/** Rendered roots for one AudioContext, most recently used last, capped to keep memory small (5 MB at the very most). */
export class InstrumentBank {
  private cache = new Map<string, { buffer: AudioBuffer; hz: number }>();
  renders = 0;
  /** Rendering blocks the game, so each step may render one new root; see `prepare`. */
  private rendered = false;

  constructor(readonly ctx: AudioContext, readonly limit = 32) {}

  get size() {
    return this.cache.size;
  }

  /** Ends a step: if none of its notes needed a new root, renders the first one `upcoming` will need. */
  prepare(upcoming: ReadonlyArray<{ voice: string; midi: number }>) {
    const next = upcoming.find(({ voice, midi }) => voice in INSTRUMENT_SECONDS
      && !this.cache.has(voice + sampleRoot(voice as InstrumentId, midi)));
    if (next) this.sample(next.voice as InstrumentId, next.midi);
    this.rendered = false;
  }

  /** Undefined when the root is not rendered yet and this step has already rendered one. */
  sample(id: InstrumentId, midi: number) {
    const key = id + sampleRoot(id, midi);
    let entry = this.cache.get(key);
    if (entry) this.cache.delete(key);
    else {
      if (this.rendered) return undefined;
      this.rendered = true;
      const { data, hz } = renderInstrument(id, sampleRoot(id, midi));
      const buffer = this.ctx.createBuffer(1, data.length, RENDER_RATE);
      buffer.getChannelData(0).set(data);
      entry = { buffer, hz };
      this.renders += 1;
    }
    this.cache.set(key, entry);
    if (this.cache.size > this.limit) this.cache.delete(this.cache.keys().next().value!);
    return { buffer: entry.buffer, rate: midiHz(midi) / entry.hz };
  }

  /** One note into `out` at `at`, cut with a short release at `durationS` or where the sample ends. False if it has no sample yet. */
  play(out: AudioNode, id: InstrumentId, midi: number, at: number, durationS: number, level: number, pan = 0) {
    const { ctx } = this;
    const sample = this.sample(id, midi);
    if (!sample) return false;
    const { buffer, rate } = sample;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const panner = pan && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : undefined;
    const length = Math.max(0.03, Math.min(durationS, buffer.length / RENDER_RATE / rate));
    const peak = Math.max(0.0001, level * (LEVELS[id] ?? 1));
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(rate, at);
    gain.gain.setValueAtTime(peak, at);
    gain.gain.setValueAtTime(peak, at + length * 0.75);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(gain);
    if (panner) {
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), at);
      gain.connect(panner);
      panner.connect(out);
    } else gain.connect(out);
    source.start(at);
    source.stop(at + length + 0.02);
    source.onended = () => { source.disconnect(); gain.disconnect(); panner?.disconnect(); };
    return true;
  }
}

const banks = new WeakMap<object, InstrumentBank>();

export function bankFor(ctx: AudioContext) {
  let bank = banks.get(ctx);
  if (!bank) banks.set(ctx, bank = new InstrumentBank(ctx));
  return bank;
}
