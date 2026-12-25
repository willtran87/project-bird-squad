import { describe, expect, it } from 'vitest';
import { codexGlossaryTerms } from '../codex-glossary';
import { KEYWORDS } from '../keyword-definitions';
import { encounterKind, encounterScale, packOpeningIntent, scaledEnemyHealth, SURGE_STAT_BONUS } from './encounter-scaling';

const districts = [0, 1, 2, 3];

describe('encounter scaling', () => {
  it('never pays the flat damage bonus out more to a big pack than to a pair', () => {
    for (const map of districts) {
      const total = (count: number) => encounterScale(map, 'multi', count).damage * count;
      expect(total(4)).toBeLessThanOrEqual(total(2) * 2);
      expect(encounterScale(map, 'multi', 4).damage).toBeLessThan(encounterScale(map, 'multi', 2).damage);
      expect(encounterScale(map, 'multi', 9).damage).toBeGreaterThanOrEqual(0);
    }
  });

  it('asks more of the flock in every later district, bosses included', () => {
    for (const kind of ['solo', 'multi', 'boss'] as const) {
      for (const map of districts.slice(1)) {
        expect(encounterScale(map, kind).health).toBeGreaterThan(encounterScale(map - 1, kind).health);
        expect(encounterScale(map, kind).damage).toBeGreaterThanOrEqual(encounterScale(map - 1, kind).damage);
      }
    }
  });

  it('clamps unknown districts and rounds health up', () => {
    expect(encounterScale(99, 'solo')).toEqual(encounterScale(3, 'solo'));
    expect(encounterScale(-1, 'boss')).toEqual(encounterScale(0, 'boss'));
    expect(scaledEnemyHealth(21, { health: 1.1, damage: 0 })).toBe(24);
    expect([encounterKind('boss', 3), encounterKind('street', 3), encounterKind('rival', 1)]).toEqual(['boss', 'multi', 'solo']);
  });

  it('opens same-species packs on different Tells', () => {
    expect([0, 1, 2, 3].map(packOpeningIntent)).toEqual([0, 1, 2, 3]);
  });

  it('keeps the Surge wording equal to the rule', () => {
    const wording = `+${SURGE_STAT_BONUS} damage and +${SURGE_STAT_BONUS} Cover`;
    expect(JSON.stringify(codexGlossaryTerms)).toContain(wording);
    expect(JSON.stringify(KEYWORDS)).toContain(wording);
  });
});
