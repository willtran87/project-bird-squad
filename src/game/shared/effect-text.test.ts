import { describe, expect, it } from 'vitest';
import { compactEffectGrammar, formatEffects } from './effect-text';

describe('effect text', () => {
  it('names map stops the way the map does', () => {
    expect(formatEffects(['draw(2)', 'if visitedNodeType(signal) then gainResonance(1)'])).toBe('Draw 2. If you visited a Signal: Gain 1 Resonance.');
    expect(formatEffects(['if visitedNodeType(basin) then draw(1)'])).toBe('If you visited a Roost: Draw 1.');
    expect(formatEffects(['if visitedNodeType(street) then draw(1)'])).toBe('If you visited a Street Encounter: Draw 1.');
  });

  it('puts the noun before what it scales with', () => {
    expect(formatEffects(['heal(3 perDiscarded)', 'gainCover(2 perDiscarded)', 'damage(target, 2 perWinded)', 'gainCover(2 perCover)']))
      .toBe('Heal 3 per card discarded. Gain 2 Cover per card discarded. Deal 2 damage per Winded. Gain 2 Cover per Cover.');
    expect(compactEffectGrammar(['gainCover(2 perDiscarded)', 'damage(target, 2 perWinded)'])).toBe('+2 Cover/discard | 2 dmg/Winded');
  });

  it('counts in the plural', () => {
    expect(formatEffects(['gainWingbeat(1)', 'gainWingbeat(2)', 'gainSupplyChoice(1)', 'gainSupplyChoice(2)']))
      .toBe('Gain 1 Wingbeat. Gain 2 Wingbeats. Pack 1 random Supply. Pack 2 random Supplies.');
  });

  it('states every condition the game uses as a sentence, never as code', () => {
    const conditions = new Set<string>();
    const collect = (value: unknown): void => {
      if (typeof value === 'string') for (const match of value.matchAll(/^if (\w+(?:\([^)]*\))?) then /g)) conditions.add(match[1]);
      else if (value && typeof value === 'object') Object.values(value).forEach(collect);
    };
    collect(import.meta.glob('../../../data/game/*.json', { eager: true, import: 'default' }));
    expect(conditions.size).toBeGreaterThan(25);
    for (const condition of conditions) {
      const [lead] = formatEffects([`if ${condition} then draw(1)`]).split(':');
      expect(lead, condition).toMatch(/^(If (you|your|the|this|no|\d+\+) |First use this fight$|While in Molt$)/);
      expect(lead, condition).not.toMatch(/[a-z][A-Z]|\(/);
    }
  });
});
