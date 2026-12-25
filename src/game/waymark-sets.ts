// Waymark family sets: owning 2 or 4 Waymarks of one family gives a bonus
// (Boss stops at 2: only two Boss Waymarks exist).
// These are the numbers behind the tooltips (FAMILY_BONUSES in
// relic-supply-impact.ts). Combat applies them through battle-mark-tracker.ts
// and card previews project them from here, so the two cannot disagree. Kept
// free of Phaser: tools/simulate-combat.mjs loads this file on its own.
import { alphaRouteMarkLibrary } from './runtime-data';
import { capstoneMarks, type Capstone } from './signature-capstones';
import type { RouteNode, RuntimeRouteMark } from './types';

type Family = RuntimeRouteMark['family'];
export type SetTier = 0 | 2 | 4;
export type SetMoment = 'combatStart' | 'enterMolt' | 'thirdCard';
export type SetGains = Partial<Record<'cover' | 'flow' | 'wingbeats' | 'draw' | 'resonance' | 'damage' | 'skyGuard', number>>;
export type SetBonus = SetGains & { family: Family; name: string };

const SET_NAMES: Record<Family, string> = {
  safety: 'Shelter set', molt: 'Molt set', suit: 'Suit set', economy: 'Economy set', route: 'Tempo set', bossPrep: 'Boss set',
};

/** Capstones count toward their family. */
export function familyCounts(routeMarkIds: string[], capstone?: Capstone) {
  const counts = new Map<Family, number>();
  const count = (mark?: RuntimeRouteMark) => { if (mark) counts.set(mark.family, (counts.get(mark.family) ?? 0) + 1); };
  capstoneMarks(capstone).forEach(count);
  routeMarkIds.forEach(id => count(alphaRouteMarkLibrary.get(id)));
  return counts;
}

export const setTier = (count = 0): SetTier => count >= 4 ? 4 : count >= 2 ? 2 : 0;

export function activeFamilyTier(routeMarkIds: string[], family: Family, capstone?: Capstone): SetTier {
  return setTier(familyCounts(routeMarkIds, capstone).get(family));
}

/** What the owned sets give at one moment of a fight. Empty when none apply. */
export function setBonuses(
  moment: SetMoment, routeMarkIds: string[], capstone?: Capstone,
  fight: { nodeType?: RouteNode['type']; scrap?: number } = {},
): SetBonus[] {
  const counts = familyCounts(routeMarkIds, capstone);
  const out: SetBonus[] = [];
  const add = (family: Family, two: SetGains | undefined, four: SetGains | undefined) => {
    const tier = setTier(counts.get(family));
    const gains = tier === 4 ? four ?? two : tier === 2 ? two : undefined;
    if (gains && Object.values(gains).some(Boolean)) out.push({ family, name: SET_NAMES[family], ...gains });
  };
  if (moment === 'enterMolt') add('molt', { flow: 2, cover: 3 }, { flow: 2, cover: 3, wingbeats: 1, draw: 1 });
  else if (moment === 'thirdCard') add('suit', { cover: 2, flow: 1 }, { cover: 2, flow: 1, resonance: 1, damage: 4 });
  else {
    const scrapCover = Math.floor(Math.max(0, fight.scrap ?? 0) / 40);
    add('safety', { cover: 4 }, { cover: 8, skyGuard: 1 });
    add('economy', { cover: scrapCover }, { cover: scrapCover * 2 });
    add('route', undefined, { draw: 1 });
    if (fight.nodeType === 'boss' || fight.nodeType === 'rival') {
      add('bossPrep', { cover: 6, resonance: 1 }, undefined);
    }
  }
  return out;
}

/** Extra Scrap for winning a fight. */
export const setVictoryScrap = (routeMarkIds: string[], capstone?: Capstone) =>
  activeFamilyTier(routeMarkIds, 'economy', capstone) === 4 ? 6 : 0;

const GAIN_LABELS: Record<keyof SetGains, string> = {
  cover: 'Cover', flow: 'Flow', wingbeats: 'Wingbeat', draw: 'card', resonance: 'Resonance', damage: 'damage', skyGuard: 'Open Sky Guard',
};
export function setBonusText(bonus: SetGains) {
  return (Object.keys(GAIN_LABELS) as Array<keyof SetGains>)
    .flatMap(key => bonus[key] ? [`${key === 'damage' ? '' : '+'}${bonus[key]} ${GAIN_LABELS[key]}`] : []).join(', ');
}

interface PreviewBoard<CardT> {
  flock: { block: number; flow: number };
  getLivingEnemy: (id: string) => { id: string } | undefined;
  firstLivingEnemy: () => { id: string } | undefined;
  damageEnemy: (id: string, amount: number, source: string, card: CardT) => boolean;
  drawCards: (value: number) => void;
  gainWingbeat: (source: string, value: number) => void;
  gainResonance: (value: number) => void;
}

/** The same bonuses on a card preview's throwaway board. */
export function projectSetBonuses<CardT>(
  bonuses: SetBonus[], board: PreviewBoard<CardT>, card: CardT, targetId: string, flowMax: number, coverGain: (amount: number) => number,
) {
  if (!board.firstLivingEnemy()) return;
  for (const bonus of bonuses) {
    if (bonus.cover) board.flock.block += coverGain(bonus.cover);
    if (bonus.flow) board.flock.flow = Math.min(flowMax, board.flock.flow + bonus.flow);
    if (bonus.wingbeats) board.gainWingbeat(bonus.name, bonus.wingbeats);
    if (bonus.draw) board.drawCards(bonus.draw);
    if (bonus.resonance) board.gainResonance(bonus.resonance);
    const target = bonus.damage ? board.getLivingEnemy(targetId) ?? board.firstLivingEnemy() : undefined;
    if (target && bonus.damage) board.damageEnemy(target.id, bonus.damage, bonus.name, card);
  }
}
