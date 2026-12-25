import { test, expect } from '@playwright/test';
import { formatCardRuleGroups } from '../src/game/battle/card-rule-layout';

const plain = (source: string) => formatCardRuleGroups(source).replace(/\u00a0/g, ' ');

test('card rule groups separate conditional bonuses from unconditional effects', () => {
  expect(formatCardRuleGroups('If you played Plumes this turn: Gain 1 Resonance.'))
    .toBe('If you played Plumes this turn:\n›\u00a0Gain 1\u00a0Resonance.');
  expect(plain('If you have Resonance: Deal 2. Deal 2. Gain 1 Resonance.'))
    .toBe('If you have Resonance:\n› Deal 2.\nDeal 2.\nGain 1 Resonance.');
  expect(plain('Deal 3. If the target is Winded: Draw 1. Apply 1 Winded.'))
    .toBe('Deal 3.\nIf the target is Winded:\n› Draw 1.\nApply 1 Winded.');
});

test('only adjacent stable predicates share a header without reordering effects', () => {
  expect(plain('If you played Plumes this turn: Draw 1. If you played Plumes this turn: Gain 1 Resonance.'))
    .toBe('If you played Plumes this turn:\n› Draw 1.\n› Gain 1 Resonance.');
  expect(plain('First use this fight: Draw 1. First use this fight: Gain 1 Wingbeat.'))
    .toBe('First use this fight:\n› Draw 1.\n› Gain 1 Wingbeat.');
  expect(plain('If you played Plumes this turn: Draw 1. Heal 2. If you played Plumes this turn: Gain 1 Resonance.'))
    .toBe('If you played Plumes this turn:\n› Draw 1.\nHeal 2.\nIf you played Plumes this turn:\n› Gain 1 Resonance.');
  expect(plain('If you have Resonance: Spend 1 Resonance. If you have Resonance: Deal 2.'))
    .toBe('If you have Resonance:\n› Spend 1 Resonance.\nIf you have Resonance:\n› Deal 2.');
  expect(plain('If the target is at half health or less: Deal 3. If the target is at half health or less: Draw 1.'))
    .toBe('If the target is at half health or less:\n› Deal 3.\nIf the target is at half health or less:\n› Draw 1.');
});
