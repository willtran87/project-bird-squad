import { describe, expect, it } from 'vitest';
import { formatEffects } from './effect-text';

describe('effect text', () => {
  it('names map stops the way the map does', () => {
    expect(formatEffects(['draw(2)', 'if visitedNodeType(signal) then gainResonance(1)'])).toBe('Draw 2. If you visited a Signal: Gain 1 Resonance.');
    expect(formatEffects(['if visitedNodeType(basin) then draw(1)'])).toBe('If you visited a Roost: Draw 1.');
    expect(formatEffects(['if visitedNodeType(street) then draw(1)'])).toBe('If you visited a Street Encounter: Draw 1.');
  });
});
