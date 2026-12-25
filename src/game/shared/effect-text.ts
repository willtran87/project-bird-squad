import { parseEffect, parseEffectValue } from '../effects/effect-parser';

/** Stops as the map's legend names them; the data says basin where players see Roost. */
const MAP_STOPS: Record<string, string> = { street: 'Street Encounter', rival: 'Rival', signal: 'Signal', basin: 'Roost', nest: 'Nest', cache: 'Cache', market: 'Market' };

/** Every rule condition: the heading players read, and the short form used where space is tight. */
const CONDITIONS: Record<string, [lead: string, short: string]> = {
  firstPlayedThisCombat: ['First use this fight', 'first use/fight'],
  isMolting: ['While in Molt', 'Molting'],
  hasResonance: ['If you have Resonance', 'Resonance'],
  noResonance: ['If no Resonance remains and none was spent', 'no Resonance'],
  spentResonance: ['If this card spent Resonance', 'spent Resonance'],
  targetHasCover: ['If the target has Cover', 'has Cover'],
  targetWinded: ['If the target is Winded', 'Winded'],
  targetIntendsAttack: ['If the target intends to attack', 'attack intent'],
  targetBelowHalf: ['If the target is at half health or less', 'low target'],
  noCover: ['If the flock has no Cover', 'no Cover'],
  openSky: ['If the flock is in Open Sky', 'Open Sky'],
  fullCohesion: ['If the flock has full Cohesion', 'full HP'],
  cohesionBelowHalf: ['If the flock is below half Cohesion', 'low HP'],
  defeatsEnemy: ['If the previous hit defeated an enemy', 'defeats enemy'],
  fullyBlocksNextAttack: ['If your Cover fully blocks the next attack', 'next attack blocked'],
  flockHasNoCover: ['If the flock has no Cover', 'flock has no Cover'],
  flockHasCover: ['If the flock has Cover', 'flock has Cover'],
  flockOpenSky: ['If the flock is in Open Sky', 'flock in Open Sky'],
  flockCohesionBelowHalf: ['If the flock is below half Cohesion', 'flock low HP'],
  handEmptyAtRoost: ['If no cards were held at Roost', 'empty hand'],
  notHitThisTurn: ['If this enemy was not hit this turn', 'not hit this turn'],
  selfBelowHalf: ['If this enemy is below half Cohesion', 'below half HP'],
};
const suitName = (suit: string) => suit.charAt(0).toUpperCase() + suit.slice(1);

function conditionText(condition: string): [lead: string, short: string] {
  const known = CONDITIONS[condition];
  if (known) return known;
  const [, name, first = '', second = ''] = condition.match(/^(\w+)\(([^,)]+)(?:,\s*([^)]+))?\)$/) ?? [];
  switch (name) {
    case 'resonanceAtLeast': return [`If you have ${first}+ Resonance`, `${first}+ Resonance`];
    case 'windedAtLeast': return [`If the target has ${first}+ Winded`, `${first}+ Winded`];
    case 'playedCardsAtLeast': return [`If ${first}+ cards were played this turn`, `${first}+ cards played`];
    case 'zeroCostCardsAtLeast': return [`If ${first}+ zero-cost cards were played this turn`, `${first}+ free cards played`];
    case 'playedSuitThisTurn': return [`If you played ${suitName(first)} this turn`, `${suitName(first)} played`];
    case 'flockSuit': return [`If your flock has ${second}+ ${suitName(first)} cards`, `${second}+ ${suitName(first)}`];
    case 'visitedNodeType': return [`If you visited a ${MAP_STOPS[first] ?? first}`, `visited ${MAP_STOPS[first] ?? first}`];
    default: return [`If ${condition}`, condition];
  }
}

/** Splits "3 perWinded" so the unit can follow the noun: "Gain 3 Cover per Winded". */
function scaledAmount(raw: string): { value: string; per: string; perShort: string } {
  const [, value = raw, unit = ''] = raw.match(/^(\S+) per(Winded|Discarded|Cover)$/) ?? [];
  const noun = unit === 'Discarded' ? 'card discarded' : unit;
  return { value, per: unit && ` per ${noun}`, perShort: unit && `/${unit === 'Discarded' ? 'discard' : unit}` };
}


function formatEffectCompact(effect: string): string {
  const conditional = effect.match(/^if ([a-zA-Z][a-zA-Z0-9]*(?:\([^)]+\))?) then (.+)$/);
  if (conditional) return `${conditionText(conditional[1])[1]}: ${formatEffectCompact(conditional[2])}`;
  const parsed = parseEffect(effect);
  if (!parsed) return compactSentenceText(effect, 44, 1).replace(/\.$/, '');
  const { value, perShort: per } = scaledAmount(parsed.args[1] ?? parsed.args[0] ?? '');
  switch (parsed.name) {
    case 'damage': return `${value} dmg${per}`;
    case 'damagePierce': return `${value} pierce${per}`;
    case 'damageAll': return `${value} all`;
    case 'removeCover': return `-${value} Cover`;
    case 'gainCover': return `+${value} Cover${per}`;
    case 'applyOpenSky': return `Open Sky ${value}`;
    case 'loseCover': return `-${value} Cover`;
    case 'damageFlock': return `-${value} HP`;
    case 'heal':
    case 'healCohesion': return `+${value} HP${per}`;
    case 'healMissingPct': return `missing HP +${parsed.args[1] ?? value}`;
    case 'healAlly': return `ally +${value} HP`;
    case 'healAllEnemies': return `enemies +${value} HP`;
    case 'gainCoverAlly': return `ally +${value} Cover`;
    case 'gainCoverAllEnemies': return `enemies +${value} Cover`;
    case 'nextAttackBonusAlly': return `ally +${value} dmg`;
    case 'overhealCover': return `+${value} HP${per} -> Cover`;
    case 'loseCohesion': return `-${value} HP`;
    case 'draw': return `Draw ${value}`;
    case 'discard': return `Discard ${value}`;
    case 'discardUpTo': return `Discard up to ${value}`;
    case 'gainWingbeat': return `+${value} Wingbeat`;
    case 'loseWingbeat': return `-${value} Wingbeat`;
    case 'gainResonance': return `+${value} Resonance`;
    case 'gainScrap': return `+${value} Scrap`;
    case 'payScrap': return `-${value} Scrap`;
    case 'spendResonance': return `spend ${value} Resonance`;
    case 'resonanceBurst': return `${value} dmg/Resonance`;
    case 'windedBurst': return `${value} dmg/Winded`;
    case 'applyWinded': return parsed.args[0] === 'flock' ? `flock +${value} Winded` : `+${value} Winded`;
    case 'applyPoison': return `+${value} Fouled`;
    case 'enterMolt': return 'Molt';
    case 'gainOpenSkyGuard': return `+${value} Sky Guard`;
    case 'reduceNextOpenSky':
    case 'reduceOpenSky': return `-${value} Open Sky`;
    case 'returnDiscard': {
      const drawAfter = parseEffectValue(parsed.args[1], 0);
      return drawAfter > 0 ? `return discard + Draw ${drawAfter}` : 'return discard';
    }
    case 'nextCoverBonus': return `next Cover +${value}`;
    case 'retainHand': return `retain ${value}`;
    case 'nextTurnDraw': return `next Draw ${Number(value) >= 0 ? '+' : ''}${value}`;
    case 'gainEnergyNextTurn': return `next Wingbeat +${value}`;
    case 'enemyNextAttackBonus': return `enemy +${value} dmg`;
    case 'enemyGainCover': return `enemy +${value} Cover`;
    case 'repeatNextSupply': return `repeat Supply +${value}`;
    case 'cleanseFlock': return `cleanse ${value}`;
    case 'peekNextNodes': return `plan +1 Guard, Sky -${value || 1}`;
    case 'increaseSupplySlots': return `slot +${value || 1}`;
    case 'gainSupply': return 'Supply';
    case 'gainSupplyChoice': return `Supply ${value || 1}`;
    case 'addHeal': return `Roost +${value} HP`;
    case 'reducePreenPrice': return `Preen -${value} Scrap`;
    case 'gainCoverPerWaymark': return `+${value} Cover/Waymark`;
    case 'gainRouteMark':
      if (value === 'randomRare') return 'Rare Waymark';
      if (value === 'randomUncommonOrRare') return 'High-tier Waymark';
      return 'Waymark';
    case 'addCard':
      if (value === 'chooseOneOfTwoRare' || value === 'randomRare') return 'Rare card';
      if (value === 'chooseOneOfTwoUncommonOrRare' || value === 'randomUncommonOrRare') return 'High-tier card';
      return 'Card';
    case 'addSnagToDiscard': return 'Snag to discard';
    case 'addSnagToDraw': return 'Snag to draw';
    case 'shuffleSelfToDraw': return 'returns to deck';
    case 'exhaustSelf': return 'clears';
    case 'bossDamageShield': return `boss fight +${value} Cover`;
    case 'extraCacheChoice': return `Cache +${value} choice`;
    case 'freePreenNextDistrict': return 'free Preen next';
    case 'districtStartKit': return 'next district kit';
    case 'removeRouteChoice': return 'close route';
    default: return formatEffect(effect).replace(/\.$/, '');
  }
}


export function compactEffectGrammar(effects: string[] | string, maxChars = 96, maxParts = 3) {
  const raw = Array.isArray(effects) ? effects : effects.split(/\.\s+/).filter(Boolean);
  const text = raw.slice(0, maxParts).map(formatEffectCompact).join(' | ');
  return compactSentenceText(text, maxChars, 1).replace(/\.$/, '');
}


export function compactCardEffectSummary(effects: string[]) {
  return compactEffectGrammar(effects, 86, 3);
}


export function compactHandCardSummary(effects: string[]) {
  // Preserve every effect and its position. The lazy hand renderer measures the
  // readable clauses and discloses any overflow; full inspection is unchanged.
  return effects.map(effect => formatEffects([effect])).join('\n');
}


export function compactEffectSummary(effects: string[] | string, maxChars = 96, maxSentences = 2) {
  const text = (Array.isArray(effects) ? formatEffects(effects) : effects)
    .replace(/\s+/g, ' ')
    .trim();
  return compactSentenceText(text, maxChars, maxSentences);
}


export function compactSentenceText(text: string, maxChars = 96, maxSentences = 2) {
  const sentences = text.match(/[^.!?]+[.!?]/g)?.map((part) => part.trim()) ?? [text];
  const source = sentences.slice(0, maxSentences).join(' ').trim() || text;
  if (source.length <= maxChars) return source;
  const clipped = source.slice(0, maxChars - 1);
  const lastSpace = clipped.lastIndexOf(' ');
  return `${clipped.slice(0, lastSpace > 42 ? lastSpace : clipped.length).trim()}...`;
}


export function formatEffects(effects: string[]) {
  return effects.map((effect) => {
    const conditional = effect.match(/^if ([a-zA-Z][a-zA-Z0-9]*(?:\([^)]+\))?) then (.+)$/);
    if (conditional) return `${conditionText(conditional[1])[0]}: ${formatEffect(conditional[2])}`;
    return formatEffect(effect);
  }).join(' ');
}


function formatEffect(effect: string) {
  const parsed = parseEffect(effect);
  if (!parsed) return effect;
  const { value, per } = scaledAmount(parsed.args[1] ?? parsed.args[0] ?? '');
  const plural = value === '1' ? '' : 's';
  switch (parsed.name) {
    case 'damage':
      return per ? `Deal ${value} damage${per}.` : `Deal ${value}.`;
    case 'damagePierce':
      return `Deal ${value}${per}, ignoring Cover.`;
    case 'damageAll':
      return `Deal ${value} to all.`;
    case 'removeCover':
      return `Remove ${value} Cover.`;
    case 'gainCover':
      return `Gain ${value} Cover${per}.`;
    case 'applyOpenSky':
      return `Enter Open Sky for ${value}.`;
    case 'loseCover':
      return `Lose ${value} Cover.`;
    case 'damageFlock':
      return `Take ${value} damage.`;
    case 'heal':
      return `Heal ${value}${per}.`;
    case 'healCohesion':
      return `Heal ${value} Cohesion${per}.`;
    case 'healMissingPct':
      return `Heal based on missing Cohesion, up to ${parsed.args[1] ?? value}.`;
    case 'healAlly':
      return `Heal an ally ${value}.`;
    case 'healAllEnemies':
      return `Heal all enemies ${value}.`;
    case 'gainCoverAlly':
      return `Give an ally ${value} Cover.`;
    case 'gainCoverAllEnemies':
      return `Give all enemies ${value} Cover.`;
    case 'nextAttackBonusAlly':
      return `Give an ally +${value} damage.`;
    case 'nextAttackBonus':
      return `Next attack gains +${value} damage.`;
    case 'overhealCover':
      return `Heal ${value}${per}; overflow becomes Cover.`;
    case 'loseCohesion':
      return `Lose ${value} Cohesion.`;
    case 'draw':
      return `Draw ${value}.`;
    case 'discard':
      return `Discard ${value}.`;
    case 'discardUpTo':
      return `Discard up to ${value}.`;
    case 'gainWingbeat':
      return `Gain ${value} Wingbeat${plural}.`;
    case 'loseWingbeat':
      return `Lose ${value} Wingbeat${plural}.`;
    case 'gainResonance':
      return `Gain ${value} Resonance.`;
    case 'gainScrap':
      return `Gain ${value} Scrap.`;
    case 'payScrap':
      return `Pay ${value} Scrap.`;
    case 'spendResonance':
      return `Spend ${value} Resonance.`;
    case 'resonanceBurst':
      return `Spend all Resonance: deal ${value} damage per point.`;
    case 'windedBurst':
      return `Consume the target's Winded: deal ${value} damage per stack.`;
    case 'applyWinded':
      if (parsed.args[0] === 'flock') return `Apply ${value} Winded to the flock.`;
      return `Apply ${value} Winded.`;
    case 'applyPoison':
      return `Apply ${value} Fouled.`;
    case 'applyFrail':
      return `Apply ${value} Frail.`;
    case 'enterMolt':
      return 'Enter Molt.';
    case 'gainOpenSkyGuard':
      return `Gain ${value} Open Sky Guard.`;
    case 'reduceNextOpenSky':
    case 'reduceOpenSky':
      return `Reduce the next Open Sky increase by ${value}.`;
    case 'returnDiscard': {
      const drawAfter = parseEffectValue(parsed.args[1], 0);
      return drawAfter > 0
        ? `Return a card from discard, then draw ${drawAfter}.`
        : 'Return a card from discard.';
    }
    case 'nextCoverBonus':
      return `Next Nest Cover +${value}.`;
    case 'retainHand':
      return `Retain ${value} card${plural}.`;
    case 'nextTurnDraw': {
      const n = Number(value);
      if (Number.isFinite(n) && n < 0) return `Draw ${Math.abs(n)} fewer next turn.`;
      return `Draw ${value} next turn.`;
    }
    case 'gainEnergyNextTurn':
      return `Gain ${value} Wingbeat${plural} next turn.`;
    case 'enemyNextAttackBonus':
      return `The next enemy attack gains +${value} damage.`;
    case 'enemyGainCover':
      return `The enemy gains ${value} Cover.`;
    case 'repeatNextSupply':
      return `The next Supply resolves ${value} extra time${plural}.`;
    case 'cleanseFlock':
      return `Reduce each flock debuff by ${value}.`;
    case 'peekNextNodes':
      return `Pack 1 Open Sky Guard and soften the next Open Sky increase by ${value || 1}.`;
    case 'increaseSupplySlots':
      return `Supply capacity +${value || 1}.`;
    case 'gainSupply':
      return 'Pack a Supply.';
    case 'gainSupplyChoice':
      return `Pack ${value || 1} random ${Number(value || 1) === 1 ? 'Supply' : 'Supplies'}.`;
    case 'addHeal':
      return `Roost stops heal +${value} Cohesion.`;
    case 'reducePreenPrice':
      return `Market Preen costs ${value} less Scrap.`;
    case 'gainCoverPerWaymark':
      return `Combat starts with ${value} Cover per Waymark.`;
    case 'gainRouteMark':
      return 'Gain a Waymark.';
    case 'addCard':
      return 'Add a card.';
    case 'addSnagToDiscard':
      return 'Add a Snag to the discard pile.';
    case 'addSnagToDraw':
      return 'Add a Snag to the draw pile.';
    case 'shuffleSelfToDraw':
      return 'Return this to the draw pile after play.';
    case 'exhaustSelf':
      return 'Remove this from combat.';
    case 'bossDamageShield':
      return `Flock starts boss fights with ${value} Cover.`;
    case 'extraCacheChoice':
      return `Caches offer +${value} choice${plural}.`;
    case 'freePreenNextDistrict':
      return `Next district starts with ${value || 1} free Preen.`;
    case 'districtStartKit':
      return `Next district starts with ${value || 1} free Preen and ${value || 1} Supply.`;
    default:
      return effect;
  }
}
