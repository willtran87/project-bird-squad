import { test, expect } from '@playwright/test';
import { formatEffects } from '../src/game/shared/effect-text';
import { readableHandRules, fitHandRules, wrapHandRules, compactHandRules, fitDeferredHandRules } from '../src/game/battle/hand-rule-summary';

/** Card effects as the hand receives them. */
const rules = (effects: string[]) => readableHandRules(effects.map(effect => formatEffects([effect])));

test('hand rules preserve ordered live conditions and explicit targets/spending', () => {
  const source = ['damage(target, 3)', 'if hasResonance then spendResonance(1)', 'if spentResonance then damagePierce(target, 2)',
    'if hasResonance then damage(target, 2)', 'if noResonance then draw(1)', 'if firstPlayedThisCombat then gainCover(1)', 'damageAll(2)'];
  const text = rules(source);
  expect(text.split('\n')).toEqual([
    'Deal 3 damage.', 'If you have Resonance: Spend 1 Resonance.',
    'If this card spent Resonance: Deal 2 damage, ignoring Cover.',
    'If you have Resonance: Deal 2 damage.',
    'If no Resonance remains and none was spent: Draw 1.',
    'First use this fight: Gain 1 Cover.', 'Deal 2 damage to all enemies.',
  ]);
});

test('hand excerpt never drops a condition or silently truncates an effect', () => {
  const source = 'Deal 3 damage.\nGain 2 Cover.\nFirst use this fight: Draw 1.';
  expect(fitHandRules(source, t => t.length < 48)).toEqual({text:'Deal 3 damage.\nGain 2 Cover.\n+1 more · Inspect', omitted:1});
  expect(fitHandRules(source, () => true)).toEqual({text:source, omitted:0});
  expect(fitHandRules(source, () => true, 2)).toEqual({text:'Deal 3 damage.\nGain 2 Cover.\n+1 more · Inspect', omitted:1});
  expect(fitHandRules('If the previous hit defeated an enemy: Draw 2.', t => t.length < 35))
    .toEqual({text:'Complex effect\nInspect full rules', omitted:1});
});

test('measured wrapping keeps action quantities together without punctuation compression', () => {
  const lines = wrapHandRules('If the target has 2+ Winded: Draw 1.', text => text.length, 18);
  expect(lines.join(' ')).toBe('If the target has 2+ Winded: Draw 1.');
  expect(lines.at(-1)).toContain('Draw 1.');
  expect(lines).not.toContain('1.');
  const paren = wrapHandRules('Draw 1 (if target has 2+ Winded).', text => text.length, 22);
  expect(paren.join(' ')).toBe('Draw 1 (if target has 2+ Winded).');
  expect(paren.join(' ')).not.toContain('Winded )');
  const gain = wrapHandRules('Gain 1 Resonance.', text => text.length, 14);
  expect(gain[0]).toBe('Gain 1');
});

test('hand conditions keep the engine threshold and time scope explicit', () => {
  const cases = [
    ['targetBelowHalf', 'If the target is at half health or less'],
    ['cohesionBelowHalf', 'If the flock is below half Cohesion'],
    ['fullCohesion', 'If the flock has full Cohesion'],
    ['targetIntendsAttack', 'If the target intends to attack'],
    ['targetWinded', 'If the target is Winded'],
    ['windedAtLeast(2)', 'If the target has 2+ Winded'],
    ['resonanceAtLeast(3)', 'If you have 3+ Resonance'],
    ['noCover', 'If the flock has no Cover'],
    ['openSky', 'If the flock is in Open Sky'],
    ['flockSuit(plumes,3)', 'If your flock has 3+ Plumes cards'],
    ['playedSuitThisTurn(quills)', 'If you played Quills this turn'],
    ['defeatsEnemy', 'If the previous hit defeated an enemy'],
    ['isMolting', 'While in Molt'],
  ];
  for (const [condition, expected] of cases) expect(rules([`if ${condition} then draw(1)`])).toBe(`${expected}: Draw 1.`);
});

test('compact face dialect keeps every clause and only groups stable conditions', () => {
  const readable = rules(['gainCover(6)', 'retainHand(1)', 'if fullyBlocksNextAttack then nextTurnDraw(1)']);
  expect(compactHandRules(readable).split('\n')).toEqual(['Gain 6 Cover.', 'Retain 1 card.', 'Draw 1 next turn if next hit fully blocked.']);
  // A run under an unchanging condition shares one heading.
  expect(compactHandRules(rules(['if targetIntendsAttack then draw(1)', 'if targetIntendsAttack then applyWinded(target, 2)'])))
    .toBe('If target attacks: Draw 1; apply 2 Winded.');
  // A clause that can change its own predicate never merges with the next.
  expect(compactHandRules(rules(['if hasResonance then spendResonance(1)', 'if hasResonance then damage(target, 2)'])).split('\n'))
    .toEqual(['Spend 1 Resonance if Resonance.', 'Deal 2 damage if Resonance.']);
  // Only later-resolving clauses may ever yield to Inspect.
  const source = 'Gain 6 Cover.\nRetain 1 card.\nDraw 1 next turn if next hit fully blocked.';
  expect(fitDeferredHandRules(source, t => t.split('\n').length <= 3))
    .toEqual({ text: 'Gain 6 Cover.\nRetain 1 card.\n+1 later · Inspect', omitted: 1 });
  expect(fitDeferredHandRules('Deal 3 damage.\nGain 2 Cover.\nDraw 1.', () => false)).toBeUndefined();
});
