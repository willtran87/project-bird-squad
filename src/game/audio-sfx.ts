import { budgetFor } from './audio-cue-budget';
import { impactScale, leaderCall, type LeaderCallId } from './audio-events';
import {
  birdCall, chord, coverAbsorb, coverBreak, impact, metalTap, noise, paperDiscard, paperDraw, paperShuffle, stinger,
  tone, uiCancel, uiClick, voiceState, woodKnock,
} from './audio-voices';

export { playAudioEvent } from './audio-voices';
export { audioDuck } from './audio-events';

export type SynthAudioCue =
  | 'flockSparrow' | 'flockChorus' | 'flockShrike' | 'flockHeron' | 'flockWeaver' | 'flockJackdaw' | 'rooftopAir' | 'canalAir' | 'spireAir' | 'roostAir'
  | 'spireAnswer'
  | 'spireBroadcast'
  | 'spireRepair'
  | 'canalBell'
  | 'canalSurge'
  | 'canalRepair'
  | 'confirm'
  | 'close'
  | 'locked'
  | 'route'
  | 'routeChoice'
  | 'districtAdvance'
  | 'profileRecord'
  | 'objectiveComplete'
  | 'objectiveMissed'
  | 'marketPurchase'
  | 'encounter'
  | 'supplyUse'
  | 'satchelOpen'
  | 'curioOpen'
  | 'folioFan'
  | 'spend'
  | 'attack'
  | 'heavyAttack'
  | 'hitConfirm'
  | 'playerCommitment'
  | 'coverBlock'
  | 'block'
  | 'cover'
  | 'heal'
  | 'enemyHeal'
  | 'enemyCover'
  | 'coverBreak'
  | 'draw'
  | 'discard'
  | 'shuffle'
  | 'drain'
  | 'flow'
  | 'moltPower'
  | 'cleanse'
  | 'bank'
  | 'threat'
  | 'enemyCommitment'
  | 'formation'
  | 'turn'
  | 'roostHandoff'
  | 'playerTurnRally'
  | 'reward'
  | 'victory'
  | 'victoryFanfare'
  | 'defeat';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const FLOCK_CALLS: Record<string, LeaderCallId> = {
  flockSparrow: 'fledgling', flockChorus: 'spark_caller', flockShrike: 'talon',
  flockHeron: 'tidewarden', flockWeaver: 'roostkeeper', flockJackdaw: 'jackdaw',
};

export function playAudioCue(
  ctx: AudioContext,
  master: GainNode,
  sfxVolume: number,
  cue: SynthAudioCue,
  intensity = 1,
) {
  const state = voiceState(ctx);
  const nowMs = ctx.currentTime * 1000;
  // A turn boundary restarts the rising pitch of consecutive card plays.
  if (cue === 'turn' || cue === 'playerTurnRally') state.ladder.reset();
  // A damage-scaled `hit.impact` event in the same tick already voiced this blow.
  if ((cue === 'attack' || cue === 'heavyAttack') && nowMs - state.impactAtMs < 30) return false;
  if (!budgetFor(ctx).accepts(cue, nowMs)) return false;
  const audio = { ctx, master, sfxVolume: sfxVolume * clamp(intensity, 0.45, 1.8) };
  switch (cue) {
    // Stylised leader signatures: chirp, trill and caw shapes, not recordings.
    case 'flockSparrow': case 'flockChorus': case 'flockShrike': case 'flockHeron': case 'flockWeaver': case 'flockJackdaw':
      birdCall(audio, leaderCall(FLOCK_CALLS[cue]));
      break;
    case 'rooftopAir':
      noise(audio, .65, 280, .004);
      tone(audio, 64, 39, .78, 'triangle', .009, -.54);
      break;
    case 'canalAir':
      noise(audio, .8, 180, .004);
      tone(audio, 520, 780, .14, 'sine', .007, .52);
      break;
    case 'spireAir':
      noise(audio, .7, 620, .003);
      tone(audio, 1480, 1420, .3, 'sine', .006, -.52);
      break;
    case 'roostAir':
      noise(audio, 1.1, 360, .003);
      tone(audio, 310, 210, .52, 'triangle', .007, .54);
      break;
    case 'spireAnswer':
      tone(audio, 740, 760, .14, 'sine', .010, -.3);
      tone(audio, 1110, 1080, .24, 'sine', .008, .3);
      break;
    case 'spireBroadcast':
      noise(audio, .18, 650, .012);
      tone(audio, 185, 370, .25, 'triangle', .012);
      break;
    case 'spireRepair':
      chord(audio, [370, 554, 740], .25, 'triangle', .011);
      break;
    case 'canalBell':
      tone(audio, 660, 658, .22, 'sine', .012, -.12);
      tone(audio, 990, 988, .16, 'sine', .008, .12);
      break;
    case 'canalSurge':
      noise(audio, .24, 380, .015);
      tone(audio, 110, 165, .26, 'triangle', .014);
      break;
    case 'canalRepair':
      chord(audio, [330, 440, 660], .3, 'triangle', .012);
      noise(audio, .045, 1200, .006);
      break;
    case 'confirm': uiClick(audio); break;
    case 'close': uiCancel(audio); break;
    case 'locked':
      tone(audio, 145, 118, 0.13, 'triangle', 0.026);
      break;
    case 'route':
      chord(audio, [220, 330, 440], 0.16, 'triangle', 0.018);
      break;
    case 'routeChoice': woodKnock(audio); break;
    case 'districtAdvance':
      noise(audio, 0.06, 1720, 0.012);
      tone(audio, 220, 340, 0.14, 'triangle', 0.014, -0.12);
      tone(audio, 440, 760, 0.16, 'sine', 0.016, 0.04);
      break;
    case 'profileRecord':
      noise(audio, 0.035, 1280, 0.008);
      tone(audio, 250, 360, 0.12, 'triangle', 0.012, -0.1);
      tone(audio, 500, 760, 0.15, 'sine', 0.014, 0.08);
      break;
    case 'objectiveComplete':
      noise(audio, 0.04, 1760, 0.009);
      tone(audio, 330, 520, 0.11, 'triangle', 0.013, -0.12);
      tone(audio, 660, 990, 0.14, 'sine', 0.015, 0.08);
      break;
    case 'objectiveMissed':
      noise(audio, 0.035, 620, 0.007);
      tone(audio, 360, 250, 0.13, 'triangle', 0.012, -0.1);
      tone(audio, 240, 165, 0.16, 'sine', 0.009, 0.12);
      break;
    case 'marketPurchase':
      metalTap(audio);
      tone(audio, 720, 980, 0.1, 'sine', 0.01, 0.1, 0.05);
      break;
    case 'satchelOpen':
      noise(audio, 0.065, 580, 0.012);
      woodKnock(audio);
      break;
    case 'curioOpen':
      tone(audio, 540, 820, 0.11, 'sine', 0.011, -0.08);
      tone(audio, 1080, 1240, 0.13, 'triangle', 0.008, 0.08, 0.02);
      break;
    case 'folioFan':
      paperDraw(audio, 2);
      break;
    case 'encounter':
      noise(audio, 0.055, 1320, 0.013);
      tone(audio, 164, 246, 0.16, 'sawtooth', 0.014, -0.14);
      tone(audio, 328, 492, 0.14, 'triangle', 0.011, 0.1);
      tone(audio, 720, 540, 0.1, 'sine', 0.007, 0.18);
      break;
    case 'supplyUse':
      noise(audio, 0.055, 1860, 0.014);
      tone(audio, 260, 390, 0.1, 'triangle', 0.012, -0.14);
      tone(audio, 520, 880, 0.12, 'sine', 0.017, 0.08);
      tone(audio, 1180, 760, 0.08, 'triangle', 0.01, 0.16);
      break;
    case 'spend':
      noise(audio, 0.045, 1560, 0.01);
      tone(audio, 720, 460, 0.09, 'triangle', 0.016, -0.1);
      tone(audio, 1040, 760, 0.07, 'sine', 0.01, 0.14);
      break;
    // Without a `hit.impact` event the blow falls back to a fixed light or heavy share.
    case 'attack': impact(audio, impactScale(12, 100)); break;
    case 'heavyAttack': impact(audio, impactScale(42, 100)); break;
    case 'hitConfirm':
      noise(audio, 0.055, 1780, 0.018);
      tone(audio, 610, 940, 0.08, 'triangle', 0.016, -0.08);
      tone(audio, 1220, 680, 0.07, 'sine', 0.01, 0.14);
      break;
    case 'playerCommitment':
      noise(audio, 0.052, 1620, 0.013);
      tone(audio, 360, 620, 0.14, 'triangle', 0.017, -0.12);
      tone(audio, 720, 1180, 0.12, 'sine', 0.014, 0.08);
      tone(audio, 1080, 760, 0.08, 'triangle', 0.008, 0.16);
      break;
    case 'coverBlock': case 'block': coverAbsorb(audio); break;
    case 'cover':
      chord(audio, [196, 247, 330], 0.12, 'triangle', 0.014);
      break;
    case 'heal':
      chord(audio, [330, 495, 660], 0.18, 'sine', 0.014);
      break;
    case 'enemyHeal':
      noise(audio, 0.07, 980, 0.014);
      tone(audio, 260, 390, 0.15, 'triangle', 0.014, -0.1);
      tone(audio, 620, 460, 0.1, 'sawtooth', 0.009, 0.12);
      break;
    case 'enemyCover':
      noise(audio, 0.08, 740, 0.018);
      tone(audio, 190, 150, 0.13, 'square', 0.014, -0.08);
      tone(audio, 410, 290, 0.09, 'triangle', 0.01, 0.12);
      break;
    case 'coverBreak': coverBreak(audio); break;
    case 'draw': paperDraw(audio); break;
    case 'discard': paperDiscard(audio); break;
    case 'shuffle': paperShuffle(audio); break;
    case 'drain':
      noise(audio, 0.1, 760, 0.024);
      tone(audio, 420, 148, 0.16, 'triangle', 0.026, -0.08);
      tone(audio, 760, 210, 0.08, 'sine', 0.012, 0.14);
      break;
    case 'flow':
      tone(audio, 380, 620, 0.12, 'sine', 0.02, -0.08);
      tone(audio, 760, 1040, 0.1, 'triangle', 0.012, 0.12);
      noise(audio, 0.05, 1450, 0.01);
      break;
    case 'moltPower':
      noise(audio, 0.055, 2140, 0.009);
      tone(audio, 310, 540, 0.11, 'triangle', 0.014, -0.12);
      tone(audio, 620, 930, 0.13, 'sine', 0.013, 0.1);
      tone(audio, 1240, 880, 0.07, 'triangle', 0.007, 0.18);
      break;
    case 'cleanse':
      noise(audio, 0.06, 1900, 0.012);
      tone(audio, 520, 860, 0.14, 'sine', 0.018, -0.08);
      tone(audio, 1040, 720, 0.09, 'triangle', 0.011, 0.14);
      break;
    case 'bank':
      tone(audio, 260, 420, 0.13, 'triangle', 0.016, -0.12);
      tone(audio, 520, 780, 0.11, 'sine', 0.014, 0.08);
      noise(audio, 0.045, 1320, 0.008);
      break;
    case 'threat':
      noise(audio, 0.08, 620, 0.02);
      tone(audio, 180, 120, 0.15, 'sawtooth', 0.018, -0.12);
      tone(audio, 420, 250, 0.1, 'triangle', 0.012, 0.14);
      break;
    case 'enemyCommitment':
      noise(audio, 0.07, 920, 0.018);
      tone(audio, 210, 96, 0.18, 'sawtooth', 0.02, -0.14);
      tone(audio, 520, 270, 0.12, 'triangle', 0.012, 0.12);
      tone(audio, 880, 410, 0.08, 'sine', 0.007, 0.18);
      break;
    case 'formation':
      noise(audio, 0.055, 1560, 0.012);
      tone(audio, 260, 420, 0.13, 'triangle', 0.015, -0.12);
      tone(audio, 520, 880, 0.16, 'sine', 0.014, 0.1);
      tone(audio, 1040, 760, 0.11, 'triangle', 0.008, 0.16);
      break;
    case 'turn':
      tone(audio, 250, 390, 0.11, 'triangle', 0.022);
      break;
    case 'roostHandoff':
      noise(audio, 0.08, 1180, 0.016);
      tone(audio, 196, 330, 0.16, 'triangle', 0.018, -0.12);
      tone(audio, 392, 620, 0.12, 'sine', 0.014, 0.08);
      tone(audio, 784, 520, 0.1, 'triangle', 0.009, 0.16);
      break;
    case 'playerTurnRally':
      noise(audio, 0.045, 1840, 0.01);
      tone(audio, 330, 520, 0.14, 'triangle', 0.016, -0.12);
      tone(audio, 660, 1040, 0.16, 'sine', 0.015, 0.08);
      tone(audio, 990, 780, 0.1, 'triangle', 0.009, 0.16);
      break;
    case 'reward': stinger(audio, 'reward'); break;
    case 'victory':
      chord(audio, [330, 415, 554, 659], 0.52, 'sine', 0.02);
      break;
    case 'victoryFanfare': stinger(audio, 'victory'); break;
    case 'defeat': stinger(audio, 'defeat'); break;
    default: {
      const exhaustiveCue: never = cue;
      return exhaustiveCue;
    }
  }
  return true;
}
