/**
 * Procedural room reverb, one acoustic space per district. The impulse response
 * is generated, not recorded: stereo noise that falls 60 dB over the room's
 * decay time, darkens as it fades, and opens with a few discrete early echoes
 * (a tight alley slapback through to a late canyon return). One shared
 * ConvolverNode per output sits behind a send that music and voices feed.
 */

export interface SpaceProfile {
  id: 'alley' | 'canal' | 'spire' | 'canyon';
  /** Time for the tail to fall 60 dB. */
  seconds: number;
  preDelayS: number;
  /** 0 keeps the tail bright; 1 closes it to a dull rumble by the end. */
  damping: number;
  /** Early reflections: [delayS, gain]. */
  taps: ReadonlyArray<readonly [number, number]>;
  /** Send return level. */
  wet: number;
  /** Faint resonant ring (Hz) for hard metal rooms. */
  ring?: number;
}

export const SPACES: readonly SpaceProfile[] = [
  // Rooftop Blocks: brick alley, quick slapback off the facing wall.
  { id: 'alley', seconds: 0.55, preDelayS: 0.004, damping: 0.55, taps: [[0.031, 0.5], [0.067, 0.32], [0.112, 0.18]], wet: 0.16 },
  // Canal Markets: wet stone and water under the bridges.
  { id: 'canal', seconds: 1.35, preDelayS: 0.012, damping: 0.35, taps: [[0.023, 0.3], [0.051, 0.22]], wet: 0.22 },
  // Signal Spires: steel lattice that rings faintly.
  { id: 'spire', seconds: 1.6, preDelayS: 0.018, damping: 0.2, taps: [[0.041, 0.28], [0.083, 0.2]], wet: 0.2, ring: 1180 },
  // High Roost: open canyon between towers, a late first echo and a long dark tail.
  { id: 'canyon', seconds: 2.2, preDelayS: 0.045, damping: 0.6, taps: [[0.16, 0.34], [0.31, 0.16]], wet: 0.26 },
];

const pick = (district: number) => Math.max(0, Math.min(3, Math.floor(Number.isFinite(district) ? district : 0)));

export const spaceProfile = (district: number) => SPACES[pick(district)];

/** Fills one channel per array. `rand` returns -1..1; channels decorrelate through it and the tap offsets. */
export function fillImpulse(channels: Float32Array[], sampleRate: number, space: SpaceProfile, rand = () => Math.random() * 2 - 1) {
  const pre = Math.floor(space.preDelayS * sampleRate);
  channels.forEach((data, channel) => {
    let low = 0;
    let decay = 1;
    const fall = Math.pow(10, -3 / (space.seconds * sampleRate));
    for (let index = pre; index < data.length; index += 1) {
      const t = (index - pre) / sampleRate;
      // A one-pole low-pass that closes as the tail decays.
      low += (rand() - low) * (1 - 0.9 * space.damping * Math.min(1, t / space.seconds));
      data[index] = decay * (low + (space.ring ? 0.12 * Math.sin(6.2832 * space.ring * t + channel) : 0));
      decay *= fall;
    }
    for (const [at, gain] of space.taps) {
      const index = pre + Math.floor((at + channel * 0.0037) * sampleRate);
      if (index < data.length) data[index] += channel ? -gain : gain;
    }
  });
}

let currentDistrict = 0;

/** Which district's room (and score) the audio is in; set by the music, the ambience bed and boss entrances. */
export function setSpaceDistrict(district: number) {
  currentDistrict = pick(district);
}

export const spaceDistrict = () => currentDistrict;

interface Room { district: number; input: GainNode; wet?: GainNode; convolver?: ConvolverNode }

const rooms = new WeakMap<object, Room>();

/**
 * The shared reverb send in front of `out`, built lazily and rebuilt (crossfaded)
 * when the district changes. Undefined where ConvolverNode is unavailable, so
 * every caller stays dry rather than failing.
 */
export function spaceSend(ctx: AudioContext, out: AudioNode): AudioNode | undefined {
  if (typeof ctx.createConvolver !== 'function') return undefined;
  let room = rooms.get(out);
  if (!room) rooms.set(out, room = { district: -1, input: ctx.createGain() });
  if (room.district !== currentDistrict) {
    const space = SPACES[currentDistrict];
    const now = ctx.currentTime;
    const length = Math.max(1, Math.floor((space.seconds + space.preDelayS) * ctx.sampleRate));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    fillImpulse([buffer.getChannelData(0), buffer.getChannelData(1)], ctx.sampleRate, space);
    const convolver = ctx.createConvolver();
    const wet = ctx.createGain();
    convolver.buffer = buffer;
    wet.gain.setValueAtTime(0.0001, now);
    wet.gain.exponentialRampToValueAtTime(space.wet, now + 0.6);
    room.input.connect(convolver);
    convolver.connect(wet);
    wet.connect(out);
    const { wet: oldWet, convolver: oldConvolver, input } = room;
    if (oldWet && oldConvolver) {
      oldWet.gain.cancelScheduledValues(now);
      oldWet.gain.setValueAtTime(Math.max(0.0001, oldWet.gain.value), now);
      oldWet.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      setTimeout(() => {
        try { input.disconnect(oldConvolver); } catch { /* already gone */ }
        oldConvolver.disconnect();
        oldWet.disconnect();
      }, 900 + space.seconds * 1000);
    }
    Object.assign(room, { district: currentDistrict, wet, convolver });
  }
  return room.input;
}
