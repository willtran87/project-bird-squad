import { leaderCall, type LeaderCallId } from '../audio-events';
import { birdCall, noise, tone, type SynthContext } from '../audio-voices';
import { SHOTS } from './film';

export interface ScoreLevels { muted: boolean; music: number; sfx: number; voice: number; ambience: number }
type Lane = 'music' | 'sfx' | 'voice' | 'ambience';
/** How much of each lane rings out over the rooftops. */
const ECHO: Record<Lane, number> = { music: 0.9, sfx: 0.5, voice: 1, ambience: 0 };

/** The cold open's own sound: rain, horns, slams and the Leaders' real combat
 * calls, played through the game's output so mute and volume settings apply. */
export class FilmScore {
  private bus: GainNode;
  private lanes = {} as Record<Lane, GainNode>;
  private rain: GainNode;
  private rainSource: AudioBufferSourceNode;
  private stopped = false;

  constructor(private ctx: AudioContext, output: AudioNode) {
    const limiter = ctx.createDynamicsCompressor();
    this.bus = ctx.createGain();
    this.bus.gain.value = 1.5;
    this.bus.connect(limiter);
    limiter.connect(output);

    const echo = ctx.createConvolver();
    echo.buffer = this.noiseBuffer(2.6, 2, (p) => (1 - p) ** 3);
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = 0.5;
    echo.connect(echoLevel);
    echoLevel.connect(this.bus);
    for (const lane of Object.keys(ECHO) as Lane[]) {
      const node = this.lanes[lane] = ctx.createGain();
      node.gain.value = 0;
      node.connect(this.bus);
      if (!ECHO[lane]) continue;
      const send = ctx.createGain();
      send.gain.value = ECHO[lane];
      node.connect(send);
      send.connect(echo);
    }

    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    this.rain.connect(this.lanes.ambience);
    this.rainSource = ctx.createBufferSource();
    this.rainSource.buffer = this.noiseBuffer(3, 1, () => 1);
    this.rainSource.loop = true;
    // Hiss, body and a thin band of drops on metal, kept well under the horns and calls.
    for (const [type, frequency, q, level] of [['highpass', 2400, 0.5, 0.02], ['bandpass', 420, 0.7, 0.028], ['bandpass', 2900, 6, 0.02]] as const) {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      gain.gain.value = level;
      this.rainSource.connect(filter);
      filter.connect(gain);
      gain.connect(this.rain);
    }
    this.rainSource.start();
  }

  /** Call every frame. The rain fades by itself if frames stop, so a hidden tab
   * or the rotate-your-phone gate never leaves it running. */
  update(shot: number, levels: ScoreLevels) {
    if (this.stopped) return;
    const now = this.ctx.currentTime;
    for (const lane of Object.keys(this.lanes) as Lane[]) {
      this.lanes[lane].gain.setTargetAtTime(levels.muted ? 0 : levels[lane], now, 0.03);
    }
    this.rain.gain.cancelScheduledValues(now);
    this.rain.gain.setTargetAtTime(SHOTS[shot].rain, now, 0.25);
    this.rain.gain.setTargetAtTime(0, now + 0.5, 0.15);
  }

  play(shot: number, cue: number) {
    if (!this.stopped) CUES[shot]?.[cue]?.[1](this);
  }

  stop(fadeSeconds: number) {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.ctx.currentTime;
    this.rain.gain.cancelScheduledValues(now);
    this.rain.gain.setTargetAtTime(0, now, 0.1);
    this.bus.gain.setTargetAtTime(0, now + fadeSeconds * 0.4, fadeSeconds * 0.15);
    this.rainSource.stop(now + fadeSeconds);
    this.rainSource.onended = () => this.bus.disconnect();
  }

  /** A low brass note with a slow attack. */
  horn(midi: number, seconds: number, volume = 0.1, pan = 0, delay = 0) {
    const { ctx } = this, start = ctx.currentTime + delay, base = 440 * 2 ** ((midi - 69) / 12);
    const filter = ctx.createBiquadFilter(), gain = ctx.createGain(), panner = ctx.createStereoPanner?.();
    filter.type = 'lowpass';
    filter.frequency.value = 950;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.22, seconds / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    filter.connect(gain);
    if (panner) {
      panner.pan.value = pan;
      gain.connect(panner);
    }
    (panner ?? gain).connect(this.lanes.music);
    for (const [ratio, type, level] of [[1, 'sawtooth', 0.5], [1.003, 'sawtooth', 0.4], [0.5, 'triangle', 0.8]] as const) {
      const voice = ctx.createOscillator(), mix = ctx.createGain();
      voice.type = type;
      voice.frequency.value = base * ratio;
      mix.gain.value = level;
      voice.connect(mix);
      mix.connect(filter);
      voice.start(start);
      voice.stop(start + seconds + 0.05);
    }
  }

  chord(midis: number[], seconds: number, volume: number) {
    midis.forEach((midi, index) => this.horn(midi, seconds, volume, (index - 1.5) * 0.25, index * 0.05));
  }

  call(leader: LeaderCallId, pan: number, volume: number) {
    birdCall({ ...this.lane('voice', volume * 9), defaultPan: pan }, leaderCall(leader));
  }

  slam(frequency: number, pan: number) {
    tone(this.lane('sfx'), frequency, frequency * 0.45, 0.5, 'sine', 0.5, pan);
    noise(this.lane('sfx'), 0.28, frequency * 6, 0.5, 0, 0.8, 'lowpass', pan);
  }

  bell() {
    [1180, 1770, 2640].forEach((frequency, index) => tone(this.lane('sfx'), frequency, frequency, 1.4, 'sine', 0.03 / (index + 1), 0.3));
  }

  ticks() {
    [0, 0.12, 0.24].forEach((delay) => tone(this.lane('sfx'), 1900, 1900, 0.03, 'square', 0.03, 0.3, delay));
  }

  /** The Crow steps in: a scrape, and the note falls over. */
  choke() {
    noise(this.lane('sfx'), 0.12, 900, 0.3, 0, 1, 'bandpass', 0.2);
    tone(this.lane('sfx'), 180, 60, 0.5, 'triangle', 0.2, 0.2);
  }

  breath() { noise(this.lane('voice'), 0.7, 1500, 0.05, 0, 1); }
  wingbeat() { noise(this.lane('sfx'), 0.5, 500, 0.5, 0, 0.7); }

  private lane(name: Lane, sfxVolume = 1): SynthContext {
    return { ctx: this.ctx, master: this.lanes[name], sfxVolume };
  }

  private noiseBuffer(seconds: number, channels: number, shape: (p: number) => number) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(channels, length, this.ctx.sampleRate);
    for (let channel = 0; channel < channels; channel += 1) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * shape(i / length);
    }
    return buffer;
  }
}

type Cue = readonly [at: number, play: (score: FilmScore) => void];

/** One list per shot. The leap and title carry the menu theme's ii-V-I in D. */
export const CUES: readonly (readonly Cue[])[] = [
  [[0.9, (s) => s.horn(48, 2.6)], [2.3, (s) => s.horn(55, 3)]],
  [[0.3, (s) => s.horn(57, 2.6, 0.09, -0.2)], [1.7, (s) => s.ticks()]],
  [[0.3, (s) => s.horn(59, 2.6, 0.09)], [1.7, (s) => s.bell()]],
  [[0.2, (s) => s.horn(60, 0.95, 0.12, -0.3)], [1.1, (s) => s.choke()]],
  [[0, (s) => s.slam(92, 0.7)], [0.65, (s) => s.slam(78, 0.25)], [1.3, (s) => s.slam(66, -0.25)], [1.95, (s) => s.slam(52, -0.7)]],
  [],
  [[0.8, (s) => s.breath()]],
  [[0, (s) => s.call('fledgling', 0, 1.1)]],
  [[0.3, (s) => s.call('fledgling', -0.4, 0.16)], [0.9, (s) => s.call('fledgling', -0.8, 0.05)]],
  [[0, (s) => s.call('spark_caller', 0.6, 1)], [1.15, (s) => s.call('talon', 0.2, 0.75)],
    [2.3, (s) => s.call('tidewarden', -0.3, 1.3)], [3.45, (s) => s.call('roostkeeper', -0.7, 1)]],
  [[0.2, (s) => s.call('fledgling', 0.5, 0.5)], [0.5, (s) => s.call('spark_caller', 0.3, 0.5)], [0.8, (s) => s.call('talon', -0.1, 0.35)],
    [1.1, (s) => s.call('tidewarden', -0.4, 0.8)], [1.4, (s) => s.call('roostkeeper', -0.7, 0.5)], [2.2, (s) => s.horn(38, 2.6, 0.2, 0.6)]],
  [[0, (s) => { s.wingbeat(); s.chord([52, 55, 59, 62], 2.2, 0.055); }], [1.6, (s) => s.chord([57, 61, 64, 67], 3, 0.06)]],
  [[1.2, (s) => { s.chord([50, 54, 57, 61], 3.8, 0.075); s.horn(38, 3.7, 0.14); }]],
];
