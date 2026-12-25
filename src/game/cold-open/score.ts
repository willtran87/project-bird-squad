import { leaderCall, type LeaderCallId } from '../audio-events';
import { birdCall, noise, tone, type SynthContext } from '../audio-voices';
import { BLOWS, FINAL_BLOW, FIRST_BLOW, LANDINGS, SHOTS } from './film';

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

  /** A soft bed under the horns: slow in, slow out. */
  pad(midis: number[], seconds: number, volume: number) {
    const { ctx } = this, now = ctx.currentTime, filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.linearRampToValueAtTime(1100, now + seconds * 0.5);
    filter.frequency.linearRampToValueAtTime(420, now + seconds);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + seconds * 0.4);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    filter.connect(gain);
    gain.connect(this.lanes.music);
    for (const midi of midis) for (const detune of [-6, 6]) {
      const voice = ctx.createOscillator();
      voice.type = 'triangle';
      voice.frequency.value = 440 * 2 ** ((midi - 69) / 12);
      voice.detune.value = detune;
      voice.connect(filter);
      voice.start(now);
      voice.stop(now + seconds);
    }
  }

  call(leader: LeaderCallId, pan: number, volume: number) {
    birdCall({ ...this.lane('voice', volume * 16), defaultPan: pan }, leaderCall(leader));
  }

  slam(frequency: number, pan: number) {
    tone(this.lane('sfx'), frequency, frequency * 0.45, 0.5, 'sine', 0.36, pan);
    noise(this.lane('sfx'), 0.28, frequency * 6, 0.36, 0, 0.8, 'lowpass', pan);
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

  /** A war drum: deep, short, and off the walls. */
  drum(volume: number, frequency = 74) {
    tone(this.lane('sfx'), frequency, frequency * 0.5, 0.26, 'sine', volume);
    noise(this.lane('sfx'), 0.05, 420, volume * 0.5, 0, 0.9);
  }

  /** Wings folded, coming fast. */
  dash(volume: number, pan: number) { noise(this.lane('sfx'), 0.3, 1500, volume, 0, 0.8, 'bandpass', pan); }

  /** A blow lands: crack, body, and the air going out. */
  blow(weight: number, pan: number) {
    noise(this.lane('sfx'), 0.05, 3200, 0.2 * weight, 0, 0.8, 'bandpass', pan);
    noise(this.lane('sfx'), 0.3, 700, 0.42 * weight, 0, 0.7, 'lowpass', pan);
    tone(this.lane('sfx'), 150, 46, 0.32, 'sine', 0.34 * weight, pan);
    tone(this.lane('sfx'), 330, 110, 0.12, 'square', 0.03 * weight, pan);
  }

  /** The last lamp falters. */
  wane(volume: number) { tone(this.lane('sfx'), 210, 140, 0.35, 'triangle', volume, -0.5); }
  breath() { noise(this.lane('voice'), 0.7, 1500, 0.05, 0, 1); }
  /** Wings folding. */
  flutter(volume: number, pan: number) { [0, 0.09, 0.17].forEach((delay, i) => noise(this.lane('sfx'), 0.08, 900 - i * 160, volume * (1 - i * 0.25), delay, 0.7, 'bandpass', pan)); }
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

/** Who lands each blow, how loud they call, and the chord it adds to. */
const STRIKERS = [['talon', 0.5, 50], ['tidewarden', 0.9, 53], ['spark_caller', 0.6, 57], ['roostkeeper', 0.65, 60]] as const;
/** Who settles on the ledge when, how loud they say so, their note and their side. */
const SETTLERS = [[LANDINGS.heron, 'tidewarden', 0.22, 54, 0.4], [LANDINGS.roller, 'spark_caller', 0.14, 59, 0.2], [LANDINGS.weaver, 'roostkeeper', 0.16, 62, 0], [LANDINGS.shrike, 'talon', 0.1, 66, 0.6]] as const;
const inOrder = (cues: Cue[]) => cues.sort((a, b) => a[0] - b[0]);

/** One list per shot. The leap and title carry the menu theme's ii-V-I in D. */
export const CUES: readonly (readonly Cue[])[] = [
  [[0, (s) => s.pad([48, 55, 64], 7, 0.014)], [0.9, (s) => s.horn(48, 2.6, 0.14)], [2.3, (s) => s.horn(55, 3, 0.15)]],
  [[0, (s) => s.pad([45, 52, 60], 5, 0.015)], [0.3, (s) => s.horn(57, 2.6, 0.13, -0.2)], [1.7, (s) => s.ticks()]],
  [[0, (s) => s.pad([43, 50, 59], 4.4, 0.017)], [0.3, (s) => s.horn(59, 2.6, 0.14)], [1.7, (s) => s.bell()]],
  [[0.2, (s) => s.horn(60, 0.95, 0.2, -0.3)], [1.1, (s) => s.choke()]],
  [[0, (s) => s.slam(92, 0.7)], [0.65, (s) => s.slam(78, 0.25)], [1.3, (s) => s.slam(66, -0.25)], [1.95, (s) => s.slam(52, -0.7)]],
  [[3.25, (s) => s.wane(0.05)], [3.8, (s) => s.wane(0.09)]],
  [[0.8, (s) => s.breath()]],
  [[0, (s) => { s.call('fledgling', 0, 1.3); s.pad([50, 57, 62], 3.4, 0.032); }]],
  [[0.3, (s) => s.call('fledgling', -0.4, 0.16)], [0.9, (s) => s.call('fledgling', -0.8, 0.05)]],
  // Each answer adds a note to the chord the film ends on.
  [[0, (s) => { s.call('spark_caller', 0.6, 1); s.horn(50, 5, 0.12, 0.5); }], [1.15, (s) => { s.call('talon', 0.2, 0.75); s.horn(57, 4, 0.12, 0.2); }],
    [2.3, (s) => { s.call('tidewarden', -0.3, 1.3); s.horn(62, 3, 0.11, -0.2); }], [3.45, (s) => { s.call('roostkeeper', -0.7, 1); s.horn(66, 2.4, 0.11, -0.5); }]],
  [[0, (s) => s.pad([50, 57, 62, 66], 4.4, 0.013)], [0.2, (s) => s.call('fledgling', 0.5, 0.5)], [0.5, (s) => s.call('spark_caller', 0.3, 0.5)], [0.8, (s) => s.call('talon', -0.1, 0.35)],
    [1.1, (s) => s.call('tidewarden', -0.4, 0.8)], [1.4, (s) => s.call('roostkeeper', -0.7, 0.5)], [2.2, (s) => s.horn(38, 2.6, 0.2, 0.6)]],
  // The fight: drums from the first wing, and every blow on its picture.
  inOrder([[0, (s) => { s.horn(38, 2.8, 0.2, 0.5); s.horn(39, 2.6, 0.11, 0.6); }], ...[0.7, 0.95, 1.2, 1.9, 2.1, 2.3, 2.5].map((at, i): Cue => [at, (s) => s.drum(0.2 + i * 0.03)]),
    ...[0.72, 1.15, 1.5].map((at, i): Cue => [at, (s) => s.dash(0.16, 0.5 - i * 0.4)]), [FIRST_BLOW[0], (s) => { s.blow(1.1, -0.2); s.call('fledgling', -0.3, 0.4); }]]),
  inOrder([[0, (s) => { s.horn(38, 2.6, 0.2); s.horn(45, 2.6, 0.13); }], ...Array.from({ length: 13 }, (_, i): Cue => [0.02 + i * 0.27, (s) => s.drum(i % 4 ? 0.17 : 0.3, i % 4 ? 86 : 70)]),
    ...BLOWS.flatMap(([at, x], i): Cue[] => { const pan = x / 320 - 1, [name, loud, midi] = STRIKERS[i]; return [[at - 0.2, (s) => s.dash(0.13, pan - 0.5)], [at, (s) => { s.blow(0.8, pan); s.call(name, pan, loud); s.horn(midi, 1.5, 0.17, pan); }]]; }),
    [2.45, (s) => { s.horn(34, 1.5, 0.26, 0.5); s.horn(40, 1.4, 0.14, 0.6); }], [3.25, (s) => { s.dash(0.24, 0); s.call('fledgling', -0.3, 1); }],
    [FINAL_BLOW[0], (s) => { s.blow(1.7, 0); s.slam(58, 0); s.chord([45, 52, 57, 61], 1.6, 0.13); }]]),
  // The quiet after: one held chord, and nobody has to shout to be heard.
  [[0.35, (s) => s.pad([45, 52, 57, 64], 4.6, 0.02)], [0.9, (s) => s.flutter(0.1, -0.1)], [2, (s) => s.flutter(0.12, -0.2)], [2.3, (s) => s.call('fledgling', -0.2, 0.16)]],
  // They land one at a time, each with a word and a note, and the sun comes up on the chord.
  inOrder([[0, (s) => { s.flutter(0.2, -0.3); s.pad([43, 50, 59], 5.4, 0.02); }], ...SETTLERS.map(([at, name, loud, midi, pan]): Cue => [at, (s) => { s.flutter(0.16, pan); s.call(name, pan, loud); s.horn(midi, 3.4, 0.07, pan); }]),
    [2.9, (s) => { s.horn(47, 3.2, 0.12); s.pad([59, 62, 66, 71], 4, 0.02); }], [3.5, (s) => s.call('fledgling', -0.3, 0.3)]]),
  [[0, (s) => { s.wingbeat(); s.chord([52, 55, 59, 62], 2.2, 0.12); }], [1.6, (s) => s.chord([57, 61, 64, 67], 3, 0.125)]],
  [[1.2, (s) => { s.chord([50, 54, 57, 61], 3.8, 0.13); s.pad([62, 66, 69], 4.6, 0.018); s.horn(38, 3.7, 0.15); }]],
];
