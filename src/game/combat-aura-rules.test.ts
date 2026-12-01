import { describe, expect, it } from 'vitest';
import {
  enemyIntentExtras,
  enemyWardState,
  evaluateCardConditionGem,
  flowCrownRiskState,
  roostSealState,
  routeNodePulseAccent,
  skyCanopyState,
  snagWireState,
  suitConstellationState,
  targetPreviewCues,
  waymarkCometColor,
} from './combat-aura-rules';

describe('combat aura diegetic rules', () => {
  it('classifies enemy cover ward as intact, chipped, or shattered (#1)', () => {
    expect(enemyWardState(0, 0)).toBe('none');
    expect(enemyWardState(6, undefined)).toBe('intact');
    expect(enemyWardState(6, 6)).toBe('intact');
    expect(enemyWardState(6, 2)).toBe('chip');
    expect(enemyWardState(6, 0)).toBe('shatter');
  });

  it('classifies flow crown fracture vs locked protection (#2)', () => {
    expect(flowCrownRiskState(0, { total: 8, hpLoss: 4 })).toBe('calm');
    expect(flowCrownRiskState(3, { total: 8, hpLoss: 2 })).toBe('fracture');
    expect(flowCrownRiskState(3, { total: 8, hpLoss: 0 })).toBe('locked');
    expect(flowCrownRiskState(3, { total: 0, hpLoss: 0 })).toBe('calm');
  });

  it('evaluates dormant vs primed conditional card gems (#3)', () => {
    expect(evaluateCardConditionGem(['damage(enemy, 4)'], 0, 0, false, () => false)).toBe('none');
    expect(evaluateCardConditionGem(
      ['spendResonance(1)', 'if spentResonance then damage(enemy, 2)'],
      0, 0, false, () => false,
    )).toBe('dormant');
    expect(evaluateCardConditionGem(
      ['spendResonance(1)', 'if spentResonance then damage(enemy, 2)'],
      1, 0, false, () => false,
    )).toBe('primed');
    expect(evaluateCardConditionGem(
      ['damage(enemy, 3)', 'if targetWinded then draw(1)'],
      0, 1, false, (c) => c === 'targetWinded',
    )).toBe('primed');
    expect(evaluateCardConditionGem(['windedBurst(3)'], 0, 0, false, () => false)).toBe('dormant');
    expect(evaluateCardConditionGem(['windedBurst(3)'], 0, 2, false, () => false)).toBe('primed');
  });

  it('detects lethal and boss phase-break target previews (#4)', () => {
    expect(targetPreviewCues({ hpBefore: 8, hpAfter: 0, maxHp: 20, defeated: true }, undefined, 'e1'))
      .toEqual({ lethal: true, phaseBreak: false });
    expect(targetPreviewCues({ hpBefore: 30, hpAfter: 20, maxHp: 50, defeated: false }, 'boss1', 'boss1'))
      .toEqual({ lethal: false, phaseBreak: true });
  });

  it('classifies Roost seal and Open Sky canopy / overextension cues (#5, #6)', () => {
    expect(roostSealState({ hpLoss: 0, afterHp: 30 })).toBe('safe');
    expect(roostSealState({ hpLoss: 4, afterHp: 12 })).toBe('caution');
    expect(roostSealState({ hpLoss: 12, afterHp: 0 })).toBe('lethal');

    expect(skyCanopyState(true, 0, 2, 4, false)).toEqual({ canopy: 'exposed', overextendWarn: false });
    expect(skyCanopyState(true, 1, 2, 4, true)).toEqual({ canopy: 'sheltered', overextendWarn: false });
    expect(skyCanopyState(false, 0, 3, 4, true)).toEqual({ canopy: 'none', overextendWarn: true });
  });

  it('tracks snag neutralization, enemy intent extras, suit constellation, waymark colors, and route accents (#8, #9, #10, #12, #13)', () => {
    expect(snagWireState(false, undefined, 0)).toBe('none');
    expect(snagWireState(true, ['if noCover then damageFlock(3)'], 0)).toBe('active');
    expect(snagWireState(true, ['if noCover then damageFlock(3)'], 4)).toBe('neutralized');

    expect(enemyIntentExtras(['damage(flock, 3)', 'damage(flock, 3)', 'applyPoison(2)'], 2))
      .toEqual({ hits: 2, hybrid: 'fouled', charged: true });

    expect(suitConstellationState(new Set(['plumes', 'quills', 'basins']), new Set(['nests'])))
      .toEqual({ lit: ['plumes', 'quills', 'basins'], missingPlayable: 'nests', complete: false });

    expect(waymarkCometColor(['gainCover(4)'])).toBe(0x76dcff);
    expect(waymarkCometColor(['damageAll(3)'])).toBe(0xff7a68);
    expect(waymarkCometColor(['heal(2)'])).toBe(0x7ee6a8);
    expect(waymarkCometColor(['gainWingbeat(1)'])).toBe(0xffd275);

    expect(routeNodePulseAccent('basin', 0.4, 20)).toBe(0x7ee6a8);
    expect(routeNodePulseAccent('market', 0.9, 80)).toBe(0xf2c97d);
    expect(routeNodePulseAccent('rival', 0.9, 20)).toBe(0xff8a6b);
  });
});
