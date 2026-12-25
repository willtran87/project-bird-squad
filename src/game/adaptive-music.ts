import type { CardSuit } from './types';
import {
  selectMusicLayers, type DuckProfile, type EncounterTier, type FormationState, type MusicLayerId, type MusicLayerPlan,
} from './audio-events';
import { planStep, scoreFor, type PlannedNote, type Score } from './audio-scores';
import { setSpaceDistrict, spaceDistrict, spaceSend } from './audio-space';
import type { InstrumentBank } from './audio-instruments';

export type AdaptiveMusicMood = 'menu' | 'route' | 'battle' | 'boss' | 'victory' | 'defeat';
export type CardAudioVoice = CardSuit | 'neutral';

export interface AdaptiveMusicSnapshot {
  flightState?: string;
  district?: number;
  formation?: FormationState;
  tier?: EncounterTier;
  /** Stems sounding in the current phrase. */
  layers?: MusicLayerId[];
  /** Times the music stepped back under a big moment. */
  ducks?: number;
  /** The district score or boss theme playing, e.g. `tar-crown-ii` in a boss's Phase II. */
  theme?: string;
  /** Boss phase (1 or 2); always 1 outside boss fights. */
  phase?: number;
  /** Bar of the four-bar progression (0-3). */
  bar?: number;
  /** Procedural instrument bank: still loading, ready, or unavailable (oscillator stand-ins). */
  instruments?: 'loading' | 'ready' | 'off';
  /** Instrument roots rendered so far (each once, then cached). */
  renders?: number;
  pattern: string;
  active: boolean;
  step: number;
  pulses: number;
  cardVoices?: {
    requests: Partial<Record<CardAudioVoice, number>>;
    last?: { voice: CardAudioVoice; usesMolt: boolean; sequence: number; variant: number; volume: number };
  };
}

/** Snapshot pattern name and bus level per mood (the score itself comes from audio-scores). */
const MOODS: Record<AdaptiveMusicMood, readonly [string, number]> = {
  menu: ['canal-lights', 0.068], route: ['rooftop-wayfinding', 0.074], battle: ['street-beat', 0.082],
  boss: ['high-pressure-flight', 0.092], victory: ['roost-homecoming', 0.078], defeat: ['scattered-feathers', 0.06],
};

/** Open cutoff of the brightness stage; the layer plan scales it (darker on Scatter and under overlays). */
const TILT_HZ = 5200;
/** Seconds a stem takes to fade in or out when the layer plan changes. */
const FADE_S = 1.2;

const isOscillator = (voice: string): voice is OscillatorType => /^(sine|square|sawtooth|triangle)$/.test(voice);
const noteHz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

let instrumentLoad: Promise<typeof import('./audio-instruments') | undefined> | undefined;

export class AdaptiveMusicSequencer {
  private flightState = 'planning';
  private pendingFlightState = 'planning';
  private district = 0;
  private formation: FormationState = 'holding';
  private tier: EncounterTier = 'street';
  private overlayOpen = false;
  private plan: MusicLayerPlan = selectMusicLayers({ mood: 'menu' });
  private ducks = 0;
  private phase = 1;
  private score: Score = scoreFor('menu', 0);
  private bank?: InstrumentBank;
  private instruments: 'loading' | 'ready' | 'off' = 'loading';
  /** Flight state, formation and tier all take effect at the next four-step phrase; a district change at the next bar. */
  setFlightState(state: string, district: number, formation: FormationState = 'holding', tier: EncounterTier = 'street') {
    this.pendingFlightState = ['planning','flow','surge','molt','open-sky','boss-phase'].includes(state) ? state : 'planning';
    this.district = Math.max(0, Math.min(3, Math.floor(district)));
    this.formation = formation;
    this.tier = tier;
    setSpaceDistrict(this.district);
  }
  setOverlayOpen(open: boolean) {
    if (this.overlayOpen === open) return;
    this.overlayOpen = open;
    this.plan = this.selectPlan();
    this.rampBus(0.22);
    this.shape();
  }
  private ctx?: AudioContext;
  private bus?: GainNode;
  private duckGain?: GainNode;
  private tilt?: BiquadFilterNode;
  private stems: Partial<Record<MusicLayerId, GainNode>> = {};
  private hatBuffer?: AudioBuffer;
  private mood: AdaptiveMusicMood = 'menu';
  private timer?: number;
  private step = 0;
  private pulses = 0;
  private generation = 0;
  private volume = 0;
  private cardVoiceRequests: Partial<Record<CardAudioVoice, number>> = {};
  private cardVoiceSequence = 0;
  private lastCardVoice?: { voice: CardAudioVoice; usesMolt: boolean; sequence: number; variant: number; volume: number };

  start(ctx: AudioContext, master: GainNode, mood: AdaptiveMusicMood, volume: number) {
    if (this.bus && this.ctx === ctx && this.mood === mood) {
      this.setVolume(volume);
      return;
    }
    this.stop();
    this.ctx = ctx;
    this.mood = mood;
    this.volume = clamp(volume, 0, 1);
    this.step = 0;
    this.phase = 1;
    this.score = this.pickScore();
    this.plan = this.selectPlan();
    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(Math.max(0.0001, this.busLevel()), now + 0.8);
    // Stems -> brightness stage -> level bus -> duck stage (its own stage so ducks never fight the ramps) -> master.
    const tilt = ctx.createBiquadFilter();
    tilt.type = 'lowpass';
    tilt.frequency.setValueAtTime(TILT_HZ * this.plan.filterScale, now);
    tilt.connect(bus);
    const duckGain = ctx.createGain();
    bus.connect(duckGain);
    duckGain.connect(master);
    // The district's room: the same procedural reverb the bird calls sit in.
    const send = spaceSend(ctx, master);
    if (send) duckGain.connect(send);
    this.bus = bus;
    this.duckGain = duckGain;
    this.tilt = tilt;
    this.generation += 1;
    this.schedule(this.generation);
    if (this.bank?.ctx !== ctx) {
      this.bank = undefined;
      this.instruments = 'loading';
      void (instrumentLoad ??= import('./audio-instruments').catch(() => (instrumentLoad = undefined))).then((module) => {
        if (!module) this.instruments = 'off';
        else if (this.ctx === ctx) { this.bank = module.bankFor(ctx); this.instruments = 'ready'; }
      });
    }
  }

  stop() {
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = undefined;
    this.generation += 1;
    const nodes = [this.bus, this.duckGain, this.tilt, ...Object.values(this.stems)];
    if (this.bus && this.ctx) {
      const gain = this.bus.gain;
      const now = this.ctx.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      window.setTimeout(() => nodes.forEach((node) => node?.disconnect()), 900);
    }
    this.bus = undefined;
    this.duckGain = undefined;
    this.tilt = undefined;
    this.stems = {};
  }

  /** Step the music back under a heavy hit, finishing blow, stinger or boss entrance, then let it return. */
  duck(profile: DuckProfile) {
    const gain = this.duckGain?.gain;
    if (!gain || !this.ctx) return;
    const now = this.ctx.currentTime;
    const floor = Math.min(profile.depth, Math.max(0.05, gain.value));
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(Math.max(0.05, gain.value), now);
    gain.linearRampToValueAtTime(floor, now + profile.attackS);
    gain.setValueAtTime(floor, now + profile.attackS + profile.holdS);
    gain.linearRampToValueAtTime(1, now + profile.attackS + profile.holdS + profile.releaseS);
    this.ducks += 1;
  }

  private selectPlan() {
    return selectMusicLayers({
      mood: this.mood, flightState: this.flightState, formation: this.formation, tier: this.tier, overlay: this.overlayOpen,
    });
  }

  /** Battles follow the fight's district; the route and title follow the district the bed is in. */
  private pickScore() {
    const fight = this.mood === 'battle' || this.mood === 'boss';
    return scoreFor(this.mood, fight ? this.district : spaceDistrict(), this.phase);
  }

  private busLevel() {
    return MOODS[this.mood][1] * this.volume * this.plan.gainScale;
  }

  private ramp(param: AudioParam, value: number, seconds: number) {
    const now = this.ctx!.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(0.0001, param.value), now);
    param.exponentialRampToValueAtTime(Math.max(0.0001, value), now + seconds);
  }

  private rampBus(seconds: number) {
    if (this.bus && this.ctx) this.ramp(this.bus.gain, this.busLevel(), seconds);
  }

  /** Brightness follows the plan; stems whose layer joined fade in, and those that left fade out. */
  private shape() {
    if (!this.tilt || !this.ctx) return;
    this.ramp(this.tilt.frequency, TILT_HZ * this.plan.filterScale, 0.4);
    for (const [role, stem] of Object.entries(this.stems) as Array<[MusicLayerId, GainNode]>) {
      const target = this.plan.layers.includes(role) ? 1 : 0.0001;
      if (Math.abs(stem.gain.value - target) > 0.01) this.ramp(stem.gain, target, FADE_S);
    }
  }

  private stem(role: MusicLayerId) {
    let stem = this.stems[role];
    if (!stem && this.ctx && this.tilt) {
      stem = this.stems[role] = this.ctx.createGain();
      stem.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      stem.gain.exponentialRampToValueAtTime(1, this.ctx.currentTime + FADE_S);
      stem.connect(this.tilt);
    }
    return stem;
  }

  setVolume(volume: number) {
    this.volume = clamp(volume, 0, 1);
    this.rampBus(0.16);
  }

  snapshot(): AdaptiveMusicSnapshot {
    return {
      flightState: this.flightState, district: this.district,
      formation: this.formation, tier: this.tier, layers: [...this.plan.layers], ducks: this.ducks,
      theme: this.score.id, phase: this.phase, bar: Math.floor(this.step / 8),
      instruments: this.instruments, renders: this.bank?.renders ?? 0,
      pattern: MOODS[this.mood][0],
      active: Boolean(this.bus && this.volume > 0.001),
      step: this.step,
      pulses: this.pulses,
      cardVoices: {
        requests: { ...this.cardVoiceRequests },
        last: this.lastCardVoice ? { ...this.lastCardVoice } : undefined,
      },
    };
  }

  /** Records which suit voice a card play asked for; the sound itself is the `card.play` event. */
  noteCardVoice(voice: CardAudioVoice, usesMolt: boolean, voiceVolume: number) {
    this.cardVoiceRequests[voice] = (this.cardVoiceRequests[voice] ?? 0) + 1;
    const sequence = ++this.cardVoiceSequence;
    this.lastCardVoice = { voice, usesMolt, sequence, variant: (sequence - 1) % 3, volume: clamp(voiceVolume, 0, 1) };
  }

  private schedule(generation: number) {
    const pulse = () => {
      if (!this.bus || generation !== this.generation) return;
      if (this.volume > 0.001) {
        // Orchestration changes at the start of a four-step phrase; a boss's Phase II latches until the fight ends.
        if (this.step % 4 === 0) {
          this.flightState = this.pendingFlightState;
          if (this.mood === 'boss' && this.flightState === 'boss-phase') this.phase = 2;
          const before = this.plan.gainScale;
          this.plan = this.selectPlan();
          if (this.plan.gainScale !== before) this.rampBus(0.3);
          this.shape();
        }
        // A new district, theme or phase takes over at the bar line.
        if (this.step % 8 === 0) this.score = this.pickScore();
        const notesAt = (step: number) => planStep(this.score, step % 32, this.plan.layers);
        for (const note of notesAt(this.step)) this.play(note, this.score.stepMs / 1000);
        this.bank?.prepare(Array.from({ length: 31 }, (_, ahead) => notesAt(this.step + ahead + 1)).flat());
        this.pulses += 1;
      }
      this.step = (this.step + 1) % 32;
      this.timer = window.setTimeout(pulse, this.score.stepMs);
    };
    this.timer = window.setTimeout(pulse, 140);
  }

  /** A planned note through the instrument bank, or an oscillator stand-in until the bank or that note is ready. */
  private play(note: PlannedNote, stepS: number) {
    const ctx = this.ctx;
    const out = this.stem(note.role);
    if (!ctx || !out) return;
    const at = ctx.currentTime + note.delay * stepS;
    const duration = note.steps * stepS;
    const { voice } = note;
    if (isOscillator(voice)) {
      this.tone(noteHz(note.midi), duration, voice, note.gain * 0.6, note.role === 'harmony' ? this.score.padFilter : 2400, note.pan, at, out);
    } else if (this.bank?.play(out, voice, note.midi, at, duration, note.gain, note.pan)) {
      return;
    } else if (voice === 'brush' || voice === 'shaker') {
      this.hat(note.gain * 0.5, at, out);
    } else if (voice !== 'kick' && voice !== 'tom') {
      const bowed = voice === 'horn' || voice === 'cello';
      this.tone(noteHz(note.midi), Math.min(duration, 1.2), bowed ? 'sawtooth' : 'triangle', note.gain * 0.6, bowed ? 1400 : 2200, note.pan, at, out);
    }
  }

  /** A filtered-noise tick: the stand-in for brushes and shakers before the bank arrives. */
  private hat(volume: number, at: number, out: AudioNode) {
    const ctx = this.ctx!;
    if (!this.hatBuffer || this.hatBuffer.sampleRate !== ctx.sampleRate) {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.04));
      this.hatBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = this.hatBuffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length);
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this.hatBuffer;
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6200, at);
    gain.gain.setValueAtTime(volume, at);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(at);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  private tone(
    frequency: number, duration: number, type: OscillatorType, volume: number, filterFrequency: number, pan: number, start: number, out: AudioNode,
  ) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const panner = 'StereoPannerNode' in window ? ctx.createStereoPanner() : undefined;
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, frequency), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, frequency * 1.004), start + duration);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFrequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + Math.min(0.04, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(filter);
    filter.connect(gain);
    if (panner) {
      panner.pan.setValueAtTime(clamp(pan, -1, 1), start);
      gain.connect(panner);
      panner.connect(out);
    } else {
      gain.connect(out);
    }
    osc.start(start);
    osc.stop(start + duration + 0.03);
    osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect(); panner?.disconnect(); };
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
