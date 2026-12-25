import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({
  default: { Math: { Clamp: (v: number, min: number, max: number) => Math.min(max, Math.max(min, v)) } },
}));
import { computeFamilyResonance } from './relic-supply-impact';
import { alphaRouteMarkLibrary } from './runtime-data';
import type { RuntimeRouteMark } from './types';
import { activeFamilyTier, projectSetBonuses, setBonuses, setBonusText, setVictoryScrap } from './waymark-sets';

const marks = (family: RuntimeRouteMark['family'], count: number) =>
  [...alphaRouteMarkLibrary.values()].filter(mark => mark.family === family).slice(0, count).map(mark => mark.id);
const tooltip = (family: RuntimeRouteMark['family'], count: number) =>
  computeFamilyResonance(marks(family, count)).find(entry => entry.family === family)!.bonusSummary;

describe('Waymark family sets', () => {
  it('gives nothing below two Waymarks and counts capstones toward their family', () => {
    for (const family of ['safety', 'molt', 'suit', 'economy', 'route', 'bossPrep'] as const) {
      for (const moment of ['combatStart', 'enterMolt', 'thirdCard'] as const) {
        expect(setBonuses(moment, marks(family, 1), undefined, { nodeType: 'boss', scrap: 400 })).toEqual([]);
      }
    }
    expect(activeFamilyTier(marks('molt', 1), 'molt', 'molt')).toBe(2);
    expect(setBonuses('enterMolt', marks('molt', 1), 'molt')).toHaveLength(1);
  });

  it('Shelter starts the fight with Cover, and Sky Guard at four', () => {
    expect(setBonuses('combatStart', marks('safety', 2))).toEqual([{ family: 'safety', name: 'Shelter set', cover: 4 }]);
    expect(setBonuses('combatStart', marks('safety', 4))).toEqual([{ family: 'safety', name: 'Shelter set', cover: 8, skyGuard: 1 }]);
    expect(tooltip('safety', 4)).toContain('+8 Cover & +1 Sky Guard');
  });

  it('Molt pays out on entering Molt only', () => {
    expect(setBonuses('enterMolt', marks('molt', 2))).toEqual([{ family: 'molt', name: 'Molt set', flow: 2, cover: 3 }]);
    expect(setBonuses('enterMolt', marks('molt', 4))).toEqual([{ family: 'molt', name: 'Molt set', flow: 2, cover: 3, wingbeats: 1, draw: 1 }]);
    expect(setBonuses('combatStart', marks('molt', 4))).toEqual([]);
  });

  it('Suit pays out on the third card', () => {
    expect(setBonuses('thirdCard', marks('suit', 2))).toEqual([{ family: 'suit', name: 'Suit set', cover: 2, flow: 1 }]);
    expect(setBonuses('thirdCard', marks('suit', 4))).toEqual([{ family: 'suit', name: 'Suit set', cover: 2, flow: 1, resonance: 1, damage: 4 }]);
  });

  it('Economy turns every full 40 Scrap into Cover, doubled at four, and pays 6 Scrap per victory at four', () => {
    const cover = (count: number, scrap: number) => setBonuses('combatStart', marks('economy', count), undefined, { scrap })[0]?.cover;
    expect([cover(2, 39), cover(2, 40), cover(2, 119), cover(4, 120)]).toEqual([undefined, 1, 2, 6]);
    expect([setVictoryScrap(marks('economy', 2)), setVictoryScrap(marks('economy', 4))]).toEqual([0, 6]);
    expect(tooltip('economy', 2)).toContain('+1 Cover per 40 Scrap');
    expect(tooltip('economy', 4)).toContain('+2 Cover per 40 Scrap');
  });

  it('Tempo draws one card at the start of the fight at four', () => {
    expect(setBonuses('combatStart', marks('route', 2))).toEqual([]);
    expect(setBonuses('combatStart', marks('route', 4))).toEqual([{ family: 'route', name: 'Tempo set', draw: 1 }]);
    expect(tooltip('route', 4)).toContain('Draw 1 on Turn 1');
  });

  it('Boss Prep works against Rivals and bosses, not on the street', () => {
    const boss = [{ family: 'bossPrep', name: 'Boss set', cover: 6, resonance: 1 }];
    expect(setBonuses('combatStart', marks('bossPrep', 2), undefined, { nodeType: 'boss' })).toEqual(boss);
    expect(setBonuses('combatStart', marks('bossPrep', 2), undefined, { nodeType: 'rival' })).toEqual(boss);
    expect(setBonuses('combatStart', marks('bossPrep', 2), undefined, { nodeType: 'street' })).toEqual([]);
  });

  it('only offers a four-piece step where four Waymarks exist', () => {
    for (const family of ['safety', 'molt', 'suit', 'economy', 'route', 'bossPrep'] as const) {
      const [next] = computeFamilyResonance(marks(family, 2));
      expect(Boolean(next.nextSummary), family).toBe(marks(family, 4).length === 4);
    }
  });

  it('names its gains in plain words', () => {
    expect(setBonusText({ cover: 2, flow: 1, resonance: 1, damage: 4 })).toBe('+2 Cover, +1 Flow, +1 Resonance, 4 damage');
  });

  it('projects the same gains onto a card preview, capped at full Flow and never after the last enemy falls', () => {
    const gained = { wingbeats: 0, draw: 0, resonance: 0, damage: [] as string[] };
    const board = (living: string[]) => ({
      flock: { block: 5, flow: 4 },
      getLivingEnemy: (id: string) => living.includes(id) ? { id } : undefined,
      firstLivingEnemy: () => living[0] ? { id: living[0] } : undefined,
      damageEnemy: (id: string, amount: number) => { gained.damage.push(`${id}:${amount}`); return false; },
      drawCards: (value: number) => { gained.draw += value; },
      gainWingbeat: (_source: string, value: number) => { gained.wingbeats += value; },
      gainResonance: (value: number) => { gained.resonance += value; },
    });
    const all = [...setBonuses('enterMolt', marks('molt', 4)), ...setBonuses('thirdCard', marks('suit', 4))];
    const live = board(['b']);
    projectSetBonuses(all, live, {}, 'a', 5, amount => amount);
    expect(live.flock).toEqual({ block: 10, flow: 5 });
    expect(gained).toEqual({ wingbeats: 1, draw: 1, resonance: 1, damage: ['b:4'] });
    const over = board([]);
    projectSetBonuses(all, over, {}, 'a', 5, amount => amount);
    expect(over.flock).toEqual({ block: 5, flow: 4 });
  });
});
